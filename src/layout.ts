import { BOSS_SWAY_AMPLITUDE, BUMPER_R, FLOOR_Y, PEG_R, SLOT_COUNT, W } from './config'
import { Rng, range, shuffle } from './rng'
import { Zone, placeZones, zoneCountFor } from './zones'

export interface Circle {
  x: number
  y: number
  r: number
}

export interface SpinnerSpec {
  x: number
  y: number
  w: number
  h: number
  speed: number
}

export interface Layout {
  pegs: Circle[]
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
): Circle[] => {
  const pegs: Circle[] = []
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

export const generateLayout = (rng: Rng, stage: number, isBoss: boolean): Layout => {
  const bumperCount = isBoss ? BOSS_BUMPER_COUNT : 2 + Math.min(3, Math.floor(stage / 2))
  const spinnerCount = isBoss || stage >= 3 ? 2 : 1
  const bumpers = placeBumpers(rng, bumperCount, isBoss ? 100 : 60)
  const spinners = placeSpinners(rng, spinnerCount)
  const pegs = placePegs(rng, bumpers, spinners, isBoss ? BOSS_SWAY_AMPLITUDE : 0)
  const slotValues = rollSlotValues(rng)
  // Zones draw from the RNG last, so pegs, bumpers, spinners and slots match older seeds.
  const zones = placeZones(rng, zoneCountFor(stage, isBoss))
  return { bumpers, spinners, pegs, slotValues, zones, sway: isBoss }
}
