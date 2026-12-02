import { SHOP_OFFER_COUNT, SHOP_PRICE_GROWTH } from './config'
import { grantTool } from './pegEdits'
import { Rng, shuffle } from './rng'
import type { PegToolId, RunStats, ShopOffer, Upgrade } from './types'

export const INITIAL_STATS: RunStats = {
  ballsPerEnrage: 5,
  ballRestitution: 0.5,
  ballDensity: 1,
  bumperBonus: 0.25,
  slotBonus: 0,
  bossDamage: 1,
  maxHp: 40,
  armor: 0,
  pegTools: {},
}

const pegToolUpgrade = (
  id: string,
  name: string,
  description: string,
  price: number,
  tool: PegToolId,
  charges: number,
): Upgrade => ({
  id,
  name,
  description,
  price,
  apply: (s) => ({ ...s, pegTools: grantTool(s.pegTools, tool, charges) }),
})

/** Peg-edit relics. Each grants charges that refill at the start of every foe. */
export const PEG_TOOL_UPGRADES: readonly Upgrade[] = [
  pegToolUpgrade('tweezers', 'Peg Tweezers', 'Each foe: nudge 2 pegs a short way.', 15, 'nudge', 2),
  pegToolUpgrade('crowbar', 'Peg Crowbar', 'Each foe: shove 1 peg a long way.', 25, 'shove', 1),
  pegToolUpgrade('pliers', 'Peg Pliers', 'Each foe: pluck out 2 pegs.', 20, 'remove', 2),
  pegToolUpgrade('seeds', 'Peg Seeds', 'Each foe: plant 2 new pegs.', 20, 'add', 2),
  pegToolUpgrade('windmill', 'Windmill Kit', 'Each foe: turn 1 peg into a spinning windmill.', 30, 'windmill', 1),
  pegToolUpgrade('glue', 'Glue Pot', 'Each foe: make 1 peg sticky. It kills ball speed.', 25, 'sticky', 1),
  pegToolUpgrade('well', 'Gravity Stone', 'Each foe: make 1 peg a gravity well. It pulls balls in.', 35, 'well', 1),
  pegToolUpgrade('spring', 'Spring Coil', 'Each foe: make 1 peg super bouncy.', 25, 'super', 1),
]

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
    description: '+1 ball before each enrage.',
    price: 50,
    apply: (s) => ({ ...s, ballsPerEnrage: s.ballsPerEnrage + 1 }),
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
  ...PEG_TOOL_UPGRADES,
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
