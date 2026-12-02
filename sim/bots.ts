// AI players. A bot is an aim policy plus a shop policy.
import type Matter from 'matter-js'
import { Board, createBoard, dropBall, stepBoard } from '../src/board'
import { BALL_R, W } from '../src/config'
import type { RunStats } from '../src/types'
import { playerHit } from '../src/duel'
import type { AimView, Bot, ShopView } from './game'

type AimPolicy = (view: AimView) => number
type ShopPolicy = (view: ShopView) => number

const MIN_X = BALL_R + 4
const MAX_X = W - BALL_R - 4

// ---------- Aim policies ----------

/** Clicks anywhere. A lower bound on skill. */
const aimRandom: AimPolicy = ({ rng }) => MIN_X + rng() * (MAX_X - MIN_X)

/** Always drops in the middle. A lazy human. */
const aimCenter: AimPolicy = () => W / 2

const SCOUT_COLUMNS = 20
const SCOUT_SAMPLES = 4
const SCOUT_STAGGER_FRAMES = 23
const SCOUT_MAX_FRAMES = 1800

interface ScoutResult {
  xs: number[]
  expected: number[]
}

/**
 * Test-drops SCOUT_SAMPLES balls at SCOUT_COLUMNS positions on a scratch copy of the board,
 * then scores each position by mean damage. This is a player who has learned the board.
 * Scout balls do not collide with each other, so one scratch world holds them all.
 */
const scoutBoard = (live: Board, stats: RunStats, isBoss: boolean): ScoutResult => {
  const scratch = createBoard(live.layout, { onBumperHit: () => {}, onPegHit: () => {} })
  const xs = Array.from({ length: SCOUT_COLUMNS }, (_, i) => MIN_X + ((i + 0.5) / SCOUT_COLUMNS) * (MAX_X - MIN_X))
  const totals = xs.map(() => 0)
  const origin = new Map<number, number>()
  // Boss slots reshuffle after each ball, so only the mean slot value is knowable.
  const meanSlot = live.slotValues.reduce((a, b) => a + b, 0) / live.slotValues.length
  let dropped = 0
  for (let frame = 0; frame < SCOUT_MAX_FRAMES; frame++) {
    if (frame % SCOUT_STAGGER_FRAMES === 0 && dropped < SCOUT_SAMPLES) {
      xs.forEach((x, i) => {
        dropBall(scratch, x, stats)
        const ball = scratch.balls[scratch.balls.length - 1]
        ball.collisionFilter.group = -1
        origin.set(ball.id, i)
      })
      dropped += 1
    }
    for (const r of stepBoard(scratch)) {
      const column = origin.get(r.id)
      if (column === undefined) continue
      const value = isBoss ? meanSlot : live.slotValues[r.slot]
      // Boss damage scaling is the same for every column, so it does not change the ranking.
      totals[column] += playerHit(value, r.hits + r.charges, stats, false, r.damageMultiplier).points
    }
    // Split copies credit the column of the nearest tracked ball (the copy spawns on its parent).
    for (const ball of scratch.balls) {
      if (origin.has(ball.id)) continue
      const parent = scratch.balls
        .filter((b) => b !== ball && origin.has(b.id))
        .reduce<Matter.Body | undefined>((best, b) => (!best || dist(b, ball) < dist(best, ball) ? b : best), undefined)
      if (parent) origin.set(ball.id, origin.get(parent.id)!)
    }
    if (dropped >= SCOUT_SAMPLES && scratch.balls.length === 0) break
  }
  return { xs, expected: totals.map((t) => t / SCOUT_SAMPLES) }
}

const dist = (a: Matter.Body, b: Matter.Body): number => Math.hypot(a.position.x - b.position.x, a.position.y - b.position.y)

const statsKey = (s: RunStats): string => `${s.ballRestitution}|${s.ballDensity}|${s.bumperBonus}|${s.slotBonus}`

/** Scouts each board once (and again after a ball-physics upgrade), then aims at the best column. */
const makeAimScout = (): AimPolicy => {
  const cache = new Map<string, ScoutResult>()
  return ({ board, encounter, seed, stats, isBoss, rng }) => {
    const key = `${seed}|${encounter}|${statsKey(stats)}`
    let result = cache.get(key)
    if (!result) {
      result = scoutBoard(board, stats, isBoss)
      cache.clear()
      cache.set(key, result)
    }
    const best = result.expected.indexOf(Math.max(...result.expected))
    const colW = (MAX_X - MIN_X) / SCOUT_COLUMNS
    // Aim inside the column, like a human who knows roughly where to click.
    return result.xs[best] + (rng() - 0.5) * colW * 0.5
  }
}

// ---------- Shop policies ----------

const shopNone: ShopPolicy = () => -1

const affordable = (view: ShopView): number[] =>
  view.offers.flatMap((o, i) => (!o.sold && o.price <= view.coins ? [i] : []))

const shopRandom = (seedSalt: number): ShopPolicy => {
  let s = seedSalt
  return (view) => {
    const options = affordable(view)
    if (options.length === 0) return -1
    s = (s * 1103515245 + 12345) & 0x7fffffff
    if (s % 3 === 0) return -1
    return options[s % options.length]
  }
}

/** Fixed item ranking. Buys a potion first when HP is low. Skips unranked items (peg tools: bots never use them). */
const GREEDY_RANK = ['extra', 'jackpot', 'bumper', 'armor', 'breaker', 'bouncy', 'heavy', 'potion']
const shopGreedy: ShopPolicy = (view) => {
  const options = affordable(view).filter((i) => GREEDY_RANK.includes(view.offers[i].id))
  const potion = options.find((i) => view.offers[i].id === 'potion')
  if (potion !== undefined && view.playerHp < view.stats.maxHp * 0.5) return potion
  const ranked = [...options].sort(
    (a, b) => GREEDY_RANK.indexOf(view.offers[a].id) - GREEDY_RANK.indexOf(view.offers[b].id),
  )
  const pick = ranked.find((i) => view.offers[i].id !== 'potion' || view.playerHp < view.stats.maxHp - 15)
  return pick ?? -1
}

/** Buys one specific item whenever it is offered and affordable. For item-strength tests. */
export const shopForce =
  (id: string): ShopPolicy =>
  (view) => {
    const i = view.offers.findIndex((o) => o.id === id && !o.sold && o.price <= view.coins)
    return i
  }

// ---------- Bots ----------

const AIMS: Record<string, () => AimPolicy> = {
  random: () => aimRandom,
  center: () => aimCenter,
  scout: makeAimScout,
}

const SHOPS: Record<string, () => ShopPolicy> = {
  none: () => shopNone,
  random: () => shopRandom(7),
  greedy: () => shopGreedy,
}

export const BOT_NAMES = Object.keys(AIMS).flatMap((a) => Object.keys(SHOPS).map((s) => `${a}+${s}`))

/** Builds a bot from `aim+shop`, e.g. `scout+greedy`, or `scout+force:armor`. */
export const makeBot = (name: string): Bot => {
  const [aimName, shopName = 'greedy'] = name.split('+')
  const aim = AIMS[aimName]
  if (!aim) throw new Error(`Unknown aim policy "${aimName}". Use one of: ${Object.keys(AIMS).join(', ')}`)
  const shop = shopName.startsWith('force:') ? () => shopForce(shopName.slice(6)) : SHOPS[shopName]
  if (!shop) throw new Error(`Unknown shop policy "${shopName}". Use one of: ${Object.keys(SHOPS).join(', ')}, force:<id>`)
  return { name: `${aimName}+${shopName}`, aim: aim(), shop: shop() }
}
