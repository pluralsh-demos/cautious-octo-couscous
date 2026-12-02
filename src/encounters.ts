import type { SpriteId } from './sprites'

export interface Encounter {
  readonly name: string
  readonly sprite: SpriteId
  readonly maxHp: number
  readonly damage: number
  readonly isBoss: boolean
  /** Enemy drop aim. 0 = drops at random. 1 = always aims above its best bin. */
  readonly aim: number
}

export const ENCOUNTERS: readonly Encounter[] = [
  { name: 'Slime', sprite: 'slime', maxHp: 16, damage: 2, isBoss: false, aim: 0 },
  { name: 'Cave Bat', sprite: 'bat', maxHp: 26, damage: 3, isBoss: false, aim: 0.3 },
  { name: 'Goblin', sprite: 'goblin', maxHp: 38, damage: 3, isBoss: false, aim: 0.5 },
  { name: 'The Pegmaster', sprite: 'boss', maxHp: 70, damage: 4, isBoss: true, aim: 0.8 },
]

export const BOSS_ENCOUNTER = ENCOUNTERS.length - 1
