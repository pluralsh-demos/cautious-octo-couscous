import { BALL_R, ENEMY_AIM_SPREAD, ENEMY_DROP_SCALE, ENRAGE_STEP, SLOT_W, W } from './config'
import type { Encounter } from './encounters'
import { SLOT_VALUE_POOL } from './layout'
import type { Rng } from './rng'
import type { GameState, RunStats, Side } from './types'
import { slotPoints } from './upgrades'

// Pure combat rules for a two-sided board. Both the hero and the foe drop balls
// on the same board. A bin pays the hero its slot value and pays the foe the
// mirrored value on the slot ladder (0 <-> 10, 1 <-> 5, 2 <-> 3).
// No DOM or physics here: main.ts feeds resolved balls in and plays the effects.

/** Distinct slot values, low to high. */
export const SLOT_VALUE_LADDER: readonly number[] = [...new Set([0, 10, ...SLOT_VALUE_POOL])].sort((a, b) => a - b)

const nearestLadderIndex = (value: number): number =>
  SLOT_VALUE_LADDER.reduce(
    (best, v, i) => (Math.abs(v - value) < Math.abs(SLOT_VALUE_LADDER[best] - value) ? i : best),
    0,
  )

/** The foe's value for a bin: the hero's value mirrored on the ladder. */
export const enemySlotValue = (playerValue: number): number =>
  SLOT_VALUE_LADDER[SLOT_VALUE_LADDER.length - 1 - nearestLadderIndex(playerValue)]

export const binValue = (side: Side, playerValue: number): number =>
  side === 'player' ? playerValue : enemySlotValue(playerValue)

export interface Drop {
  readonly owner: Side
  readonly slot: number
  readonly hits: number
  /** Power-zone damage multiplier the ball picked up (hero balls only). Defaults to 1. */
  readonly damageMultiplier?: number
  /** Charge-gate passes (hero balls only). Each adds one bumper hit to the damage formula. Defaults to 0. */
  readonly charges?: number
  /** True for a split copy. Bonus balls score but never earn the foe a drop. */
  readonly bonus?: boolean
}

export interface DropOutcome {
  /** Who dropped the ball. The other side takes the damage. */
  readonly owner: Side
  readonly slot: number
  /** Bin value for the owner. */
  readonly value: number
  /** Coins earned. Only hero balls earn coins. */
  readonly points: number
  readonly damage: number
}

export const playerHit = (
  playerValue: number,
  bumperHits: number,
  stats: RunStats,
  isBoss: boolean,
  damageMultiplier = 1,
): { points: number; damage: number } => {
  const points = slotPoints(playerValue, bumperHits, stats, damageMultiplier)
  return { points, damage: isBoss ? Math.round(points * stats.bossDamage) : points }
}

/** A 0-value foe bin is a miss. Any other hit deals at least 1 after armor. */
export const enemyHit = (foe: Encounter, enemyValue: number, enrage: number, armor: number): number => {
  if (enemyValue <= 0) return 0
  const raw = Math.round(foe.damage * enemyValue * ENEMY_DROP_SCALE * (1 + ENRAGE_STEP * enrage))
  return Math.max(1, raw - armor)
}

export const previewDrop = (game: GameState, foe: Encounter, drop: Drop, slotValues: readonly number[]): DropOutcome => {
  const playerValue = slotValues[drop.slot]
  if (drop.owner === 'player') {
    const { points, damage } = playerHit(playerValue, drop.hits + (drop.charges ?? 0), game.stats, foe.isBoss, drop.damageMultiplier ?? 1)
    return { owner: 'player', slot: drop.slot, value: playerValue, points, damage }
  }
  const value = enemySlotValue(playerValue)
  return { owner: 'enemy', slot: drop.slot, value, points: 0, damage: enemyHit(foe, value, game.enrage, game.stats.armor) }
}

/** Reducer: apply one resolved ball to the game state. */
export const resolveDrop = (
  game: GameState,
  foe: Encounter,
  drop: Drop,
  slotValues: readonly number[],
): { game: GameState; outcome: DropOutcome } => {
  const outcome = previewDrop(game, foe, drop, slotValues)
  if (outcome.owner === 'enemy') {
    return { game: { ...game, playerHp: Math.max(0, game.playerHp - outcome.damage) }, outcome }
  }
  return {
    game: {
      ...game,
      coins: game.coins + outcome.points,
      totalEarned: game.totalEarned + outcome.points,
      enemyHp: Math.max(0, game.enemyHp - outcome.damage),
    },
    outcome,
  }
}

/**
 * The one rule for foe answers: only a hero ball the player actually dropped earns the foe a drop.
 * Foe balls and split copies (bonus balls) never do, and neither does anything once the foe is dead.
 */
export const earnsFoeDrop = (game: GameState, drop: Drop): boolean =>
  drop.owner === 'player' && !drop.bonus && game.enemyHp > 0

/** Foe AI: aim above its best bin, with error that shrinks as `aim` grows. */
export const pickEnemyDropX = (rng: Rng, slotValues: readonly number[], aim: number): number => {
  const values = slotValues.map(enemySlotValue)
  const top = Math.max(...values)
  const best = values.flatMap((v, i) => (v === top ? [i] : []))
  const target = best[Math.floor(rng() * best.length)]
  const spread = (1 - Math.max(0, Math.min(1, aim))) * ENEMY_AIM_SPREAD * SLOT_W
  const x = target * SLOT_W + SLOT_W / 2 + (rng() * 2 - 1) * spread
  return Math.max(BALL_R + 4, Math.min(W - BALL_R - 4, x))
}

/** Countdown queue of scheduled foe drops. */
export const tickQueue = (queue: readonly number[]): { queue: number[]; due: number } => {
  const counted = queue.map((frames) => frames - 1)
  return { queue: counted.filter((frames) => frames > 0), due: counted.filter((frames) => frames <= 0).length }
}
