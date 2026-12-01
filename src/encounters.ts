import type { SpriteId } from './sprites'

export interface Encounter {
  readonly name: string
  readonly sprite: SpriteId
  readonly maxHp: number
  readonly damage: number
  readonly isBoss: boolean
}

export const ENCOUNTERS: readonly Encounter[] = [
  { name: 'Slime', sprite: 'slime', maxHp: 16, damage: 2, isBoss: false },
  { name: 'Cave Bat', sprite: 'bat', maxHp: 26, damage: 3, isBoss: false },
  { name: 'Goblin', sprite: 'goblin', maxHp: 38, damage: 3, isBoss: false },
  { name: 'The Pegmaster', sprite: 'boss', maxHp: 70, damage: 4, isBoss: true },
]

export const BOSS_ENCOUNTER = ENCOUNTERS.length - 1
