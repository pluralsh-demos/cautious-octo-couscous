// Tunable knobs for the headless simulator. Defaults mirror the game's constants,
// so a run with no overrides plays the shipped balance.
import { CLEAR_HEAL, ENEMY_DROP_SCALE, ENRAGE_STEP, SHOP_OFFER_COUNT, SHOP_PRICE_GROWTH, WIN_BANK_MULTIPLIER } from '../src/config'
import { ENCOUNTERS } from '../src/encounters'
import type { RunStats } from '../src/types'
import { INITIAL_STATS, UPGRADES } from '../src/upgrades'

export interface FoeParams {
  name: string
  maxHp: number
  damage: number
  isBoss: boolean
  /** Foe drop aim, 0..1. */
  aim: number
}

export interface SimParams {
  foes: FoeParams[]
  initialStats: RunStats
  enrageStep: number
  /** Foe hit = foe.damage × foe bin value × enemyDropScale × enrage factor. */
  enemyDropScale: number
  clearHeal: number
  shopPriceGrowth: number
  shopOfferCount: number
  winBankMultiplier: number
  /** Base price per shop item id. */
  prices: Record<string, number>
}

export const defaultParams = (): SimParams => ({
  foes: ENCOUNTERS.map((e) => ({ name: e.name, maxHp: e.maxHp, damage: e.damage, isBoss: e.isBoss, aim: e.aim })),
  initialStats: { ...INITIAL_STATS },
  enrageStep: ENRAGE_STEP,
  enemyDropScale: ENEMY_DROP_SCALE,
  clearHeal: CLEAR_HEAL,
  shopPriceGrowth: SHOP_PRICE_GROWTH,
  shopOfferCount: SHOP_OFFER_COUNT,
  winBankMultiplier: WIN_BANK_MULTIPLIER,
  prices: Object.fromEntries(UPGRADES.map((u) => [u.id, u.price])),
})

/** Sets a dotted path like `foes.3.maxHp` or `initialStats.maxHp`. Numbers only. */
export const setParam = (params: SimParams, path: string, value: number): void => {
  const keys = path.split('.')
  let target: Record<string, unknown> = params as unknown as Record<string, unknown>
  for (const key of keys.slice(0, -1)) {
    const next = target[key]
    if (typeof next !== 'object' || next === null) throw new Error(`Unknown param path: ${path}`)
    target = next as Record<string, unknown>
  }
  const last = keys[keys.length - 1]
  if (typeof target[last] !== 'number') throw new Error(`Param is not a number: ${path}`)
  target[last] = value
}
