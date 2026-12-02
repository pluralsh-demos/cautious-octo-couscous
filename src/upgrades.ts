import { SHOP_OFFER_COUNT, SHOP_PRICE_GROWTH } from './config'
import { Rng, shuffle } from './rng'
import type { RunStats, ShopOffer, Upgrade } from './types'

export const INITIAL_STATS: RunStats = {
  ballsPerRound: 5,
  ballRestitution: 0.5,
  ballDensity: 1,
  bumperBonus: 0.25,
  slotBonus: 0,
  bossDamage: 1,
  maxHp: 40,
  armor: 0,
}

export const UPGRADES: readonly Upgrade[] = [
  {
    id: 'bouncy',
    name: 'Bouncy Balls',
    description: 'Balls bounce more. More chaos.',
    price: 20,
    apply: (s) => ({ ...s, ballRestitution: Math.min(0.95, s.ballRestitution + 0.1) }),
  },
  {
    id: 'heavy',
    name: 'Heavy Balls',
    description: 'Balls are 50% heavier. They push through bumpers.',
    price: 20,
    apply: (s) => ({ ...s, ballDensity: s.ballDensity * 1.5 }),
  },
  {
    id: 'extra',
    name: 'Extra Ball',
    description: '+1 ball in each volley.',
    price: 50,
    apply: (s) => ({ ...s, ballsPerRound: s.ballsPerRound + 1 }),
  },
  {
    id: 'bumper',
    name: 'Bumper Bonus',
    description: 'Each bumper hit adds +50% to the slot damage.',
    price: 35,
    apply: (s) => ({ ...s, bumperBonus: s.bumperBonus + 0.5 }),
  },
  {
    id: 'jackpot',
    name: 'Jackpot Slots',
    description: 'All slots deal +25% damage.',
    price: 40,
    apply: (s) => ({ ...s, slotBonus: s.slotBonus + 0.25 }),
  },
  {
    id: 'breaker',
    name: 'Boss Breaker',
    description: 'Deal +50% damage to the boss.',
    price: 45,
    apply: (s) => ({ ...s, bossDamage: s.bossDamage + 0.5 }),
  },
  {
    id: 'potion',
    name: 'Potion',
    description: 'Heal 20 HP now.',
    price: 15,
    heal: 20,
    apply: (s) => s,
  },
  {
    id: 'armor',
    name: 'Iron Armor',
    description: 'Take 1 less damage from every hit.',
    price: 40,
    apply: (s) => ({ ...s, armor: s.armor + 1 }),
  },
]

export const pickShopOffers = (
  rng: Rng,
  encounterIndex: number,
  count: number = SHOP_OFFER_COUNT,
): ShopOffer[] =>
  shuffle(rng, UPGRADES)
    .slice(0, count)
    .map((upgrade) => ({
      upgrade,
      price: Math.round(upgrade.price * (1 + SHOP_PRICE_GROWTH * encounterIndex)),
      sold: false,
    }))

/** `zoneMultiplier` is the product of the power zones the ball passed through (1 if none). */
export const slotPoints = (slotValue: number, bumperHits: number, stats: RunStats, zoneMultiplier = 1): number =>
  Math.round(slotValue * (1 + bumperHits * stats.bumperBonus) * (1 + stats.slotBonus) * zoneMultiplier)
