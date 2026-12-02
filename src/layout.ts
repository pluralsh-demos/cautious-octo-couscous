import { BOSS_SWAY_AMPLITUDE, BUMPER_R, FLOOR_Y, PEG_R, SLOT_COUNT, W } from './config'
import { Rng, range, shuffle } from './rng'
import { Zone, placeZones, zoneCountFor } from './zones'
import type { PegKind } from './types'

export interface Circle {
  x: number
  y: number
  r: number
}

export interface Peg extends Circle {
  /** Missing means a plain peg. Set by peg-edit transforms. */
  kind?: PegKind
}

export interface SpinnerSpec {
  x: number
  y: number
  w: number
  h: number
  speed: number
}

export type GateKind = 'split' | 'charge'

/** A sensor line between two neighbouring pegs. A ball that passes through it gets the gate's effect once. */
export interface Gate {
  x1: number
  y1: number
  x2: number
  y2: number
  kind: GateKind
  /** Indices in `Layout.pegs` of the two pegs this gate spans (left, right). */
  pegs: readonly [number, number]
}

export interface Layout {
  pegs: Peg[]
  gates: Gate[]
  bumpers: Circle[]
  spinners: SpinnerSpec[]
  slotValues: number[]
  zones: Zone[]
  sway: boolean
}

const PEG_TOP = 150
const PEG_BOTTOM = FLOOR_Y - 90
const PEG_ROW_GAP = 56
const PEG_COL_GAP = 60
const PEG_SKIP_CHANCE = 0.12
const PEG_JITTER = 8
const SPINNER_LENGTH = 70
const SPINNER_THICKNESS = 8
const MIN_BUMPER_GAP = 90
const BOSS_BUMPER_COUNT = 5
const BUMPER_MIN_Y = 200
const BUMPER_MAX_Y = 500
export const SLOT_VALUE_POOL = [0, 1, 1, 2, 2, 3, 5, 10]
const GATE_COUNT = 2
const GATE_KINDS: readonly GateKind[] = ['split', 'charge']
const GATE_MAX_DY = 20
const GATE_MAX_DX = PEG_COL_GAP + 2 * PEG_JITTER

const dist = (a: { x: number; y: number }, b: { x: number; y: number }): number =>
  Math.hypot(a.x - b.x, a.y - b.y)

const placeBumpers = (rng: Rng, count: number, margin: number): Circle[] => {
  const bumpers: Circle[] = []
  for (let i = 0; i < count; i++) {
    for (let attempt = 0; attempt < 20; attempt++) {
      const candidate = { x: range(rng, margin, W - margin), y: range(rng, BUMPER_MIN_Y, BUMPER_MAX_Y), r: BUMPER_R }
      if (bumpers.every((b) => dist(b, candidate) > MIN_BUMPER_GAP)) {
        bumpers.push(candidate)
        break
      }
    }
  }
  return bumpers
}

const placeSpinners = (rng: Rng, count: number): SpinnerSpec[] =>
  Array.from({ length: count }, () => ({
    x: range(rng, 100, W - 100),
    y: range(rng, 280, 460),
    w: SPINNER_LENGTH,
    h: SPINNER_THICKNESS,
    speed: range(rng, 0.02, 0.05) * (rng() < 0.5 ? -1 : 1),
  }))

const placePegs = (
  rng: Rng,
  bumpers: readonly Circle[],
  spinners: readonly SpinnerSpec[],
  swayReach: number,
): Peg[] => {
  const pegs: Peg[] = []
  let row = 0
  for (let y = PEG_TOP; y <= PEG_BOTTOM; y += PEG_ROW_GAP, row++) {
    const offset = row % 2 === 0 ? 0 : PEG_COL_GAP / 2
    for (let x = offset + 30; x < W - 10; x += PEG_COL_GAP) {
      if (rng() < PEG_SKIP_CHANCE) continue
      const peg = {
        x: x + range(rng, -PEG_JITTER, PEG_JITTER),
        y: y + range(rng, -PEG_JITTER, PEG_JITTER),
        r: PEG_R,
      }
      const nearBumper = bumpers.some(
        (b) => Math.abs(b.y - peg.y) < b.r + peg.r + 14 && Math.abs(b.x - peg.x) < b.r + peg.r + 14 + swayReach,
      )
      const nearSpinner = spinners.some((s) => dist(s, peg) < s.w / 2 + peg.r + 6)
      if (!nearBumper && !nearSpinner) pegs.push(peg)
    }
  }
  return pegs
}

const rollSlotValues = (rng: Rng): number[] => {
  const picked = Array.from(
    { length: SLOT_COUNT - 2 },
    () => SLOT_VALUE_POOL[Math.floor(rng() * SLOT_VALUE_POOL.length)],
  )
  return shuffle(rng, [0, 10, ...picked])
}

/** True if two pegs can hold a gate: `b` is the right-hand neighbour of `a` in the same row. */
export const isGatePair = (a: Circle, b: Circle): boolean =>
  b.x > a.x && b.x - a.x <= GATE_MAX_DX && Math.abs(b.y - a.y) <= GATE_MAX_DY

/** A gate between pegs `left` and `right`, or null if they are no longer neighbours. */
export const gateBetween = (pegs: readonly Circle[], left: number, right: number, kind: GateKind): Gate | null => {
  const a = pegs[left]
  const b = pegs[right]
  if (!a || !b || !isGatePair(a, b)) return null
  return { x1: a.x, y1: a.y, x2: b.x, y2: b.y, kind, pegs: [left, right] }
}

// Neighbour pegs in one row, in array order. Each peg is used by at most one gate.
const placeGates = (rng: Rng, pegs: readonly Circle[]): Gate[] => {
  const pairs = pegs.slice(1).flatMap((b, i) => {
    const a = pegs[i]
    return isGatePair(a, b) ? [i] : []
  })
  const used = new Set<number>()
  const gates: Gate[] = []
  for (const i of shuffle(rng, pairs)) {
    if (gates.length >= GATE_COUNT) break
    if (used.has(i) || used.has(i + 1)) continue
    used.add(i)
    used.add(i + 1)
    const gate = gateBetween(pegs, i, i + 1, GATE_KINDS[gates.length % GATE_KINDS.length])
    if (gate) gates.push(gate)
  }
  return gates
}

export const generateLayout = (rng: Rng, stage: number, isBoss: boolean): Layout => {
  const bumperCount = isBoss ? BOSS_BUMPER_COUNT : 2 + Math.min(3, Math.floor(stage / 2))
  const spinnerCount = isBoss || stage >= 3 ? 2 : 1
  const bumpers = placeBumpers(rng, bumperCount, isBoss ? 100 : 60)
  const spinners = placeSpinners(rng, spinnerCount)
  const pegs = placePegs(rng, bumpers, spinners, isBoss ? BOSS_SWAY_AMPLITUDE : 0)
  const slotValues = rollSlotValues(rng)
  // Gates roll after pegs and slots, and zones roll last, so pegs, bumpers, spinners and slots match older seeds.
  const gates = placeGates(rng, pegs)
  const zones = placeZones(rng, zoneCountFor(stage, isBoss))
  return { bumpers, spinners, pegs, gates, slotValues, zones, sway: isBoss }
}
