import { WIN_BANK_MULTIPLIER } from './config'
import type { MetaState, MetaUpgrade, RunStats, Upgrade } from './types'
import { Rng, shuffle } from './rng'
import { INITIAL_STATS, UPGRADES } from './upgrades'

export const META_UPGRADES: readonly MetaUpgrade[] = [
  {
    id: 'ball',
    name: 'Starting Ball',
    description: '+1 ball before each enrage, every run.',
    maxLevel: 3,
    cost: (level) => 50 * 2 ** level,
    apply: (s, level) => ({ ...s, ballsPerEnrage: s.ballsPerEnrage + level }),
  },
  {
    id: 'relic',
    name: 'Starting Relic',
    description: 'Start each run with a free random upgrade.',
    maxLevel: 3,
    cost: (level) => 50 + 50 * level,
    apply: (s) => s,
    startRelics: (level) => level,
  },
  {
    id: 'bounce',
    name: 'Springy Start',
    description: 'Balls start with more bounce.',
    maxLevel: 3,
    cost: (level) => 40 + 30 * level,
    apply: (s, level) => ({ ...s, ballRestitution: Math.min(0.95, s.ballRestitution + 0.05 * level) }),
  },
  {
    id: 'hp',
    name: 'Tough Hero',
    description: '+5 max HP every run.',
    maxLevel: 4,
    cost: (level) => 40 + 25 * level,
    apply: (s, level) => ({ ...s, maxHp: s.maxHp + 5 * level }),
  },
  {
    id: 'luck',
    name: 'Lucky Slots',
    description: 'Slots pay +10% from the start.',
    maxLevel: 3,
    cost: (level) => 60 + 40 * level,
    apply: (s, level) => ({ ...s, slotBonus: s.slotBonus + 0.1 * level }),
  },
]

export const metaLevel = (meta: MetaState, id: string): number => meta.levels[id] ?? 0

const clampedLevel = (meta: MetaState, upgrade: MetaUpgrade): number =>
  Math.min(upgrade.maxLevel, metaLevel(meta, upgrade.id))

export const applyMeta = (meta: MetaState, base: RunStats = INITIAL_STATS): RunStats =>
  META_UPGRADES.reduce((stats, upgrade) => upgrade.apply(stats, clampedLevel(meta, upgrade)), base)

export const startingRelics = (meta: MetaState, rng: Rng): Upgrade[] => {
  const count = META_UPGRADES.reduce(
    (sum, upgrade) => sum + (upgrade.startRelics?.(clampedLevel(meta, upgrade)) ?? 0),
    0,
  )
  return shuffle(rng, UPGRADES.filter((u) => u.heal === undefined)).slice(0, count)
}

export const buyMeta = (meta: MetaState, id: string): MetaState | null => {
  const upgrade = META_UPGRADES.find((u) => u.id === id)
  if (!upgrade) return null
  const level = metaLevel(meta, id)
  if (level >= upgrade.maxLevel) return null
  const cost = upgrade.cost(level)
  if (meta.bank < cost) return null
  return { ...meta, bank: meta.bank - cost, levels: { ...meta.levels, [id]: level + 1 } }
}

export const settleRun = (meta: MetaState, earned: number, won: boolean): { meta: MetaState; bankGain: number } => {
  const bankGain = Math.round(earned * (won ? WIN_BANK_MULTIPLIER : 1))
  return {
    bankGain,
    meta: {
      ...meta,
      bank: meta.bank + bankGain,
      best: Math.max(meta.best, earned),
      wins: meta.wins + (won ? 1 : 0),
    },
  }
}
