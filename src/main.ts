import { resumeAudio } from './audio'
import { Board, BoardEvents, ResolvedBall, ballsNearFloor, createBoard, dropBall, rebuildBoard, stepBoard } from './board'
import {
  BALL_R,
  CLEAR_HEAL,
  ENEMY_ATTACK_DELAY_FRAMES,
  FOE_PEG_PITCH_BASE_HZ,
  FOE_PEG_PITCH_MAX_STEPS,
  PEG_PITCH_BASE_HZ,
  PEG_PITCH_MAX_STEPS,
  SLOT_W,
  SLOWMO_EASE,
  SLOWMO_TIME_SCALE,
  SLOWMO_ZONE_Y,
  SLOWMO_ZOOM,
  STEP_MS,
  H,
  STORY_H,
  W,
} from './config'
import { ENCOUNTERS } from './encounters'
import { DropOutcome, pickEnemyDropX, previewDrop, resolveDrop, tickQueue } from './duel'
import { Fx, pegHitPitch } from './fx'
import { Layout, generateLayout } from './layout'
import { applyMeta, buyMeta, META_UPGRADES, settleRun, startingRelics } from './meta'
import { Music, type TrackName } from './music'
import { applyPegEdits, ownedTools, resolveToolClick, spendTool } from './pegEdits'
import { Camera, GATE_COLORS, ZONE_STYLES, buttonRect, draw, hitRect, listCardRect, toolChipRect } from './render'
import { createRng, shuffle } from './rng'
import { loadMeta, saveMeta } from './storage'
import { Story } from './story'
import type { FloatingText, GameState, PegToolId } from './types'
import { INITIAL_STATS, pickShopOffers } from './upgrades'

const canvas = document.querySelector<HTMLCanvasElement>('#game')
const ctx = canvas?.getContext('2d')
if (!canvas || !ctx) throw new Error('Canvas #game not found')

const fx = new Fx()
const music = new Music()
const story = new Story()
let floaters: FloatingText[] = []
let pendingDrops: number[] = []

const boardEvents: BoardEvents = {
  onBumperHit: (x, y, owner) => {
    fx.burst(x, y, '#ff3df2', 10)
    fx.kick(3)
    if (owner === 'enemy') fx.growl(110 + Math.random() * 40, 0.16)
    else fx.beep(520 + Math.random() * 300)
  },
  onPegHit: (_x, _y, hitCount, owner) => {
    if (owner === 'enemy') fx.growl(pegHitPitch(hitCount, FOE_PEG_PITCH_BASE_HZ, FOE_PEG_PITCH_MAX_STEPS, -1), 0.09)
    else fx.beep(pegHitPitch(hitCount, PEG_PITCH_BASE_HZ, PEG_PITCH_MAX_STEPS), 0.05)
  },
  onZoneEnter: (zone, x, y) => {
    fx.burst(x, y, ZONE_STYLES[zone.kind].color, zone.kind === 'power' ? 12 : 6)
    fx.beep(ZONE_STYLES[zone.kind].pitch, 0.06)
  },
  onGateHit: (x, y, kind) => {
    fx.burst(x, y, GATE_COLORS[kind], 12)
    fx.beep(kind === 'split' ? 880 : 740, 0.1)
    floaters.push({ x, y: y - 12, text: kind === 'split' ? 'SPLIT' : '+CHARGE', life: 1 })
  },
}

// The seeded layout is the base. Peg edits never touch it: the live board is
// rebuilt from applyPegEdits(base, game.pegEdits) after every edit.
let baseLayout: Layout
const newBoard = (encounter: number, runSeed: number): Board => {
  baseLayout = generateLayout(createRng(runSeed + encounter), encounter + 1, ENCOUNTERS[encounter].isBoss)
  return createBoard(baseLayout, boardEvents)
}

const initialGame = (): GameState => ({
  phase: 'title',
  encounter: 0,
  enemyHp: ENCOUNTERS[0].maxHp,
  playerHp: INITIAL_STATS.maxHp,
  enrage: 0,
  coins: 0,
  totalEarned: 0,
  ballsLeft: INITIAL_STATS.ballsPerRound,
  stats: INITIAL_STATS,
  offers: [],
  meta: loadMeta(),
  bankGain: 0,
  runSeed: Date.now() >>> 0,
  aimX: W / 2,
  aimY: 0,
  toolCharges: {},
  pegEdits: [],
  armed: null,
})

let game = initialGame()
let board = newBoard(0, game.runSeed)

const startEncounter = (encounter: number): void => {
  game = {
    ...game,
    phase: 'playing',
    encounter,
    enemyHp: ENCOUNTERS[encounter].maxHp,
    ballsLeft: game.stats.ballsPerRound,
    enrage: 0,
    offers: [],
    toolCharges: game.stats.pegTools,
    pegEdits: [],
    armed: null,
  }
  board = newBoard(encounter, game.runSeed)
  pendingDrops = []
  floaters = []
  story.startEncounter(encounter)
}

const startRun = (): void => {
  const runSeed = Date.now() >>> 0
  const relics = startingRelics(game.meta, createRng(runSeed))
  const stats = relics.reduce((acc, relic) => relic.apply(acc), applyMeta(game.meta))
  game = {
    ...game,
    stats,
    playerHp: stats.maxHp,
    coins: 0,
    totalEarned: 0,
    bankGain: 0,
    runSeed,
  }
  story.reset()
  startEncounter(0)
}

const openShop = (): void => {
  const offers = pickShopOffers(createRng(game.runSeed + game.encounter * 7919), game.encounter)
  game = {
    ...game,
    phase: 'shop',
    offers,
    playerHp: Math.min(game.stats.maxHp, game.playerHp + CLEAR_HEAL),
  }
  pendingDrops = []
  story.defeatEnemy()
  fx.beep(880, 0.2)
}

const finishRun = (isWin: boolean): void => {
  const settled = settleRun(game.meta, game.totalEarned, isWin)
  saveMeta(settled.meta)
  game = { ...game, phase: isWin ? 'victory' : 'over', meta: settled.meta, bankGain: settled.bankGain }
  pendingDrops = []
  if (isWin) story.defeatEnemy()
  fx.kick(10)
  fx.beep(isWin ? 990 : 120, 0.4)
}

const buyOffer = (index: number): void => {
  const offer = game.offers[index]
  if (!offer || offer.sold || game.coins < offer.price) return
  const stats = offer.upgrade.apply(game.stats)
  game = {
    ...game,
    stats,
    coins: game.coins - offer.price,
    playerHp: Math.min(stats.maxHp, game.playerHp + (offer.upgrade.heal ?? 0)),
    offers: game.offers.map((o, i) => (i === index ? { ...o, sold: true } : o)),
  }
  fx.beep(660, 0.1)
}

const buyMetaUpgrade = (index: number): void => {
  const upgrade = META_UPGRADES[index]
  if (!upgrade) return
  const meta = buyMeta(game.meta, upgrade.id)
  if (!meta) return
  saveMeta(meta)
  game = { ...game, meta }
  fx.beep(660, 0.1)
}

const scoreFor = (ball: ResolvedBall): DropOutcome =>
  previewDrop(game, ENCOUNTERS[game.encounter], ball, board.slotValues)

const playHeroHit = (ball: ResolvedBall, { value, points, damage }: DropOutcome): void => {
  floaters.push({ x: ball.slot * SLOT_W + SLOT_W / 2, y: ball.y - 10, text: `+${points}`, life: 1.5 })
  fx.burst(ball.x, ball.y, '#ffd60a', value >= 5 ? 24 : 8)
  fx.beep(220 + value * 60, 0.12)
  if (value >= 10) fx.kick(6)
  story.attack('player')
  story.hit('enemy', damage > 0 ? `-${damage}` : 'MISS', damage > 0 ? '#ffd60a' : '#9ca3af')
}

const playFoeHit = (ball: ResolvedBall, { damage }: DropOutcome): void => {
  floaters.push({ x: ball.slot * SLOT_W + SLOT_W / 2, y: ball.y - 10, text: damage > 0 ? `-${damage} HP` : 'MISS', life: 1.5 })
  fx.burst(ball.x, ball.y, '#ff5d5d', damage >= 5 ? 24 : 8)
  story.hit('player', damage > 0 ? `-${damage}` : 'MISS', damage > 0 ? '#ff5d5d' : '#9ca3af')
  if (damage > 0) fx.kick(4)
  fx.beep(150, 0.1)
}

const scoreBall = (ball: ResolvedBall): void => {
  const encounter = ENCOUNTERS[game.encounter]
  const resolved = resolveDrop(game, encounter, ball, board.slotValues)
  game = resolved.game
  if (ball.owner === 'player') playHeroHit(ball, resolved.outcome)
  else playFoeHit(ball, resolved.outcome)
  if (encounter.isBoss) board.slotValues = shuffle(Math.random, board.slotValues)
}

const enemyDrop = (): void => {
  const encounter = ENCOUNTERS[game.encounter]
  dropBall(board, pickEnemyDropX(Math.random, board.slotValues, encounter.aim), INITIAL_STATS, 'enemy')
  story.attack('enemy')
  fx.beep(180, 0.06)
}

const runEnemyDrops = (): void => {
  const { queue, due } = tickQueue(pendingDrops)
  pendingDrops = queue
  for (let i = 0; i < due && game.enemyHp > 0 && game.playerHp > 0; i++) enemyDrop()
}

const checkEncounterEnd = (): void => {
  if (game.playerHp <= 0) return finishRun(false)
  if (game.enemyHp <= 0) return ENCOUNTERS[game.encounter].isBoss ? finishRun(true) : openShop()
  const isVolleyOver = game.ballsLeft === 0 && board.balls.length === 0 && pendingDrops.length === 0
  if (!isVolleyOver) return
  game = { ...game, ballsLeft: game.stats.ballsPerRound, enrage: game.enrage + 1 }
  story.shout('ENEMY ENRAGES!', '#ff5d5d')
  fx.beep(200, 0.3)
}

const trackFor = (): TrackName | null => {
  switch (game.phase) {
    case 'title':
      return 'title'
    case 'playing':
      return ENCOUNTERS[game.encounter].isBoss ? 'boss' : 'battle'
    case 'shop':
    case 'victory':
      return 'shop'
    case 'over':
      return null
  }
}

const tick = (): void => {
  fx.update()
  story.update()
  floaters = floaters
    .map((f) => ({ ...f, y: f.y - 0.6, life: f.life - 0.02 }))
    .filter((f) => f.life > 0)
  if (game.phase !== 'playing') return

  for (const ball of stepBoard(board)) scoreBall(ball)
  runEnemyDrops()
  checkEncounterEnd()
}

const armTool = (id: PegToolId | undefined): void => {
  if (!id || game.phase !== 'playing') return
  if ((game.toolCharges[id] ?? 0) <= 0) return void fx.beep(140, 0.05)
  const isSame = game.armed?.tool === id
  game = { ...game, armed: isSame ? null : { tool: id, picked: null } }
  fx.beep(isSame ? 300 : 500, 0.04)
}

const disarm = (): void => {
  if (game.armed) game = { ...game, armed: null }
}

// Edits only happen with no ball in flight, so rebuilding the matter world is safe.
const useArmedTool = (x: number, y: number): void => {
  const armed = game.armed
  if (!armed) return
  if (board.balls.length > 0) {
    floaters.push({ x, y, text: 'WAIT', life: 0.8 })
    return
  }
  const click = resolveToolClick(board.layout, armed, x, y)
  const charges = click.edit ? spendTool(game.toolCharges, armed.tool) : null
  if (!click.edit || !charges) {
    game = { ...game, armed: click.armed }
    if (click.armed === armed) fx.beep(140, 0.05)
    return
  }
  const pegEdits = [...game.pegEdits, click.edit]
  board = rebuildBoard(board, applyPegEdits(baseLayout, pegEdits), boardEvents)
  game = { ...game, toolCharges: charges, pegEdits, armed: null }
  fx.burst(x, y, '#7CFC00', 12)
  fx.beep(760, 0.08)
}

const toolChipAt = (x: number, y: number): PegToolId | undefined =>
  ownedTools(game.stats.pegTools).find((_, i) => hitRect(toolChipRect(i), x, y))?.id

const toCanvasX = (event: MouseEvent): number => {
  const rect = canvas.getBoundingClientRect()
  const x = ((event.clientX - rect.left) / rect.width) * W
  return Math.max(BALL_R + 4, Math.min(W - BALL_R - 4, x))
}

const toBoardY = (event: MouseEvent): number => {
  const rect = canvas.getBoundingClientRect()
  return ((event.clientY - rect.top) / rect.height) * canvas.height - STORY_H
}

const handleListClick = (count: number, x: number, y: number, onPick: (index: number) => void): void => {
  for (let i = 0; i < count; i++) {
    if (hitRect(listCardRect(i), x, y)) return onPick(i)
  }
}

const handleClick = (event: MouseEvent): void => {
  const x = toCanvasX(event)
  const y = toBoardY(event)

  switch (game.phase) {
    case 'title':
      if (hitRect(buttonRect, x, y)) startRun()
      else handleListClick(META_UPGRADES.length, x, y, buyMetaUpgrade)
      return
    case 'shop':
      if (hitRect(buttonRect, x, y)) startEncounter(game.encounter + 1)
      else handleListClick(game.offers.length, x, y, buyOffer)
      return
    case 'over':
    case 'victory':
      game = { ...game, phase: 'title', encounter: 0 }
      story.reset()
      return
    case 'playing': {
      const chip = toolChipAt(x, y)
      if (chip) return armTool(chip)
      if (game.armed) return useArmedTool(x, y)
      if (game.ballsLeft <= 0) return
      dropBall(board, x, game.stats)
      game = { ...game, ballsLeft: game.ballsLeft - 1 }
      // The foe answers each click with a drop of its own a short beat later, without waiting for the hero ball to land.
      // Split copies come from gates, not clicks, so they never earn the foe a drop.
      pendingDrops = [...pendingDrops, ENEMY_ATTACK_DELAY_FRAMES]
      fx.beep(330, 0.05)
    }
  }
}

const handleKey = (event: KeyboardEvent): void => {
  if (event.key === 'm' || event.key === 'M') return music.toggle()
  const isConfirm = event.key === 'Enter' || event.key === ' '
  const digit = Number(event.key) - 1

  switch (game.phase) {
    case 'title':
      if (isConfirm) startRun()
      else if (digit >= 0 && digit < META_UPGRADES.length) buyMetaUpgrade(digit)
      return
    case 'shop':
      if (isConfirm) startEncounter(game.encounter + 1)
      else if (digit >= 0 && digit < game.offers.length) buyOffer(digit)
      return
    case 'over':
    case 'victory':
      if (!isConfirm) return
      game = { ...game, phase: 'title', encounter: 0 }
      story.reset()
      return
    case 'playing':
      if (event.key === 'Escape') disarm()
      else if (digit >= 0) armTool(ownedTools(game.stats.pegTools)[digit]?.id)
      return
  }
}

canvas.addEventListener('mousemove', (event) => {
  game = { ...game, aimX: toCanvasX(event), aimY: toBoardY(event) }
})
canvas.addEventListener('contextmenu', (event) => {
  if (game.phase !== 'playing' || !game.armed) return
  event.preventDefault()
  disarm()
})
canvas.addEventListener('click', handleClick)
window.addEventListener('keydown', handleKey)

// Browsers only allow audio after a user gesture.
const unlockAudio = (): void => {
  resumeAudio()
  music.unlock()
}
window.addEventListener('pointerdown', unlockAudio)
window.addEventListener('keydown', unlockAudio)

const findKillShot = (): ResolvedBall | undefined => {
  if (game.phase !== 'playing' || game.enemyHp <= 0) return undefined
  return ballsNearFloor(board, SLOWMO_ZONE_Y).find((ball) => ball.owner === 'player' && scoreFor(ball).damage >= game.enemyHp)
}

const ease = (from: number, to: number): number => from + (to - from) * SLOWMO_EASE

let camera: Camera = { x: W / 2, y: H / 2, zoom: 1 }
let timeScale = 1

const updateSlowMo = (): void => {
  const shot = findKillShot()
  const target = shot ? { x: shot.x, y: shot.y, zoom: SLOWMO_ZOOM } : { ...camera, zoom: 1 }
  camera = { x: ease(camera.x, target.x), y: ease(camera.y, target.y), zoom: ease(camera.zoom, target.zoom) }
  timeScale = ease(timeScale, shot ? SLOWMO_TIME_SCALE : 1)
}

let last = performance.now()
let accumulator = 0
const frame = (now: number): void => {
  updateSlowMo()
  accumulator += Math.min(now - last, 100) * timeScale
  last = now
  while (accumulator >= STEP_MS) {
    tick()
    accumulator -= STEP_MS
  }
  music.play(trackFor())
  music.setIntensity(game.phase === 'playing' ? game.enrage : 0)
  music.setTimeScale(timeScale)
  draw(ctx, game, board, fx, floaters, story, camera, music.enabled)
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
