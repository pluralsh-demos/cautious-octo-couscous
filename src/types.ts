export type Side = 'player' | 'enemy'

export interface RunStats {
  readonly ballsPerRound: number
  readonly ballRestitution: number
  readonly ballDensity: number
  readonly bumperBonus: number
  readonly slotBonus: number
  readonly bossDamage: number
  readonly maxHp: number
  readonly armor: number
}

export interface Upgrade {
  readonly id: string
  readonly name: string
  readonly description: string
  readonly price: number
  readonly heal?: number
  readonly apply: (stats: RunStats) => RunStats
}

export interface ShopOffer {
  readonly upgrade: Upgrade
  readonly price: number
  readonly sold: boolean
}

export interface MetaUpgrade {
  readonly id: string
  readonly name: string
  readonly description: string
  readonly maxLevel: number
  readonly cost: (currentLevel: number) => number
  readonly apply: (stats: RunStats, level: number) => RunStats
  readonly startRelics?: (level: number) => number
}

export interface MetaState {
  readonly bank: number
  readonly best: number
  readonly wins: number
  readonly levels: Readonly<Record<string, number>>
}

export type Phase = 'title' | 'playing' | 'shop' | 'over' | 'victory'

export interface GameState {
  readonly phase: Phase
  readonly encounter: number
  readonly enemyHp: number
  readonly playerHp: number
  readonly enrage: number
  readonly coins: number
  readonly totalEarned: number
  readonly ballsLeft: number
  readonly stats: RunStats
  readonly offers: readonly ShopOffer[]
  readonly meta: MetaState
  readonly bankGain: number
  readonly runSeed: number
  readonly aimX: number
}

export interface FloatingText {
  x: number
  y: number
  text: string
  life: number
}
