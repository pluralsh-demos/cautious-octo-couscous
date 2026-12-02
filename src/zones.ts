import { W } from './config'
import { Rng, range } from './rng'

/**
 * Board zones: axis-aligned regions that change a ball while it passes through.
 * This module is pure (no DOM, no physics). `board.ts` applies the results to matter-js bodies.
 */

export type ZoneKind = 'slow' | 'boost' | 'power' | 'wind'

export const ZONE_KINDS: readonly ZoneKind[] = ['slow', 'boost', 'power', 'wind']

interface ZoneBase {
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
}

/** Velocity is multiplied by `drag` once per frame while inside. */
export interface SlowZone extends ZoneBase {
  readonly kind: 'slow'
  readonly drag: number
}

/** On entry, speed is multiplied by `factor`. */
export interface BoostZone extends ZoneBase {
  readonly kind: 'boost'
  readonly factor: number
}

/** On first entry per ball, the ball's damage multiplier is multiplied by `multiplier`. */
export interface PowerZone extends ZoneBase {
  readonly kind: 'power'
  readonly multiplier: number
}

/** While inside, `push` is added to horizontal velocity once per frame. Sign gives direction. */
export interface WindZone extends ZoneBase {
  readonly kind: 'wind'
  readonly push: number
}

export type Zone = SlowZone | BoostZone | PowerZone | WindZone

export interface Point {
  readonly x: number
  readonly y: number
}

export interface Velocity {
  readonly x: number
  readonly y: number
}

export const ZONE_SLOW_DRAG = 0.9
export const ZONE_BOOST_FACTOR = 1.6
export const ZONE_POWER_MULTIPLIER = 1.5
/** Stacked power zones never push one ball past this damage multiplier. */
export const ZONE_POWER_MAX_MULTIPLIER = 2
export const ZONE_WIND_PUSH = 0.35
export const ZONE_MIN_Y = 190
export const ZONE_MAX_Y = 520
export const ZONE_MIN_W = 90
export const ZONE_MAX_W = 140
export const ZONE_MIN_H = 44
export const ZONE_MAX_H = 64
export const ZONE_GAP = 16
export const ZONE_PLACE_ATTEMPTS = 30
export const BOSS_ZONE_COUNT = 3
export const MAX_ZONE_COUNT = 4

const isFiniteNumber = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n)

/**
 * Why a zone is malformed, or `undefined` if it is fine. Never throws: callers skip bad zones
 * so bad zone data can never crash the game.
 */
export const zoneProblem = (zone: Zone): string | undefined => {
  if (!zone || typeof zone !== 'object') return 'Zone is not an object'
  const { x, y, w, h } = zone
  if (![x, y, w, h].every(isFiniteNumber)) return `Zone ${zone.kind} has a non-finite bound`
  if (w <= 0 || h <= 0) return `Zone ${zone.kind} must have positive size, got ${w}x${h}`
  switch (zone.kind) {
    case 'slow':
      return isFiniteNumber(zone.drag) && zone.drag > 0 && zone.drag <= 1
        ? undefined
        : `Slow zone drag must be in (0, 1], got ${zone.drag}`
    case 'boost':
      return isFiniteNumber(zone.factor) && zone.factor >= 1 ? undefined : `Boost zone factor must be >= 1, got ${zone.factor}`
    case 'power':
      return isFiniteNumber(zone.multiplier) && zone.multiplier > 0
        ? undefined
        : `Power zone multiplier must be > 0, got ${zone.multiplier}`
    case 'wind':
      return isFiniteNumber(zone.push) ? undefined : `Wind zone push must be finite, got ${zone.push}`
    default:
      return `Unknown zone kind: ${JSON.stringify((zone as { kind?: unknown }).kind)}`
  }
}

export const isValidZone = (zone: Zone): boolean => zoneProblem(zone) === undefined

/** Drop malformed zones (with a console warning) instead of throwing. */
export const sanitizeZones = (zones: readonly Zone[]): Zone[] =>
  zones.filter((zone) => {
    const problem = zoneProblem(zone)
    if (problem) console.warn(`Skipping bad zone: ${problem}`)
    return problem === undefined
  })

/** Half-open on the right and bottom edges, so two touching zones never both contain a point. */
export const zoneContains = (zone: Zone, p: Point): boolean =>
  p.x >= zone.x && p.x < zone.x + zone.w && p.y >= zone.y && p.y < zone.y + zone.h

export const zonesOverlap = (a: ZoneBase, b: ZoneBase, gap = 0): boolean =>
  a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap

/** Indices of the zones that contain the point, in layout order. */
export const zonesAt = (zones: readonly Zone[], p: Point): number[] => {
  const inside: number[] = []
  zones.forEach((zone, i) => {
    if (zoneContains(zone, p)) inside.push(i)
  })
  return inside
}

/**
 * Velocity change for one frame inside a zone.
 * `entered` is true only on the frame the ball crosses into the zone.
 * `maxSpeed` caps the result of a boost so it never exceeds the board speed cap.
 */
export const zoneVelocity = (zone: Zone, v: Velocity, entered: boolean, maxSpeed: number): Velocity => {
  switch (zone.kind) {
    case 'slow':
      return { x: v.x * zone.drag, y: v.y * zone.drag }
    case 'boost': {
      if (!entered) return v
      const speed = Math.hypot(v.x, v.y)
      // A ball at rest has no direction. Boost it straight down, the way gravity would.
      if (speed === 0) return { x: 0, y: Math.min(maxSpeed, zone.factor) }
      const target = Math.min(maxSpeed, speed * zone.factor)
      const scale = Math.max(1, target / speed)
      return { x: v.x * scale, y: v.y * scale }
    }
    case 'wind':
      return { x: v.x + zone.push, y: v.y }
    default:
      // Power zones (and anything unknown) leave velocity alone.
      return v
  }
}

/** Damage multiplier after a ball enters a zone. Only power zones change it. */
/** Capped at `ZONE_POWER_MAX_MULTIPLIER` so stacked power zones top out at x2 per ball. */
export const zoneDamageMultiplier = (zone: Zone, current: number): number =>
  zone.kind === 'power' ? Math.min(ZONE_POWER_MAX_MULTIPLIER, current * zone.multiplier) : current

/** Number of zones per layout. Grows with the stage. The boss gets the most. */
export const zoneCountFor = (stage: number, isBoss: boolean): number => {
  // Bad stage input falls back to no zones instead of crashing layout generation.
  if (!Number.isInteger(stage) || stage < 1) return 0
  if (isBoss) return BOSS_ZONE_COUNT
  return Math.min(MAX_ZONE_COUNT - 1, 1 + Math.floor((stage - 1) / 2))
}

const makeZone = (kind: ZoneKind, rng: Rng, bounds: ZoneBase): Zone => {
  // `kind` always comes from ZONE_KINDS, so the switch is exhaustive.
  switch (kind) {
    case 'slow':
      return { ...bounds, kind, drag: ZONE_SLOW_DRAG }
    case 'boost':
      return { ...bounds, kind, factor: ZONE_BOOST_FACTOR }
    case 'power':
      return { ...bounds, kind, multiplier: ZONE_POWER_MULTIPLIER }
    case 'wind':
      return { ...bounds, kind, push: ZONE_WIND_PUSH * (rng() < 0.5 ? -1 : 1) }
  }
}

/**
 * Place up to `count` non-overlapping zones with a seeded RNG.
 * A zone that finds no free spot after `ZONE_PLACE_ATTEMPTS` tries, or that fails validation, is skipped,
 * so the result may be shorter. A bad `count` places no zones. Never throws.
 */
export const placeZones = (rng: Rng, count: number): Zone[] => {
  if (!Number.isInteger(count) || count < 0) return []
  const zones: Zone[] = []
  for (let i = 0; i < count; i++) {
    const kind = ZONE_KINDS[Math.floor(rng() * ZONE_KINDS.length)]
    for (let attempt = 0; attempt < ZONE_PLACE_ATTEMPTS; attempt++) {
      const w = Math.round(range(rng, ZONE_MIN_W, ZONE_MAX_W))
      const h = Math.round(range(rng, ZONE_MIN_H, ZONE_MAX_H))
      const bounds = {
        x: Math.round(range(rng, 0, W - w)),
        y: Math.round(range(rng, ZONE_MIN_Y, ZONE_MAX_Y - h)),
        w,
        h,
      }
      if (zones.some((z) => zonesOverlap(z, bounds, ZONE_GAP))) continue
      // Skipping a bad zone happens after its RNG draws, so later draws stay seed-stable.
      const zone = makeZone(kind, rng, bounds)
      if (isValidZone(zone)) zones.push(zone)
      break
    }
  }
  return zones
}

/** Per-ball zone state. Board code keeps one per live ball. */
export interface BallZoneState {
  /** Zone indices the ball was inside last frame. */
  readonly inside: ReadonlySet<number>
  /** Power zone indices already used by this ball. Each power zone pays out once per ball. */
  readonly usedPower: ReadonlySet<number>
  readonly damageMultiplier: number
}

export const initialBallZoneState = (): BallZoneState => ({
  inside: new Set(),
  usedPower: new Set(),
  damageMultiplier: 1,
})

export interface ZoneStepResult {
  readonly state: BallZoneState
  readonly velocity: Velocity
  /** Zone indices the ball entered this frame. Use for effects and sound. */
  readonly entered: readonly number[]
}

/** Advance one ball through all zones for one frame. Pure. */
export const stepBallZones = (
  zones: readonly Zone[],
  state: BallZoneState,
  position: Point,
  velocity: Velocity,
  maxSpeed: number,
  /** False for foe balls: they feel slow, boost and wind but never gain damage from power zones. */
  usesPower = true,
): ZoneStepResult => {
  const nowInside = zonesAt(zones, position)
  const entered = nowInside.filter((i) => !state.inside.has(i))
  let v = velocity
  let damageMultiplier = state.damageMultiplier
  const usedPower = new Set(state.usedPower)
  for (const i of nowInside) {
    const zone = zones[i]
    const isEntry = !state.inside.has(i)
    v = zoneVelocity(zone, v, isEntry, maxSpeed)
    if (usesPower && zone.kind === 'power' && isEntry && !usedPower.has(i)) {
      damageMultiplier = zoneDamageMultiplier(zone, damageMultiplier)
      usedPower.add(i)
    }
  }
  return {
    state: { inside: new Set(nowInside), usedPower, damageMultiplier },
    velocity: v,
    entered,
  }
}
