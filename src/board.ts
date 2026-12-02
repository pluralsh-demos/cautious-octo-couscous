import Matter from 'matter-js'
import {
  BALL_R,
  BOSS_SWAY_AMPLITUDE,
  BOSS_SWAY_SPEED,
  DROP_Y,
  FLOOR_Y,
  GRAVITY_Y,
  H,
  MAX_BALL_FRAMES,
  MAX_BALL_SPEED,
  GATE_GLOW_FRAMES,
  GATE_THICKNESS,
  PEG_GLOW_FRAMES,
  PHYSICS_SUBSTEPS,
  SLOT_COUNT,
  SLOT_W,
  PEG_GHOST_FRAMES,
  STEP_MS,
  STUCK_FRAMES,
  STUCK_NUDGE_FRAMES,
  STUCK_SPEED,
  STICKY_DAMPING,
  SUPER_BOUNCE_RESTITUTION,
  W,
  WELL_PULL,
  WELL_RADIUS,
  WINDMILL_LENGTH,
  WINDMILL_SPEED,
  WINDMILL_THICKNESS,
} from './config'
import type { GateKind, Layout, Peg } from './layout'
import type { PegKind, RunStats, Side } from './types'
import { BallZoneState, Zone, initialBallZoneState, sanitizeZones, stepBallZones } from './zones'

const { Engine, Bodies, Body, Composite, Events, Query } = Matter

const BUMPER_PHASE_STEP = 1.7

// Collision categories. Board statics keep matter-js' default category (0x0001).
// Hero and foe balls each collide with the board and their own side only, so a
// foe ball never knocks a hero ball off course (and vice versa).
const WORLD_CATEGORY = 0x0001
const HERO_BALL_CATEGORY = 0x0002
const FOE_BALL_CATEGORY = 0x0004

export const ballCollisionFilter = (owner: Side, group = 0): Matter.ICollisionFilter => {
  const category = owner === 'player' ? HERO_BALL_CATEGORY : FOE_BALL_CATEGORY
  return { group, category, mask: WORLD_CATEGORY | category }
}

// @types/matter-js 0.19 omits the updateVelocity flag that matter-js 0.20 supports.
const setAngle = Body.setAngle as (body: Matter.Body, angle: number, updateVelocity: boolean) => void
const setPosition = Body.setPosition as (body: Matter.Body, position: Matter.Vector, updateVelocity: boolean) => void

export interface SpinnerBody {
  body: Matter.Body
  speed: number
}

export interface BumperBody {
  body: Matter.Body
  baseX: number
  phase: number
}

export interface Board {
  engine: Matter.Engine
  /** The layout the bodies were built from: base layout plus the foe's peg edits. */
  layout: Layout
  spinners: SpinnerBody[]
  bumpers: BumperBody[]
  balls: Matter.Body[]
  owners: Map<number, Side>
  hits: Map<number, number>
  pegHits: Map<number, number>
  pegBodies: Matter.Body[]
  windmills: SpinnerBody[]
  wells: Matter.Body[]
  pegIndex: Map<number, number>
  pegGlow: Map<number, number>
  pegGhost: Map<number, number>
  gateIndex: Map<number, number>
  gateGlow: Map<number, number>
  gatesUsed: Map<number, Set<number>>
  /** Charge-gate passes per ball. */
  charges: Map<number, number>
  /** Ids of split copies. They score but never earn the foe a drop. */
  bonusBalls: Set<number>
  pendingSplits: Array<{ ball: Matter.Body; gate: number }>
  age: Map<number, number>
  slowFrames: Map<number, number>
  zoneState: Map<number, BallZoneState>
  zoneGlow: Map<number, number>
  events: BoardEvents
  slotValues: number[]
  frame: number
}

export interface BoardEvents {
  onBumperHit: (x: number, y: number) => void
  onPegHit: (x: number, y: number, hitCount: number) => void
  onZoneEnter?: (zone: Zone, x: number, y: number) => void
  onGateHit?: (x: number, y: number, kind: GateKind) => void
}

export interface ResolvedBall {
  /** matter-js body id of the ball. */
  id: number
  x: number
  y: number
  slot: number
  hits: number
  owner: Side
  /** Power-zone damage multiplier (capped at x2). */
  damageMultiplier: number
  /** Charge-gate passes. Each counts as one extra bumper hit in the damage formula. */
  charges: number
  /** True for a split copy (bonus ball). */
  bonus: boolean
}

const staticOptions = { isStatic: true, friction: 0.01 }

export const slotIndexAt = (x: number): number => Math.max(0, Math.min(SLOT_COUNT - 1, Math.floor(x / SLOT_W)))

export const createBoard = (rawLayout: Layout, events: BoardEvents): Board => {
  // Bad zone data is skipped, never thrown.
  const layout: Layout = { ...rawLayout, zones: sanitizeZones(rawLayout.zones ?? []) }
  const engine = Engine.create({ gravity: { x: 0, y: GRAVITY_Y } })
  const statics: Matter.Body[] = []
  const pegBodies = layout.pegs.map(createPegBody)
  const windmills = pegBodies
    .filter((_, i) => pegKind(layout.pegs[i]) === 'windmill')
    .map((body, i) => ({ body, speed: WINDMILL_SPEED * (i % 2 === 0 ? 1 : -1) }))
  const wells = pegBodies.filter((_, i) => pegKind(layout.pegs[i]) === 'well')
  const pegIndex = new Map(pegBodies.map((peg, i) => [peg.id, i]))
  statics.push(...pegBodies)
  const bumpers = layout.bumpers.map((b, i) => ({
    body: Bodies.circle(b.x, b.y, b.r, { ...staticOptions, restitution: 1.4, label: 'bumper' }),
    baseX: b.x,
    phase: i * BUMPER_PHASE_STEP,
  }))
  for (const b of bumpers) statics.push(b.body)

  const gateBodies = layout.gates.map((g) =>
    Bodies.rectangle((g.x1 + g.x2) / 2, (g.y1 + g.y2) / 2, Math.hypot(g.x2 - g.x1, g.y2 - g.y1), GATE_THICKNESS, {
      ...staticOptions,
      isSensor: true,
      angle: Math.atan2(g.y2 - g.y1, g.x2 - g.x1),
      label: 'gate',
    }),
  )
  statics.push(...gateBodies)

  const spinners = layout.spinners.map((s) => ({
    body: Bodies.rectangle(s.x, s.y, s.w, s.h, { ...staticOptions, restitution: 0.8, label: 'spinner' }),
    speed: s.speed,
  }))
  for (const s of spinners) statics.push(s.body)

  statics.push(Bodies.rectangle(-10, H / 2, 20, H * 2, staticOptions))
  statics.push(Bodies.rectangle(W + 10, H / 2, 20, H * 2, staticOptions))
  for (let i = 1; i < SLOT_COUNT; i++) {
    statics.push(Bodies.rectangle(i * SLOT_W, FLOOR_Y + 35, 4, 70, { ...staticOptions, label: 'divider' }))
  }
  Composite.add(engine.world, statics)

  const board: Board = {
    engine,
    layout,
    spinners,
    bumpers,
    balls: [],
    owners: new Map(),
    hits: new Map(),
    pegHits: new Map(),
    pegBodies,
    windmills,
    wells,
    pegIndex,
    pegGlow: new Map(),
    pegGhost: new Map(),
    gateIndex: new Map(gateBodies.map((gate, i) => [gate.id, i])),
    gateGlow: new Map(),
    gatesUsed: new Map(),
    charges: new Map(),
    bonusBalls: new Set(),
    pendingSplits: [],
    age: new Map(),
    slowFrames: new Map(),
    zoneState: new Map(),
    zoneGlow: new Map(),
    events,
    slotValues: [...layout.slotValues],
    frame: 0,
  }

  Events.on(engine, 'collisionStart', (event) => {
    for (const { bodyA, bodyB } of event.pairs) {
      const ball = bodyA.label === 'ball' ? bodyA : bodyB.label === 'ball' ? bodyB : null
      const other = ball === bodyA ? bodyB : bodyA
      if (ball && other.label === 'gate') handleGateHit(board, ball, other, events)
      if (!ball || other.isSensor) continue
      if (other.label === 'bumper') handleBumperHit(board, ball, events)
      else if (other.label === 'peg') handlePegHit(board, ball, other, events)
    }
  })

  return board
}

const pegKind = (peg: Peg | undefined): PegKind => peg?.kind ?? 'normal'

// Every edited peg is still labelled 'peg', so hits, glow, pitch and ghosting
// work the same. The kind only changes the body shape and the hit reaction.
const createPegBody = (p: Peg): Matter.Body => {
  // matter-js uses the max restitution of a pair. Zero lets ball upgrades control peg bounce.
  const options = { ...staticOptions, restitution: 0, label: 'peg' }
  switch (pegKind(p)) {
    case 'windmill':
      return Bodies.rectangle(p.x, p.y, WINDMILL_LENGTH, WINDMILL_THICKNESS, options)
    case 'super': {
      // Body.setStatic forces restitution to 0 when the body is created, so set it afterwards.
      const body = Bodies.circle(p.x, p.y, p.r, options)
      body.restitution = SUPER_BOUNCE_RESTITUTION
      return body
    }
    default:
      return Bodies.circle(p.x, p.y, p.r, options)
  }
}

/** Board-space gravity-well pull on a body, as a force (same units as matter gravity). */
export const wellForce = (
  well: { x: number; y: number },
  ball: { x: number; y: number },
  mass: number,
): { x: number; y: number } => {
  const dx = well.x - ball.x
  const dy = well.y - ball.y
  const d = Math.hypot(dx, dy)
  if (d >= WELL_RADIUS || d < 1) return { x: 0, y: 0 }
  // matter-js gravity force is mass × gravity.y × 0.001, so WELL_PULL is a multiple of board gravity.
  const magnitude = mass * 0.001 * GRAVITY_Y * WELL_PULL * (1 - d / WELL_RADIUS)
  return { x: (dx / d) * magnitude, y: (dy / d) * magnitude }
}

const pullTowardWells = (board: Board): void => {
  for (const well of board.wells) {
    for (const ball of board.balls) {
      const force = wellForce(well.position, ball.position, ball.mass)
      if (force.x !== 0 || force.y !== 0) Body.applyForce(ball, ball.position, force)
    }
  }
}

const handleBumperHit = (board: Board, ball: Matter.Body, events: BoardEvents): void => {
  board.hits.set(ball.id, (board.hits.get(ball.id) ?? 0) + 1)
  events.onBumperHit(ball.position.x, ball.position.y)
}

const handlePegHit = (board: Board, ball: Matter.Body, peg: Matter.Body, events: BoardEvents): void => {
  const count = (board.pegHits.get(ball.id) ?? 0) + 1
  board.pegHits.set(ball.id, count)
  const index = board.pegIndex.get(peg.id)
  if (index !== undefined) board.pegGlow.set(index, PEG_GLOW_FRAMES)
  if (index !== undefined && pegKind(board.layout.pegs[index]) === 'sticky') {
    Body.setVelocity(ball, { x: ball.velocity.x * STICKY_DAMPING, y: ball.velocity.y * STICKY_DAMPING })
  }
  events.onPegHit(peg.position.x, peg.position.y, count)
}

/**
 * Build a fresh board for an edited layout. Only call this with no ball in
 * flight. Slot values, spinner angles, bumper positions and the hazard clock
 * carry over, so a boss reshuffle or bumper sway does not reset on an edit.
 * A rebuild never drops, scores or resolves a ball, so it can't earn the foe a drop.
 */
export const rebuildBoard = (old: Board, layout: Layout, events: BoardEvents): Board => {
  const board = createBoard(layout, events)
  board.slotValues = [...old.slotValues]
  board.frame = old.frame
  board.spinners.forEach((s, i) => setAngle(s.body, old.spinners[i]?.body.angle ?? 0, false))
  board.bumpers.forEach((b, i) => setPosition(b.body, old.bumpers[i]?.body.position ?? b.body.position, false))
  return board
}

// Each ball (and each split copy) triggers a given gate at most once. Gates only affect hero balls.
const handleGateHit = (board: Board, ball: Matter.Body, gate: Matter.Body, events: BoardEvents): void => {
  if (ballOwner(board, ball) !== 'player') return
  const index = board.gateIndex.get(gate.id)
  if (index === undefined) return
  const used = board.gatesUsed.get(ball.id) ?? new Set<number>()
  if (used.has(index)) return
  used.add(index)
  board.gatesUsed.set(ball.id, used)
  board.gateGlow.set(index, GATE_GLOW_FRAMES)
  const kind = board.layout.gates[index].kind
  if (kind === 'charge') board.charges.set(ball.id, (board.charges.get(ball.id) ?? 0) + 1)
  // Bodies are added after the engine update, not inside its collision event.
  else board.pendingSplits.push({ ball, gate: index })
  events.onGateHit?.(ball.position.x, ball.position.y, kind)
}

const addBall = (
  board: Board,
  x: number,
  y: number,
  restitution: number,
  density: number,
  owner: Side,
  group = 0,
): Matter.Body => {
  const ball = Bodies.circle(x, y, BALL_R, {
    label: 'ball',
    restitution,
    density,
    friction: 0.001,
    frictionAir: 0.001,
    collisionFilter: ballCollisionFilter(owner, group),
  })
  Composite.add(board.engine.world, ball)
  board.owners.set(ball.id, owner)
  board.balls = [...board.balls, ball]
  return ball
}

const SPLIT_OFFSET = 4

/**
 * A ball and its split copies share one negative collision group, so they never collide with each other.
 * The group is made on the first split and reused by later splits in the same family.
 */
const familyGroup = (ball: Matter.Body): number => {
  const current = ball.collisionFilter.group ?? 0
  if (current < 0) return current
  const group = Body.nextGroup(true)
  ball.collisionFilter.group = group
  return group
}

// The copy is a bonus ball. It keeps the source's owner, bumper hits, charges, used gates and
// zone state (power multiplier), and flies off mirrored in x.
const splitBalls = (board: Board): void => {
  for (const { ball, gate } of board.pendingSplits) {
    if (!board.balls.includes(ball)) continue
    const owner = ballOwner(board, ball)
    const group = familyGroup(ball)
    const copy = addBall(board, ball.position.x - SPLIT_OFFSET, ball.position.y, ball.restitution, ball.density, owner, group)
    Body.setPosition(ball, { x: ball.position.x + SPLIT_OFFSET, y: ball.position.y })
    const vx = Math.abs(ball.velocity.x) + 1
    Body.setVelocity(ball, { x: vx, y: ball.velocity.y })
    Body.setVelocity(copy, { x: -vx, y: ball.velocity.y })
    board.bonusBalls.add(copy.id)
    board.hits.set(copy.id, board.hits.get(ball.id) ?? 0)
    board.charges.set(copy.id, board.charges.get(ball.id) ?? 0)
    board.age.set(copy.id, board.age.get(ball.id) ?? 0)
    board.gatesUsed.set(copy.id, new Set([...(board.gatesUsed.get(ball.id) ?? []), gate]))
    const zoneState = board.zoneState.get(ball.id)
    if (zoneState) board.zoneState.set(copy.id, zoneState)
  }
  board.pendingSplits = []
}

export const dropBall = (board: Board, x: number, stats: RunStats, owner: Side = 'player'): void => {
  const ball = addBall(board, x, DROP_Y, stats.ballRestitution, 0.001 * stats.ballDensity, owner)
  Body.setVelocity(ball, { x: (Math.random() - 0.5) * 3, y: 0 })
  Body.setAngularVelocity(ball, (Math.random() - 0.5) * 0.3)
}

const moveHazards = (board: Board, time: number): void => {
  for (const s of [...board.spinners, ...board.windmills]) {
    setAngle(s.body, s.body.angle + s.speed / PHYSICS_SUBSTEPS, true)
  }
  if (!board.layout.sway) return
  for (const b of board.bumpers) {
    const x = b.baseX + Math.sin(time * BOSS_SWAY_SPEED + b.phase) * BOSS_SWAY_AMPLITUDE
    setPosition(b.body, { x, y: b.body.position.y }, true)
  }
}

const capBallSpeeds = (balls: Matter.Body[]): void => {
  for (const ball of balls) {
    const speed = Body.getSpeed(ball)
    if (speed > MAX_BALL_SPEED) Body.setSpeed(ball, MAX_BALL_SPEED)
  }
}

const decayGlow = (glow: Map<number, number>): void => {
  for (const [index, frames] of glow) {
    if (frames <= 1) glow.delete(index)
    else glow.set(index, frames - 1)
  }
}

const decayPegGhosts = (board: Board): void => {
  for (const [index, frames] of board.pegGhost) {
    if (frames > 1) {
      board.pegGhost.set(index, frames - 1)
      continue
    }
    board.pegGhost.delete(index)
    board.pegBodies[index].isSensor = false
  }
}

const ghostTouchingPegs = (board: Board, ball: Matter.Body): number => {
  const touching = Query.collides(ball, board.pegBodies)
    .map((c) => (c.bodyA === ball ? c.bodyB : c.bodyA))
    .filter((peg) => !peg.isSensor)
  for (const peg of touching) {
    const index = board.pegIndex.get(peg.id)
    if (index === undefined) continue
    peg.isSensor = true
    board.pegGhost.set(index, PEG_GHOST_FRAMES)
  }
  return touching.length
}

const unstickBall = (board: Board, ball: Matter.Body, age: number): void => {
  const slow = Body.getSpeed(ball) < STUCK_SPEED ? (board.slowFrames.get(ball.id) ?? 0) + 1 : 0
  board.slowFrames.set(ball.id, slow)
  if (slow >= STUCK_FRAMES) {
    board.slowFrames.set(ball.id, 0)
    if (ghostTouchingPegs(board, ball) > 0) return
  }
  if (age % STUCK_NUDGE_FRAMES === 0) {
    Body.setVelocity(ball, { x: (Math.random() - 0.5) * 6, y: -4 })
  }
}

const stepPhysics = (board: Board): void => {
  const subStepMs = STEP_MS / PHYSICS_SUBSTEPS
  for (let i = 1; i <= PHYSICS_SUBSTEPS; i++) {
    moveHazards(board, board.frame + i / PHYSICS_SUBSTEPS)
    pullTowardWells(board)
    Engine.update(board.engine, subStepMs)
    splitBalls(board)
    capBallSpeeds(board.balls)
  }
  board.frame += 1
}

export const ballOwner = (board: Board, ball: Matter.Body): Side => board.owners.get(ball.id) ?? 'player'

/** Hero balls the player dropped that are still on the board. Split copies and foe balls do not count. */
export const heroBallsInPlay = (board: Board): number =>
  board.balls.filter((ball) => ballOwner(board, ball) === 'player' && !board.bonusBalls.has(ball.id)).length

export const ZONE_GLOW_FRAMES = 20

const applyZones = (board: Board, ball: Matter.Body): void => {
  const zones = board.layout.zones
  if (zones.length === 0) return
  const before = board.zoneState.get(ball.id) ?? initialBallZoneState()
  // Foe balls feel slow, boost and wind (shared terrain) but power zones only empower hero balls.
  const isHero = ballOwner(board, ball) === 'player'
  const result = stepBallZones(zones, before, ball.position, ball.velocity, MAX_BALL_SPEED, isHero)
  board.zoneState.set(ball.id, result.state)
  if (result.velocity.x !== ball.velocity.x || result.velocity.y !== ball.velocity.y) {
    Body.setVelocity(ball, result.velocity)
  }
  for (const index of result.entered) {
    if (!isHero && zones[index].kind === 'power') continue
    board.zoneGlow.set(index, ZONE_GLOW_FRAMES)
    board.events.onZoneEnter?.(zones[index], ball.position.x, ball.position.y)
  }
}

const damageMultiplierOf = (board: Board, ball: Matter.Body): number =>
  board.zoneState.get(ball.id)?.damageMultiplier ?? 1

const resolvedBall = (board: Board, ball: Matter.Body, y: number): ResolvedBall => ({
  id: ball.id,
  x: ball.position.x,
  y,
  slot: slotIndexAt(ball.position.x),
  hits: board.hits.get(ball.id) ?? 0,
  owner: ballOwner(board, ball),
  damageMultiplier: damageMultiplierOf(board, ball),
  charges: board.charges.get(ball.id) ?? 0,
  bonus: board.bonusBalls.has(ball.id),
})

export const ballsNearFloor = (board: Board, minY: number): ResolvedBall[] =>
  board.balls.filter((ball) => ball.position.y >= minY).map((ball) => resolvedBall(board, ball, ball.position.y))

export const stepBoard = (board: Board): ResolvedBall[] => {
  stepPhysics(board)
  decayGlow(board.pegGlow)
  decayGlow(board.gateGlow)
  decayPegGhosts(board)
  decayGlow(board.zoneGlow)

  const resolved: ResolvedBall[] = []
  const remaining: Matter.Body[] = []
  for (const ball of board.balls) {
    const age = (board.age.get(ball.id) ?? 0) + 1
    board.age.set(ball.id, age)
    applyZones(board, ball)
    unstickBall(board, ball, age)
    const isOut = ball.position.y > FLOOR_Y + 30 || age > MAX_BALL_FRAMES
    if (!isOut) {
      remaining.push(ball)
      continue
    }
    resolved.push(resolvedBall(board, ball, Math.min(ball.position.y, FLOOR_Y + 30)))
    Composite.remove(board.engine.world, ball)
    board.hits.delete(ball.id)
    board.owners.delete(ball.id)
    board.pegHits.delete(ball.id)
    board.age.delete(ball.id)
    board.slowFrames.delete(ball.id)
    board.zoneState.delete(ball.id)
    board.gatesUsed.delete(ball.id)
    board.charges.delete(ball.id)
    board.bonusBalls.delete(ball.id)
  }
  board.balls = remaining
  return resolved
}
