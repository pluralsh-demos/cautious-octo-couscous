import { ballOwner, type Board, heroBallsInPlay, ZONE_GLOW_FRAMES } from './board'
import {
  BALL_R,
  BUMPER_R,
  DROP_Y,
  FLOOR_Y,
  GATE_GLOW_FRAMES,
  GATE_THICKNESS,
  H,
  MAX_BALLS_IN_PLAY,
  PEG_GLOW_FRAMES,
  PEG_R,
  SLOT_COUNT,
  SLOT_W,
  STORY_H,
  TOTAL_H,
  W,
  WELL_RADIUS,
  WINDMILL_LENGTH,
  WINDMILL_THICKNESS,
} from './config'
import { enemySlotValue } from './duel'
import { BOSS_ENCOUNTER, ENCOUNTERS } from './encounters'
import type { Fx } from './fx'
import { META_UPGRADES, metaLevel } from './meta'
import type { Gate, GateKind, Peg } from './layout'
import { PEG_KIND_COLORS, applyPegEdit, clampReach, nearestPeg, ownedTools, pegTool, resolveToolClick } from './pegEdits'
import { Story, drawStory } from './story'
import type { FloatingText, GameState } from './types'
import type { Zone, ZoneKind } from './zones'

const FONT = 'ui-monospace, Menlo, Consolas, monospace'
const COLORS = {
  bg: '#07061a',
  peg: '#8ee7ff',
  bumper: '#ff3df2',
  spinner: '#ffb703',
  ball: '#fdfdfd',
  enemyBall: '#ff4d4d',
  text: '#e9e7ff',
  dim: '#7b78a8',
  good: '#7CFC00',
  bad: '#ff5d5d',
  card: '#17143a',
}

export interface ZoneStyle {
  readonly color: string
  readonly pitch: number
}

export const ZONE_STYLES: Readonly<Record<ZoneKind, ZoneStyle>> = {
  slow: { color: '#5b8cff', pitch: 180 },
  boost: { color: '#7CFC00', pitch: 700 },
  power: { color: '#ff3d6e', pitch: 960 },
  wind: { color: '#c9f2ff', pitch: 440 },
}

const ZONE_FILL_ALPHA = 0.13
const ZONE_GLOW_ALPHA = 0.22

const zoneLabel = (zone: Zone): string => {
  switch (zone.kind) {
    case 'slow':
      return 'SLOW'
    case 'boost':
      return 'BOOST'
    case 'power':
      return `DMG x${zone.multiplier}`
    case 'wind':
      return zone.push < 0 ? '<< WIND' : 'WIND >>'
  }
}

const drawZone = (ctx: CanvasRenderingContext2D, zone: Zone, glowFrames: number): void => {
  const { color } = ZONE_STYLES[zone.kind]
  const glow = glowFrames / ZONE_GLOW_FRAMES
  ctx.save()
  ctx.fillStyle = color
  ctx.globalAlpha = ZONE_FILL_ALPHA + glow * ZONE_GLOW_ALPHA
  ctx.fillRect(zone.x, zone.y, zone.w, zone.h)
  ctx.globalAlpha = 0.7
  ctx.strokeStyle = color
  ctx.lineWidth = 1.5
  ctx.setLineDash([6, 4])
  ctx.strokeRect(zone.x + 0.75, zone.y + 0.75, zone.w - 1.5, zone.h - 1.5)
  ctx.globalAlpha = 0.85
  ctx.font = `bold 10px ${FONT}`
  ctx.textAlign = 'center'
  ctx.fillText(zoneLabel(zone), zone.x + zone.w / 2, zone.y + 12)
  ctx.restore()
}

export const GATE_COLORS: Record<GateKind, string> = { split: '#7CFC00', charge: '#ffd60a' }

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

export const listCardRect = (index: number): Rect => ({ x: 40, y: 145 + index * 78, w: 400, h: 68 })
export const toolChipRect = (index: number): Rect => ({ x: 8 + index * 58, y: 54, w: 54, h: 26 })
export const buttonRect: Rect = { x: 40, y: 560, w: 400, h: 56 }

export const hitRect = (rect: Rect, x: number, y: number): boolean =>
  x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h

const slotColor = (value: number): string => {
  if (value >= 10) return '#ffd60a'
  if (value >= 5) return '#ff7b00'
  if (value >= 2) return '#4cc9f0'
  if (value >= 1) return '#4361ee'
  return '#3a3560'
}

const drawCircle = (ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, glow = 0): void => {
  ctx.save()
  ctx.fillStyle = color
  ctx.shadowColor = color
  ctx.shadowBlur = glow
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

const PEG_GHOST_ALPHA = 0.25
const PEG_GLOW_GROWTH = 2
const PEG_GLOW_BLUR = 18

const drawPeg = (
  ctx: CanvasRenderingContext2D,
  peg: Peg,
  angle: number,
  glowFrames: number,
  isGhost: boolean,
): void => {
  const { x, y, r } = peg
  const kind = peg.kind ?? 'normal'
  const glow = glowFrames / PEG_GLOW_FRAMES
  const color = glow > 0 ? COLORS.text : PEG_KIND_COLORS[kind]
  ctx.globalAlpha = isGhost ? PEG_GHOST_ALPHA : 1
  if (kind === 'well') {
    ctx.save()
    ctx.globalAlpha *= 0.18
    drawCircle(ctx, x, y, WELL_RADIUS, PEG_KIND_COLORS.well)
    ctx.restore()
  }
  if (kind === 'windmill') {
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(angle)
    ctx.fillStyle = color
    ctx.shadowColor = color
    ctx.shadowBlur = 8 + glow * PEG_GLOW_BLUR
    ctx.fillRect(-WINDMILL_LENGTH / 2, -WINDMILL_THICKNESS / 2, WINDMILL_LENGTH, WINDMILL_THICKNESS)
    ctx.restore()
  } else {
    drawCircle(ctx, x, y, r + glow * PEG_GLOW_GROWTH + (kind === 'normal' ? 0 : 1), color, 6 + glow * PEG_GLOW_BLUR)
  }
  if (kind === 'super') drawRing(ctx, x, y, r + 4, color)
  ctx.globalAlpha = 1
}

const drawGate = (ctx: CanvasRenderingContext2D, gate: Gate, glowFrames: number): void => {
  const glow = glowFrames / GATE_GLOW_FRAMES
  ctx.save()
  ctx.strokeStyle = GATE_COLORS[gate.kind]
  ctx.shadowColor = GATE_COLORS[gate.kind]
  ctx.shadowBlur = 8 + glow * 16
  ctx.globalAlpha = 0.55 + glow * 0.45
  ctx.lineWidth = GATE_THICKNESS / 2 + glow * 3
  ctx.setLineDash(gate.kind === 'split' ? [6, 4] : [])
  ctx.beginPath()
  ctx.moveTo(gate.x1, gate.y1)
  ctx.lineTo(gate.x2, gate.y2)
  ctx.stroke()
  ctx.restore()
}

const drawRing = (ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, dashed = false): void => {
  ctx.save()
  ctx.strokeStyle = color
  ctx.lineWidth = 2
  if (dashed) ctx.setLineDash([4, 4])
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.stroke()
  ctx.restore()
}

export interface Camera {
  x: number
  y: number
  zoom: number
}

const drawText = (
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  size: number,
  color: string,
  align: CanvasTextAlign = 'left',
): void => {
  ctx.fillStyle = color
  ctx.font = `bold ${size}px ${FONT}`
  ctx.textAlign = align
  ctx.fillText(text, x, y)
}

const drawCard = (
  ctx: CanvasRenderingContext2D,
  rect: Rect,
  title: string,
  description: string,
  right: string,
  rightColor: string,
  isDimmed: boolean,
): void => {
  ctx.globalAlpha = isDimmed ? 0.45 : 1
  ctx.fillStyle = COLORS.card
  ctx.strokeStyle = COLORS.peg
  ctx.lineWidth = 2
  ctx.fillRect(rect.x, rect.y, rect.w, rect.h)
  ctx.strokeRect(rect.x, rect.y, rect.w, rect.h)
  drawText(ctx, title, rect.x + 16, rect.y + 28, 16, COLORS.text)
  drawText(ctx, description, rect.x + 16, rect.y + 52, 12, COLORS.dim)
  drawText(ctx, right, rect.x + rect.w - 16, rect.y + 28, 16, rightColor, 'right')
  ctx.globalAlpha = 1
}

const drawButton = (ctx: CanvasRenderingContext2D, label: string): void => {
  const r = buttonRect
  ctx.fillStyle = COLORS.bumper
  ctx.fillRect(r.x, r.y, r.w, r.h)
  drawText(ctx, label, r.x + r.w / 2, r.y + 35, 20, COLORS.bg, 'center')
}

const drawBoard = (ctx: CanvasRenderingContext2D, board: Board): void => {
  for (let i = 0; i < SLOT_COUNT; i++) {
    const value = board.slotValues[i]
    ctx.fillStyle = slotColor(value)
    ctx.globalAlpha = 0.35
    ctx.fillRect(i * SLOT_W, FLOOR_Y, SLOT_W, H - FLOOR_Y)
    ctx.globalAlpha = 1
    drawText(ctx, `x${value}`, i * SLOT_W + SLOT_W / 2, FLOOR_Y + 40, 16, slotColor(value), 'center')
    const foeValue = enemySlotValue(value)
    drawText(ctx, `foe x${foeValue}`, i * SLOT_W + SLOT_W / 2, FLOOR_Y + 60, 10, foeValue > 0 ? COLORS.bad : COLORS.dim, 'center')
  }
  ctx.fillStyle = COLORS.dim
  for (let i = 1; i < SLOT_COUNT; i++) ctx.fillRect(i * SLOT_W - 2, FLOOR_Y, 4, 70)

  board.layout.zones.forEach((zone, i) => drawZone(ctx, zone, board.zoneGlow.get(i) ?? 0))
  board.layout.gates.forEach((g, i) => drawGate(ctx, g, board.gateGlow.get(i) ?? 0))
  board.layout.pegs.forEach((p, i) =>
    drawPeg(ctx, p, board.pegBodies[i]?.angle ?? 0, board.pegGlow.get(i) ?? 0, board.pegGhost.has(i)),
  )
  for (const b of board.bumpers) {
    drawCircle(ctx, b.body.position.x, b.body.position.y, BUMPER_R, COLORS.bumper, 22)
    drawCircle(ctx, b.body.position.x, b.body.position.y, BUMPER_R * 0.45, '#ffd1fb')
  }
  for (const s of board.spinners) {
    ctx.save()
    ctx.translate(s.body.position.x, s.body.position.y)
    ctx.rotate(s.body.angle)
    ctx.fillStyle = COLORS.spinner
    ctx.shadowColor = COLORS.spinner
    ctx.shadowBlur = 12
    ctx.fillRect(-35, -4, 70, 8)
    ctx.restore()
  }
  for (const ball of board.balls) {
    const color = ballOwner(board, ball) === 'enemy' ? COLORS.enemyBall : COLORS.ball
    drawCircle(ctx, ball.position.x, ball.position.y, BALL_R, color, 14)
  }
}

const drawHud = (ctx: CanvasRenderingContext2D, game: GameState, board: Board): void => {
  const encounter = ENCOUNTERS[game.encounter]
  drawText(ctx, `FOE ${game.encounter + 1}/${ENCOUNTERS.length}`, 16, 26, 16, COLORS.text)
  drawText(ctx, `COINS ${game.coins}`, W / 2, 26, 16, COLORS.spinner, 'center')
  const tillEnrage = game.ballsTillEnrage
  drawText(ctx, `${tillEnrage} BALL${tillEnrage === 1 ? '' : 'S'} TILL ENRAGED`, W - 16, 24, 12, tillEnrage === 1 ? COLORS.bad : COLORS.text, 'right')
  const isFull = heroBallsInPlay(board) >= MAX_BALLS_IN_PLAY
  drawText(ctx, `MAX ${MAX_BALLS_IN_PLAY} BALLS IN PLAY`, W - 16, 40, 10, isFull ? COLORS.bad : COLORS.dim, 'right')
  const rage = game.enrage > 0 ? `   ENRAGE x${game.enrage}` : ''
  drawText(ctx, `${encounter.name}${rage}`, W / 2, 46, 11, game.enrage > 0 ? COLORS.bad : COLORS.dim, 'center')
}

const drawToolBar = (ctx: CanvasRenderingContext2D, game: GameState): void => {
  if (game.phase !== 'playing') return
  ownedTools(game.stats.pegTools).forEach((tool, i) => {
    const rect = toolChipRect(i)
    const isArmed = game.armed?.tool === tool.id
    ctx.globalAlpha = (game.toolCharges[tool.id] ?? 0) > 0 ? 1 : 0.35
    ctx.fillStyle = isArmed ? tool.color : COLORS.card
    ctx.strokeStyle = tool.color
    ctx.lineWidth = 2
    ctx.fillRect(rect.x, rect.y, rect.w, rect.h)
    ctx.strokeRect(rect.x, rect.y, rect.w, rect.h)
    const textColor = isArmed ? COLORS.bg : tool.color
    drawText(ctx, `${i + 1} ${tool.label}`, rect.x + rect.w / 2, rect.y + 11, 9, textColor, 'center')
    drawText(ctx, `x${game.toolCharges[tool.id] ?? 0}`, rect.x + rect.w / 2, rect.y + 22, 9, textColor, 'center')
    ctx.globalAlpha = 1
  })
}

const editHint = (game: GameState, board: Board): string => {
  if (!game.armed) return ''
  if (board.balls.length > 0) return 'Wait for the ball to land'
  const tool = pegTool(game.armed.tool)
  if (tool.id === 'add') return `${tool.label}: click an empty spot  (Esc cancels)`
  if (tool.reach !== undefined && game.armed.picked !== null) return `${tool.label}: click where it goes  (Esc cancels)`
  return `${tool.label}: click a peg  (Esc cancels)`
}

// Preview of what the armed tool would do at the cursor. Green = legal, red = not.
const drawEditPreview = (ctx: CanvasRenderingContext2D, game: GameState, board: Board): void => {
  const armed = game.armed
  if (game.phase !== 'playing' || !armed) return
  drawText(ctx, editHint(game, board), W / 2, 112, 11, COLORS.text, 'center')
  const tool = pegTool(armed.tool)
  const layout = board.layout
  const { aimX: x, aimY: y } = game
  const legalColor = (ok: boolean): string => (ok ? COLORS.good : COLORS.bad)

  if (tool.id === 'add') {
    const ok = applyPegEdit(layout, { type: 'add', x, y }) !== null
    ctx.globalAlpha = 0.7
    drawCircle(ctx, x, y, PEG_R, legalColor(ok))
    ctx.globalAlpha = 1
    return
  }
  const picked = armed.picked !== null ? layout.pegs[armed.picked] : undefined
  if (picked && tool.reach !== undefined) {
    drawRing(ctx, picked.x, picked.y, tool.reach, tool.color, true)
    drawRing(ctx, picked.x, picked.y, PEG_R + 5, tool.color)
    const target = clampReach(picked, x, y, tool.reach)
    const ok = applyPegEdit(layout, { type: 'move', index: armed.picked ?? -1, ...target }) !== null
    ctx.globalAlpha = 0.7
    drawCircle(ctx, target.x, target.y, PEG_R, legalColor(ok))
    ctx.globalAlpha = 1
    return
  }
  const index = nearestPeg(layout, x, y)
  if (index === null) return
  const peg = layout.pegs[index]
  const ok = tool.reach !== undefined || resolveToolClick(layout, armed, x, y).edit !== null
  drawRing(ctx, peg.x, peg.y, PEG_R + 6, ok ? tool.color : COLORS.bad)
}

const drawAim = (ctx: CanvasRenderingContext2D, game: GameState, board: Board): void => {
  if (game.phase !== 'playing' || game.armed || heroBallsInPlay(board) >= MAX_BALLS_IN_PLAY) return
  ctx.save()
  ctx.strokeStyle = COLORS.dim
  ctx.setLineDash([4, 6])
  ctx.beginPath()
  ctx.moveTo(game.aimX, DROP_Y + 12)
  ctx.lineTo(game.aimX, FLOOR_Y)
  ctx.stroke()
  ctx.restore()
  ctx.globalAlpha = 0.6
  drawCircle(ctx, game.aimX, DROP_Y, BALL_R, COLORS.ball)
  ctx.globalAlpha = 1
}

const drawTitle = (ctx: CanvasRenderingContext2D, game: GameState): void => {
  drawText(ctx, 'PLINKO WARS', W / 2, 62, 38, COLORS.bumper, 'center')
  drawText(ctx, `Beat ${ENCOUNTERS.length - 1} foes. Defeat ${ENCOUNTERS[BOSS_ENCOUNTER].name}.`, W / 2, 90, 13, COLORS.dim, 'center')
  const { bank, best, wins } = game.meta
  drawText(ctx, `BANK ${bank}   BEST ${best}   WINS ${wins}`, W / 2, 124, 14, COLORS.spinner, 'center')
  META_UPGRADES.forEach((upgrade, i) => {
    const level = metaLevel(game.meta, upgrade.id)
    const isMax = level >= upgrade.maxLevel
    const cost = isMax ? 0 : upgrade.cost(level)
    const canBuy = !isMax && bank >= cost
    drawCard(
      ctx,
      listCardRect(i),
      `${i + 1}. ${upgrade.name}  Lv ${level}/${upgrade.maxLevel}`,
      upgrade.description,
      isMax ? 'MAX' : `${cost}`,
      canBuy ? COLORS.good : COLORS.bad,
      isMax,
    )
  })
  drawButton(ctx, 'START RUN')
}

const drawShop = (ctx: CanvasRenderingContext2D, game: GameState): void => {
  drawText(ctx, `${ENCOUNTERS[game.encounter].name.toUpperCase()} DEFEATED`, W / 2, 66, 24, COLORS.good, 'center')
  drawText(ctx, `COINS ${game.coins}   HP ${game.playerHp}/${game.stats.maxHp}`, W / 2, 102, 18, COLORS.spinner, 'center')
  drawText(ctx, 'Buy upgrades (click or press 1-4)', W / 2, 126, 12, COLORS.dim, 'center')
  game.offers.forEach((offer, i) => {
    const canBuy = !offer.sold && game.coins >= offer.price
    drawCard(
      ctx,
      listCardRect(i),
      `${i + 1}. ${offer.upgrade.name}`,
      offer.upgrade.description,
      offer.sold ? 'SOLD' : `${offer.price}c`,
      canBuy ? COLORS.good : COLORS.bad,
      offer.sold,
    )
  })
  const next = ENCOUNTERS[game.encounter + 1]
  drawButton(ctx, next.isBoss ? `FACE ${next.name.toUpperCase()}` : `NEXT: ${next.name.toUpperCase()}`)
}

const drawRunEnd = (ctx: CanvasRenderingContext2D, game: GameState): void => {
  const isWin = game.phase === 'victory'
  const title = isWin ? 'VICTORY' : 'RUN OVER'
  drawText(ctx, title, W / 2, 250, 40, isWin ? COLORS.good : COLORS.bumper, 'center')
  if (!isWin) {
    drawText(ctx, `Felled by ${ENCOUNTERS[game.encounter].name}`, W / 2, 300, 18, COLORS.text, 'center')
  }
  drawText(ctx, `Coins earned ${game.totalEarned}`, W / 2, 335, 18, COLORS.text, 'center')
  drawText(ctx, `Banked +${game.bankGain}${isWin ? ' (win bonus)' : ''}`, W / 2, 370, 18, COLORS.spinner, 'center')
  drawText(ctx, 'Click or press Enter to continue', W / 2, 450, 14, COLORS.dim, 'center')
}

const drawOverlay = (ctx: CanvasRenderingContext2D, game: GameState): void => {
  if (game.phase === 'playing') return
  ctx.fillStyle = 'rgba(7, 6, 26, 0.92)'
  ctx.fillRect(0, 0, W, H)
  if (game.phase === 'title') drawTitle(ctx, game)
  else if (game.phase === 'shop') drawShop(ctx, game)
  else drawRunEnd(ctx, game)
}

export const draw = (
  ctx: CanvasRenderingContext2D,
  game: GameState,
  board: Board,
  fx: Fx,
  floaters: readonly FloatingText[],
  story: Story,
  camera: Camera,
): void => {
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.fillStyle = COLORS.bg
  ctx.fillRect(0, 0, W, TOTAL_H)

  drawStory(ctx, game, story)

  ctx.save()
  ctx.translate(0, STORY_H)
  ctx.beginPath()
  ctx.rect(0, 0, W, H)
  ctx.clip()

  ctx.save()
  ctx.translate((Math.random() - 0.5) * fx.shake, (Math.random() - 0.5) * fx.shake)
  ctx.translate(camera.x, camera.y)
  ctx.scale(camera.zoom, camera.zoom)
  ctx.translate(-camera.x, -camera.y)
  drawBoard(ctx, board)
  drawAim(ctx, game, board)
  drawEditPreview(ctx, game, board)
  for (const p of fx.particles) {
    ctx.globalAlpha = Math.max(0, p.life)
    drawCircle(ctx, p.x, p.y, 2.5, p.color)
  }
  ctx.globalAlpha = 1
  for (const f of floaters) {
    ctx.globalAlpha = Math.max(0, f.life)
    drawText(ctx, f.text, f.x, f.y, 18, '#ffd60a', 'center')
  }
  ctx.globalAlpha = 1
  ctx.restore()

  drawHud(ctx, game, board)
  drawToolBar(ctx, game)
  drawOverlay(ctx, game)
  ctx.restore()

  ctx.fillStyle = COLORS.bumper
  ctx.fillRect(0, STORY_H - 2, W, 2)
}
