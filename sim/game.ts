// Headless run loop. Mirrors the combat and flow rules in src/main.ts (tick, scoreBall,
// enemyDrop, countDropTowardEnrage, checkEncounterEnd, openShop, buyOffer) without DOM, fx, or story.
// Physics (gates, zones, foe balls), layout, hit formulas (duel.ts), upgrades, and meta come
// straight from src/, so those never drift. If you change the rules in src/main.ts, change them here too.
// Not modeled: peg-edit tools (the bots never use them) and kill-shot slow-mo (cosmetic).
import { Board, createBoard, dropBall, heroBallsInPlay, stepBoard } from '../src/board'
import { ENEMY_ATTACK_DELAY_FRAMES, MAX_BALLS_IN_PLAY, W } from '../src/config'
import { enemyHit, enemySlotValue, pickEnemyDropX, playerHit, tickQueue } from '../src/duel'
import { generateLayout } from '../src/layout'
import { applyMeta, startingRelics } from '../src/meta'
import { createRng, shuffle, type Rng } from '../src/rng'
import type { MetaState, RunStats } from '../src/types'
import { INITIAL_STATS, UPGRADES } from '../src/upgrades'
import type { SimParams } from './params'

export interface Offer {
  id: string
  price: number
  sold: boolean
}

export interface ShopView {
  encounter: number
  nextFoe: SimParams['foes'][number]
  coins: number
  playerHp: number
  stats: RunStats
  offers: readonly Offer[]
}

export interface AimView {
  board: Board
  encounter: number
  seed: number
  stats: RunStats
  enemyHp: number
  isBoss: boolean
  rng: Rng
}

export interface Bot {
  name: string
  /** Board X to drop the next ball at. */
  aim: (view: AimView) => number
  /** Index of an offer to buy, or -1 to leave the shop. Called until it returns -1. */
  shop: (view: ShopView) => number
}

export interface FightLog {
  foe: string
  won: boolean
  ballsDropped: number
  /** Times the foe enraged. */
  enrages: number
  hpStart: number
  hpEnd: number
  damageTaken: number
  coinsEarned: number
  frames: number
}

export interface RunLog {
  seed: number
  won: boolean
  /** Index of the foe that ended the run (the boss index when won). */
  reached: number
  totalEarned: number
  bankGain: number
  fights: FightLog[]
  bought: string[]
  /** Free upgrades from the Starting Relic meta upgrade. */
  relics: string[]
}

const MAX_FRAMES_PER_FIGHT = 60 * 60 * 20

export interface RunOptions {
  /** Min frames between clicks. The bot also waits while MAX_BALLS_IN_PLAY hero balls are on the board. */
  dropGapFrames?: number
}

export const DEFAULT_DROP_GAP_FRAMES = 20

export const simulateRun = (
  bot: Bot,
  params: SimParams,
  meta: MetaState,
  seed: number,
  options: RunOptions = {},
): RunLog => {
  const rng = createRng(seed ^ 0x9e3779b9)
  // board.ts and the boss reshuffle use Math.random. Seed it so a run is reproducible.
  const realRandom = Math.random
  Math.random = createRng(seed ^ 0x85ebca6b)
  try {
    return playRun(bot, params, meta, seed, rng, options.dropGapFrames ?? DEFAULT_DROP_GAP_FRAMES)
  } finally {
    Math.random = realRandom
  }
}

const playRun = (
  bot: Bot,
  params: SimParams,
  meta: MetaState,
  seed: number,
  rng: Rng,
  dropGap: number,
): RunLog => {
  // Same relic roll as src/main.ts startRun.
  const relics = startingRelics(meta, createRng(seed))
  let stats = relics.reduce((acc, relic) => relic.apply(acc), applyMeta(meta, params.initialStats))
  let playerHp = stats.maxHp
  let coins = 0
  let totalEarned = 0
  const fights: FightLog[] = []
  const bought: string[] = []
  const relicIds = relics.map((r) => r.id)
  const finish = (won: boolean, reached: number): RunLog => ({
    seed,
    won,
    reached,
    totalEarned,
    bankGain: Math.round(totalEarned * (won ? params.winBankMultiplier : 1)),
    fights,
    bought,
    relics: relicIds,
  })

  for (let encounter = 0; encounter < params.foes.length; encounter++) {
    const foe = params.foes[encounter]
    const layout = generateLayout(createRng(seed + encounter), encounter + 1, foe.isBoss)
    const board = createBoard(layout, { onBumperHit: () => {}, onPegHit: () => {} })
    let enemyHp = foe.maxHp
    let ballsTillEnrage = stats.ballsPerEnrage
    let enrage = 0
    let pending: number[] = []
    let sinceDrop = Infinity
    const tuning = { enrageStep: params.enrageStep, dropScale: params.enemyDropScale }
    const log: FightLog = {
      foe: foe.name,
      won: false,
      ballsDropped: 0,
      enrages: 0,
      hpStart: playerHp,
      hpEnd: playerHp,
      damageTaken: 0,
      coinsEarned: 0,
      frames: 0,
    }
    fights.push(log)

    while (true) {
      // handleClick: drop while fewer than MAX_BALLS_IN_PLAY hero balls are on the board.
      if (sinceDrop >= dropGap && heroBallsInPlay(board) < MAX_BALLS_IN_PLAY) {
        const x = bot.aim({ board, encounter, seed, stats, enemyHp, isBoss: foe.isBoss, rng })
        dropBall(board, Math.max(13, Math.min(W - 13, x)), stats)
        log.ballsDropped += 1
        sinceDrop = 0
        // countDropTowardEnrage
        if (ballsTillEnrage > 1) ballsTillEnrage -= 1
        else {
          ballsTillEnrage = stats.ballsPerEnrage
          enrage += 1
          log.enrages += 1
        }
        pending.push(ENEMY_ATTACK_DELAY_FRAMES)
      }
      sinceDrop += 1
      log.frames += 1

      // scoreBall
      for (const ball of stepBoard(board)) {
        const playerValue = board.slotValues[ball.slot]
        if (ball.owner === 'player') {
          const { points, damage } = playerHit(playerValue, ball.hits + ball.charges, stats, foe.isBoss, ball.damageMultiplier)
          coins += points
          totalEarned += points
          log.coinsEarned += points
          enemyHp = Math.max(0, enemyHp - damage)
        } else {
          const hit = enemyHit(foe, enemySlotValue(playerValue), enrage, stats.armor, tuning)
          playerHp = Math.max(0, playerHp - hit)
          log.damageTaken += hit
        }
        if (foe.isBoss) board.slotValues = shuffle(Math.random, board.slotValues)
      }

      // runEnemyDrops
      const ticked = tickQueue(pending)
      pending = ticked.queue
      for (let i = 0; i < ticked.due && enemyHp > 0 && playerHp > 0; i++) {
        dropBall(board, pickEnemyDropX(Math.random, board.slotValues, foe.aim), INITIAL_STATS, 'enemy')
      }

      // checkEncounterEnd
      log.hpEnd = playerHp
      if (playerHp <= 0) return finish(false, encounter)
      if (enemyHp <= 0) break
      if (log.frames > MAX_FRAMES_PER_FIGHT) return finish(false, encounter)
    }

    log.won = true
    if (foe.isBoss) return finish(true, encounter)

    // Shop. Same offer RNG as src/main.ts openShop, so offers match the real game for a seed.
    playerHp = Math.min(stats.maxHp, playerHp + params.clearHeal)
    const offers: Offer[] = shuffle(createRng(seed + encounter * 7919), UPGRADES)
      .slice(0, params.shopOfferCount)
      .map((u) => ({
        id: u.id,
        price: Math.round((params.prices[u.id] ?? u.price) * (1 + params.shopPriceGrowth * encounter)),
        sold: false,
      }))
    for (let guard = 0; guard < offers.length + 1; guard++) {
      const pick = bot.shop({
        encounter,
        nextFoe: params.foes[encounter + 1],
        coins,
        playerHp,
        stats,
        offers,
      })
      const offer = offers[pick]
      if (!offer || offer.sold || coins < offer.price) break
      const upgrade = UPGRADES.find((u) => u.id === offer.id)!
      stats = upgrade.apply(stats)
      coins -= offer.price
      playerHp = Math.min(stats.maxHp, playerHp + (upgrade.heal ?? 0))
      offer.sold = true
      bought.push(offer.id)
    }
  }
  return finish(false, params.foes.length - 1)
}
