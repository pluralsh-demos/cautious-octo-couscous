export type Side = 'player' | 'enemy'

export interface RunStats {
  /** Balls the hero drops before the foe enrages. The count resets after each enrage. */
  readonly ballsPerEnrage: number
  readonly ballRestitution: number
  readonly ballDensity: number
  readonly bumperBonus: number
  readonly slotBonus: number
  readonly bossDamage: number
  readonly maxHp: number
  readonly armor: number
  /** Peg-edit charges granted at the start of every foe, per tool. */
  readonly pegTools: PegToolCharges
}

export type PegKind = 'normal' | 'windmill' | 'sticky' | 'well' | 'super'

export type PegToolId = 'nudge' | 'shove' | 'remove' | 'add' | 'windmill' | 'sticky' | 'well' | 'super'

export type PegToolCharges = Readonly<Partial<Record<PegToolId, number>>>

/**
 * One edit in a foe's peg-edit log. The live board layout is always
 * `applyPegEdits(baseLayout, log)`. Indices refer to the layout as it was
 * after all earlier edits in the log.
 */
export type PegEdit =
  | { readonly type: 'move'; readonly index: number; readonly x: number; readonly y: number }
  | { readonly type: 'remove'; readonly index: number }
  | { readonly type: 'add'; readonly x: number; readonly y: number }
  | { readonly type: 'transform'; readonly index: number; readonly kind: PegKind }

/** The tool the player has armed. Move tools pick a peg first, then a target. */
export interface ArmedTool {
  readonly tool: PegToolId
  readonly picked: number | null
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
  /** Drops left before the next enrage. */
  readonly ballsTillEnrage: number
  readonly stats: RunStats
  readonly offers: readonly ShopOffer[]
  readonly meta: MetaState
  readonly bankGain: number
  readonly runSeed: number
  readonly aimX: number
  readonly aimY: number
  readonly toolCharges: PegToolCharges
  readonly pegEdits: readonly PegEdit[]
  readonly armed: ArmedTool | null
}

export interface FloatingText {
  x: number
  y: number
  text: string
  life: number
}
