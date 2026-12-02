import {
  BALL_R,
  BOSS_SWAY_AMPLITUDE,
  PEG_EDIT_MARGIN_X,
  PEG_EDIT_MAX_Y,
  PEG_EDIT_MIN_Y,
  PEG_NUDGE_REACH,
  PEG_PICK_RADIUS,
  PEG_R,
  PEG_SHOVE_REACH,
  W,
  WINDMILL_LENGTH,
} from './config'
import { type Gate, type Layout, type Peg, gateBetween } from './layout'
import type { ArmedTool, PegEdit, PegKind, PegToolCharges, PegToolId } from './types'

// Peg editing is event-sourced. A foe's board is never mutated in place:
// the game keeps the seeded base layout plus a log of PegEdit records, and
// the live layout is always applyPegEdits(base, log). Everything here is pure,
// so the rules can be unit tested without matter-js or a canvas.

export interface PegTool {
  readonly id: PegToolId
  readonly label: string
  readonly color: string
  readonly needsPeg: boolean
  /** Max move distance for move tools. */
  readonly reach?: number
  /** Target kind for transform tools. */
  readonly kind?: PegKind
}

export const PEG_TOOLS: readonly PegTool[] = [
  { id: 'nudge', label: 'NUDGE', color: '#8ee7ff', needsPeg: true, reach: PEG_NUDGE_REACH },
  { id: 'shove', label: 'SHOVE', color: '#4cc9f0', needsPeg: true, reach: PEG_SHOVE_REACH },
  { id: 'remove', label: 'PLUCK', color: '#ff5d5d', needsPeg: true },
  { id: 'add', label: 'PLANT', color: '#7CFC00', needsPeg: false },
  { id: 'windmill', label: 'MILL', color: '#ffb703', needsPeg: true, kind: 'windmill' },
  { id: 'sticky', label: 'GLUE', color: '#b5e48c', needsPeg: true, kind: 'sticky' },
  { id: 'well', label: 'WELL', color: '#9d4edd', needsPeg: true, kind: 'well' },
  { id: 'super', label: 'SPRING', color: '#ff3df2', needsPeg: true, kind: 'super' },
]

export const PEG_KIND_COLORS: Readonly<Record<PegKind, string>> = {
  normal: '#8ee7ff',
  windmill: '#ffb703',
  sticky: '#b5e48c',
  well: '#9d4edd',
  super: '#ff3df2',
}

export const pegTool = (id: PegToolId): PegTool => {
  const tool = PEG_TOOLS.find((t) => t.id === id)
  if (!tool) throw new Error(`Unknown peg tool ${id}`)
  return tool
}

export const grantTool = (charges: PegToolCharges, id: PegToolId, count: number): PegToolCharges => ({
  ...charges,
  [id]: (charges[id] ?? 0) + count,
})

export const spendTool = (charges: PegToolCharges, id: PegToolId): PegToolCharges | null => {
  const left = charges[id] ?? 0
  return left > 0 ? { ...charges, [id]: left - 1 } : null
}

/**
 * Tools with at least one charge, in PEG_TOOLS order. The game lists the tools
 * in `stats.pegTools` (per-foe allowance), so chips and hotkeys stay put as charges run out.
 */
export const ownedTools = (charges: PegToolCharges): PegTool[] => PEG_TOOLS.filter((t) => (charges[t.id] ?? 0) > 0)

const dist = (ax: number, ay: number, bx: number, by: number): number => Math.hypot(ax - bx, ay - by)

/** How far a peg's collider reaches from its center. Windmills spin, so their reach is half the blade. */
export const pegReach = (peg: Peg): number => (peg.kind === 'windmill' ? Math.max(peg.r, WINDMILL_LENGTH / 2) : peg.r)

/** A ball must fit between any two board parts, so no edit can wall off a lane or trap a ball in a pit. */
export const BALL_GAP = BALL_R * 2

export const nearestPeg = (layout: Layout, x: number, y: number, maxDist = PEG_PICK_RADIUS): number | null => {
  let best: number | null = null
  let bestDist = maxDist
  layout.pegs.forEach((p, i) => {
    const d = dist(p.x, p.y, x, y)
    if (d <= bestDist) {
      best = i
      bestDist = d
    }
  })
  return best
}

/** Pull (x, y) back toward `from` so it is at most `reach` away. */
export const clampReach = (
  from: { x: number; y: number },
  x: number,
  y: number,
  reach: number,
): { x: number; y: number } => {
  const d = dist(from.x, from.y, x, y)
  if (d <= reach) return { x, y }
  const t = reach / d
  return { x: from.x + (x - from.x) * t, y: from.y + (y - from.y) * t }
}

const distToSegment = (px: number, py: number, g: Gate): number => {
  const dx = g.x2 - g.x1
  const dy = g.y2 - g.y1
  const len2 = dx * dx + dy * dy
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - g.x1) * dx + (py - g.y1) * dy) / len2))
  return dist(px, py, g.x1 + t * dx, g.y1 + t * dy)
}

/**
 * Ball-passage check (from peg-editing v2): every other board part must be at
 * least a ball's width (`BALL_GAP`) away from the peg's reach. Windmills use
 * their blade reach. Boss bumpers sway sideways by `BOSS_SWAY_AMPLITUDE`, so
 * their clear box is widened by that much in x.
 */
const hasBallPassage = (layout: Layout, peg: Peg, ignore: number | null): boolean => {
  const reach = pegReach(peg)
  const pegsClear = layout.pegs.every(
    (other, i) => i === ignore || dist(other.x, other.y, peg.x, peg.y) >= pegReach(other) + reach + BALL_GAP,
  )
  const swayReach = layout.sway ? BOSS_SWAY_AMPLITUDE : 0
  const bumpersClear = layout.bumpers.every((b) => {
    const gap = b.r + reach + BALL_GAP
    return Math.abs(b.y - peg.y) >= gap || Math.abs(b.x - peg.x) >= gap + swayReach
  })
  const spinnersClear = layout.spinners.every((s) => dist(s.x, s.y, peg.x, peg.y) >= s.w / 2 + reach + BALL_GAP)
  return pegsClear && bumpersClear && spinnersClear
}

/**
 * Gates and zones stay intact: an edited peg may not sit on a gate it is not
 * part of (it would block the gate), and may not straddle a zone edge (a ball
 * bouncing on it would flicker in and out of the zone and re-trigger entry
 * effects). A peg fully inside or fully outside a zone is fine.
 */
const keepsGatesAndZones = (layout: Layout, peg: Peg, ignore: number | null): boolean => {
  const band = pegReach(peg) + BALL_R
  const gatesClear = layout.gates.every(
    (g) => (ignore !== null && g.pegs.includes(ignore)) || distToSegment(peg.x, peg.y, g) >= band,
  )
  const zonesClear = (layout.zones ?? []).every((z) => {
    const fullyOutside =
      peg.x + band <= z.x || peg.x - band >= z.x + z.w || peg.y + band <= z.y || peg.y - band >= z.y + z.h
    const fullyInside =
      peg.x - band >= z.x && peg.x + band <= z.x + z.w && peg.y - band >= z.y && peg.y + band <= z.y + z.h
    return fullyOutside || fullyInside
  })
  return gatesClear && zonesClear
}

/**
 * True if `peg` fits on the board: inside the edit area, with room for a ball
 * to pass every other peg, bumper and spinner, and without breaking a gate or
 * zone. `ignore` skips the peg's own index (for moves and transforms).
 * Transforms that keep the peg's reach skip the gate/zone check: the peg does not move or grow.
 */
export const pegFits = (layout: Layout, peg: Peg, ignore: number | null = null, checkGatesAndZones = true): boolean => {
  if (!Number.isFinite(peg.x) || !Number.isFinite(peg.y)) return false
  const reach = pegReach(peg)
  if (peg.x < PEG_EDIT_MARGIN_X + reach || peg.x > W - PEG_EDIT_MARGIN_X - reach) return false
  if (peg.y < PEG_EDIT_MIN_Y || peg.y > PEG_EDIT_MAX_Y) return false
  return hasBallPassage(layout, peg, ignore) && (!checkGatesAndZones || keepsGatesAndZones(layout, peg, ignore))
}

/**
 * Gates store peg indices. After an edit to peg `index`:
 * - remove: drop gates on that peg and shift higher indices down by one.
 * - move: recompute the gate from the new peg positions, or drop it if the pegs are no longer neighbours.
 * - transform to windmill: drop gates on that peg (the blade would sweep through the gate).
 */
const fixGates = (gates: readonly Gate[], pegs: readonly Peg[], edit: PegEdit): Gate[] => {
  if (edit.type === 'add') return [...gates]
  const touches = (g: Gate): boolean => g.pegs.includes(edit.index)
  switch (edit.type) {
    case 'remove':
      return gates.filter((g) => !touches(g)).map((g) => {
        const [a, b] = g.pegs.map((i) => (i > edit.index ? i - 1 : i))
        return { ...g, pegs: [a, b] as const }
      })
    case 'move':
      return gates.flatMap((g) => (touches(g) ? (gateBetween(pegs, g.pegs[0], g.pegs[1], g.kind) ?? []) : [g]))
    case 'transform':
      return edit.kind === 'windmill' ? gates.filter((g) => !touches(g)) : [...gates]
  }
}

/** Apply one edit. Returns null when the edit is illegal, so callers never spend a charge on a no-op. */
export const applyPegEdit = (layout: Layout, edit: PegEdit): Layout | null => {
  const withPegs = (pegs: Peg[]): Layout => ({ ...layout, pegs, gates: fixGates(layout.gates, pegs, edit) })
  switch (edit.type) {
    case 'add': {
      const peg: Peg = { x: edit.x, y: edit.y, r: PEG_R }
      return pegFits(layout, peg) ? withPegs([...layout.pegs, peg]) : null
    }
    case 'remove':
      if (!layout.pegs[edit.index]) return null
      return withPegs(layout.pegs.filter((_, i) => i !== edit.index))
    case 'move': {
      const current = layout.pegs[edit.index]
      if (!current) return null
      const moved = { ...current, x: edit.x, y: edit.y }
      if (!pegFits(layout, moved, edit.index)) return null
      return withPegs(layout.pegs.map((p, i) => (i === edit.index ? moved : p)))
    }
    case 'transform': {
      const current = layout.pegs[edit.index]
      if (!current || (current.kind ?? 'normal') === edit.kind) return null
      const changed: Peg = { ...current, kind: edit.kind }
      if (!pegFits(layout, changed, edit.index, pegReach(changed) > pegReach(current))) return null
      return withPegs(layout.pegs.map((p, i) => (i === edit.index ? changed : p)))
    }
  }
}

/** Replay a log. Illegal entries are skipped, so a log always yields a valid layout. */
export const applyPegEdits = (layout: Layout, edits: readonly PegEdit[]): Layout =>
  edits.reduce((acc, edit) => applyPegEdit(acc, edit) ?? acc, layout)

export interface ToolClick {
  /** The edit to commit, if this click completed one. */
  readonly edit: PegEdit | null
  /** The armed state after the click. Null disarms. */
  readonly armed: ArmedTool | null
}

/**
 * Turn a board click into an edit. Pure state machine:
 * - add: click an empty spot.
 * - remove / transform: click a peg.
 * - nudge / shove: click a peg to pick it, then click the target (clamped to reach).
 *   Clicking another peg while one is picked picks that one instead.
 * An illegal click keeps the tool armed and returns no edit.
 */
export const resolveToolClick = (layout: Layout, armed: ArmedTool, x: number, y: number): ToolClick => {
  const tool = pegTool(armed.tool)
  const keep: ToolClick = { edit: null, armed }
  const commit = (edit: PegEdit): ToolClick =>
    applyPegEdit(layout, edit) ? { edit, armed: null } : keep

  if (tool.id === 'add') return commit({ type: 'add', x, y })

  const index = nearestPeg(layout, x, y)

  if (tool.reach !== undefined && armed.picked !== null && (index === null || index === armed.picked)) {
    const from = layout.pegs[armed.picked]
    if (!from) return { edit: null, armed: { ...armed, picked: null } }
    const target = clampReach(from, x, y, tool.reach)
    return commit({ type: 'move', index: armed.picked, ...target })
  }

  if (index === null) return keep
  if (tool.reach !== undefined) return { edit: null, armed: { ...armed, picked: index } }
  if (tool.kind) return commit({ type: 'transform', index, kind: tool.kind })
  return commit({ type: 'remove', index })
}
