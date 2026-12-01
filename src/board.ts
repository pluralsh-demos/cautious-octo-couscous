import Matter from 'matter-js'
import {
  BALL_R,
  BOSS_SWAY_AMPLITUDE,
  BOSS_SWAY_SPEED,
  DROP_Y,
  FLOOR_Y,
  H,
  MAX_BALL_FRAMES,
  SLOT_COUNT,
  SLOT_W,
  STEP_MS,
  STUCK_NUDGE_FRAMES,
  W,
} from './config'
import type { Layout } from './layout'
import type { RunStats } from './types'

const { Engine, Bodies, Body, Composite, Events } = Matter

const BUMPER_PHASE_STEP = 1.7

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
  layout: Layout
  spinners: SpinnerBody[]
  bumpers: BumperBody[]
  balls: Matter.Body[]
  hits: Map<number, number>
  age: Map<number, number>
  slotValues: number[]
  frame: number
}

export interface ResolvedBall {
  x: number
  y: number
  slot: number
  hits: number
}

const staticOptions = { isStatic: true, friction: 0.01 }

export const slotIndexAt = (x: number): number => Math.max(0, Math.min(SLOT_COUNT - 1, Math.floor(x / SLOT_W)))

export const createBoard = (layout: Layout, onBumperHit: (x: number, y: number) => void): Board => {
  const engine = Engine.create({ gravity: { x: 0, y: 1 } })
  const statics: Matter.Body[] = []

  for (const p of layout.pegs) {
    statics.push(Bodies.circle(p.x, p.y, p.r, { ...staticOptions, restitution: 0.6, label: 'peg' }))
  }
  const bumpers = layout.bumpers.map((b, i) => ({
    body: Bodies.circle(b.x, b.y, b.r, { ...staticOptions, restitution: 1.4, label: 'bumper' }),
    baseX: b.x,
    phase: i * BUMPER_PHASE_STEP,
  }))
  for (const b of bumpers) statics.push(b.body)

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
    hits: new Map(),
    age: new Map(),
    slotValues: [...layout.slotValues],
    frame: 0,
  }

  Events.on(engine, 'collisionStart', (event) => {
    for (const { bodyA, bodyB } of event.pairs) {
      const ball = bodyA.label === 'ball' ? bodyA : bodyB.label === 'ball' ? bodyB : null
      const other = ball === bodyA ? bodyB : bodyA
      if (!ball || other.label !== 'bumper') continue
      board.hits.set(ball.id, (board.hits.get(ball.id) ?? 0) + 1)
      onBumperHit(ball.position.x, ball.position.y)
    }
  })

  return board
}

export const dropBall = (board: Board, x: number, stats: RunStats): void => {
  const ball = Bodies.circle(x, DROP_Y, BALL_R, {
    label: 'ball',
    restitution: stats.ballRestitution,
    density: 0.001 * stats.ballDensity,
    friction: 0.001,
    frictionAir: 0.001,
  })
  Body.setVelocity(ball, { x: (Math.random() - 0.5) * 3, y: 0 })
  Body.setAngularVelocity(ball, (Math.random() - 0.5) * 0.3)
  Composite.add(board.engine.world, ball)
  board.balls = [...board.balls, ball]
}

const moveHazards = (board: Board): void => {
  board.frame += 1
  for (const s of board.spinners) Body.setAngle(s.body, s.body.angle + s.speed)
  if (!board.layout.sway) return
  for (const b of board.bumpers) {
    const x = b.baseX + Math.sin(board.frame * BOSS_SWAY_SPEED + b.phase) * BOSS_SWAY_AMPLITUDE
    Body.setPosition(b.body, { x, y: b.body.position.y })
  }
}

export const stepBoard = (board: Board): ResolvedBall[] => {
  Engine.update(board.engine, STEP_MS)
  moveHazards(board)

  const resolved: ResolvedBall[] = []
  const remaining: Matter.Body[] = []
  for (const ball of board.balls) {
    const age = (board.age.get(ball.id) ?? 0) + 1
    board.age.set(ball.id, age)
    if (age % STUCK_NUDGE_FRAMES === 0) {
      Body.setVelocity(ball, { x: (Math.random() - 0.5) * 6, y: -4 })
    }
    const isOut = ball.position.y > FLOOR_Y + 30 || age > MAX_BALL_FRAMES
    if (!isOut) {
      remaining.push(ball)
      continue
    }
    resolved.push({
      x: ball.position.x,
      y: Math.min(ball.position.y, FLOOR_Y + 30),
      slot: slotIndexAt(ball.position.x),
      hits: board.hits.get(ball.id) ?? 0,
    })
    Composite.remove(board.engine.world, ball)
    board.hits.delete(ball.id)
    board.age.delete(ball.id)
  }
  board.balls = remaining
  return resolved
}
