import { STORY_H, W } from './config'
import { BOSS_ENCOUNTER, ENCOUNTERS } from './encounters'
import { drawSprite, spriteSize } from './sprites'
import type { GameState } from './types'

export type Side = 'player' | 'enemy'

const FONT = 'ui-monospace, Menlo, Consolas, monospace'
const GROUND_Y = 150
const SCALE = 5
const CAGE_SCALE = 4
const HERO_X = 56
const LUNGE_FRAMES = 14
const LUNGE_DISTANCE = 30
const HURT_FRAMES = 18
const ENTRY_FRAMES = 50
const ENTRY_DISTANCE = 220
const DEATH_FRAMES = 40
const SCROLL_PER_ENCOUNTER = 240
const SCROLL_EASE = 0.04
const FLOATER_LIFE = 1.2
const BAR_W = 150
const BAR_H = 14

interface StoryFloater {
  x: number
  y: number
  text: string
  color: string
  life: number
}

interface Theme {
  readonly skyTop: string
  readonly skyBottom: string
  readonly far: string
  readonly near: string
  readonly ground: string
  readonly grass: string
}

const THEMES: readonly Theme[] = [
  { skyTop: '#1b3a5c', skyBottom: '#6fa8dc', far: '#2f5d62', near: '#3b7a57', ground: '#2d4a2f', grass: '#4ade80' },
  { skyTop: '#0e0c1c', skyBottom: '#2b2547', far: '#1f1b38', near: '#352f55', ground: '#26223d', grass: '#6d5fb5' },
  { skyTop: '#2a2f1a', skyBottom: '#7a8a3a', far: '#3f4a22', near: '#566a2c', ground: '#3b3320', grass: '#a3b83a' },
  { skyTop: '#2a0a0a', skyBottom: '#8a2a1f', far: '#3a1212', near: '#561a1a', ground: '#2b1414', grass: '#f97316' },
]

const hillHeight = (x: number, offset: number, base: number): number =>
  Math.round(base + Math.sin((x + offset) / 38) * 14 + Math.sin((x + offset) / 17) * 6)

export class Story {
  time = 0
  scroll = 0
  private scrollTarget = 0
  heroLunge = 0
  enemyLunge = 0
  heroHurt = 0
  enemyHurt = 0
  entry = 0
  dying = 0
  floaters: StoryFloater[] = []

  reset(): void {
    this.scroll = 0
    this.scrollTarget = 0
    this.heroLunge = 0
    this.enemyLunge = 0
    this.heroHurt = 0
    this.enemyHurt = 0
    this.entry = 0
    this.dying = 0
    this.floaters = []
  }

  startEncounter(index: number): void {
    this.scrollTarget = index * SCROLL_PER_ENCOUNTER
    this.entry = ENTRY_FRAMES
    this.dying = 0
    this.floaters = []
  }

  defeatEnemy(): void {
    this.dying = DEATH_FRAMES
  }

  attack(side: Side): void {
    if (side === 'player') this.heroLunge = LUNGE_FRAMES
    else this.enemyLunge = LUNGE_FRAMES
  }

  hit(side: Side, text: string, color: string): void {
    if (side === 'player') this.heroHurt = HURT_FRAMES
    else this.enemyHurt = HURT_FRAMES
    const x = side === 'player' ? HERO_X + 30 : W - 110
    this.floaters.push({ x, y: GROUND_Y - 80, text, color, life: FLOATER_LIFE })
  }

  shout(text: string, color: string): void {
    this.floaters.push({ x: W / 2, y: 70, text, color, life: FLOATER_LIFE * 1.5 })
  }

  isWalking(): boolean {
    return Math.abs(this.scrollTarget - this.scroll) > 3
  }

  update(): void {
    this.time += 1
    this.scroll += (this.scrollTarget - this.scroll) * SCROLL_EASE
    this.heroLunge = Math.max(0, this.heroLunge - 1)
    this.enemyLunge = Math.max(0, this.enemyLunge - 1)
    this.heroHurt = Math.max(0, this.heroHurt - 1)
    this.enemyHurt = Math.max(0, this.enemyHurt - 1)
    this.entry = Math.max(0, this.entry - 1)
    this.dying = Math.max(0, this.dying - 1)
    this.floaters = this.floaters
      .map((f) => ({ ...f, y: f.y - 0.5, life: f.life - 0.02 }))
      .filter((f) => f.life > 0)
  }
}

const lungeOffset = (framesLeft: number): number =>
  framesLeft > 0 ? Math.sin((1 - framesLeft / LUNGE_FRAMES) * Math.PI) * LUNGE_DISTANCE : 0

const blinkAlpha = (hurtFrames: number): number => (hurtFrames > 0 && Math.floor(hurtFrames / 3) % 2 === 0 ? 0.3 : 1)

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

const drawBackground = (ctx: CanvasRenderingContext2D, theme: Theme, scroll: number): void => {
  const sky = ctx.createLinearGradient(0, 0, 0, GROUND_Y)
  sky.addColorStop(0, theme.skyTop)
  sky.addColorStop(1, theme.skyBottom)
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, W, GROUND_Y)

  ctx.fillStyle = theme.far
  for (let x = 0; x < W; x += 8) {
    const h = hillHeight(x, scroll * 0.3, 34)
    ctx.fillRect(x, GROUND_Y - h, 8, h)
  }
  ctx.fillStyle = theme.near
  for (let x = 0; x < W; x += 8) {
    const h = hillHeight(x + 90, scroll * 0.6, 18)
    ctx.fillRect(x, GROUND_Y - h, 8, h)
  }

  ctx.fillStyle = theme.ground
  ctx.fillRect(0, GROUND_Y, W, STORY_H - GROUND_Y)
  ctx.fillStyle = theme.grass
  ctx.fillRect(0, GROUND_Y, W, 6)
  const shift = Math.round(scroll) % 32
  for (let x = -shift; x < W; x += 32) ctx.fillRect(x, GROUND_Y + 22, 14, 4)
}

const drawBar = (
  ctx: CanvasRenderingContext2D,
  x: number,
  label: string,
  hp: number,
  maxHp: number,
  color: string,
): void => {
  const y = 12
  ctx.fillStyle = 'rgba(0, 0, 0, 0.55)'
  ctx.fillRect(x - 2, y - 2, BAR_W + 4, BAR_H + 4)
  ctx.fillStyle = color
  ctx.fillRect(x, y, BAR_W * Math.max(0, hp / maxHp), BAR_H)
  drawText(ctx, `${label} ${hp}/${maxHp}`, x + BAR_W / 2, y + 11, 10, '#ffffff', 'center')
}

const drawFloaters = (ctx: CanvasRenderingContext2D, story: Story): void => {
  for (const f of story.floaters) {
    ctx.globalAlpha = Math.max(0, Math.min(1, f.life))
    drawText(ctx, f.text, f.x, f.y, 20, f.color, 'center')
  }
  ctx.globalAlpha = 1
}

const drawVictoryScene = (ctx: CanvasRenderingContext2D, story: Story): void => {
  const hero = spriteSize('hero', SCALE)
  const cat = spriteSize('captive', CAGE_SCALE)
  drawSprite(ctx, 'hero', 170, GROUND_Y - hero.h + Math.round(Math.sin(story.time / 6) * 2), SCALE)
  drawSprite(ctx, 'captive', 260, GROUND_Y - cat.h, CAGE_SCALE, { hideCage: true })
  const heartY = 70 - (story.time % 60) * 0.5
  drawText(ctx, '♥', 250, heartY, 18, '#ff6b9d', 'center')
  drawText(ctx, '♥', 290, heartY + 14, 14, '#ff6b9d', 'center')
  drawText(ctx, 'CAPTIVE RESCUED!', W / 2, 36, 22, '#ffd60a', 'center')
}

const drawTitleScene = (ctx: CanvasRenderingContext2D, story: Story): void => {
  const hero = spriteSize('hero', SCALE)
  const cat = spriteSize('captive', CAGE_SCALE)
  drawSprite(ctx, 'hero', HERO_X, GROUND_Y - hero.h + Math.round(Math.sin(story.time / 20)), SCALE)
  drawSprite(ctx, 'captive', W - 70, GROUND_Y - cat.h, CAGE_SCALE)
  drawText(ctx, 'RESCUE THE CAPTIVE', W / 2, 60, 16, '#e9e7ff', 'center')
}

const drawEncounterScene = (ctx: CanvasRenderingContext2D, game: GameState, story: Story): void => {
  const encounter = ENCOUNTERS[game.encounter]
  const hero = spriteSize('hero', SCALE)
  const foe = spriteSize(encounter.sprite, SCALE)
  const isActive = game.phase === 'playing' || game.phase === 'over'
  const isShowingEnemy = isActive || story.dying > 0

  if (game.encounter === BOSS_ENCOUNTER) {
    const cat = spriteSize('captive', CAGE_SCALE)
    drawSprite(ctx, 'captive', W - 70, GROUND_Y - cat.h, CAGE_SCALE)
  }

  if (isShowingEnemy) {
    const entryOffset = ENTRY_DISTANCE * (story.entry / ENTRY_FRAMES) ** 2
    const baseX = encounter.isBoss ? W - 165 : W - 140
    const alpha = story.dying > 0 ? story.dying / DEATH_FRAMES : blinkAlpha(story.enemyHurt)
    const bob = Math.round(Math.sin(story.time / 10) * 2)
    drawSprite(ctx, encounter.sprite, baseX + entryOffset - lungeOffset(story.enemyLunge), GROUND_Y - foe.h + bob, SCALE, {
      alpha,
    })
  }

  const walkBob = story.isWalking() ? Math.round(Math.sin(story.time / 3) * 2) : Math.round(Math.sin(story.time / 20))
  const heroAlpha = game.phase === 'over' ? 0.35 : blinkAlpha(story.heroHurt)
  drawSprite(ctx, 'hero', HERO_X + lungeOffset(story.heroLunge), GROUND_Y - hero.h + walkBob, SCALE, { alpha: heroAlpha })

  if (isActive) {
    drawBar(ctx, W - BAR_W - 16, encounter.name.toUpperCase(), Math.max(0, game.enemyHp), encounter.maxHp, '#f87171')
  }
  drawBar(ctx, 16, 'HERO', game.playerHp, game.stats.maxHp, '#4ade80')
}

export const drawStory = (ctx: CanvasRenderingContext2D, game: GameState, story: Story): void => {
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, 0, W, STORY_H)
  ctx.clip()

  const themeIndex = game.phase === 'title' ? 0 : Math.min(game.encounter, THEMES.length - 1)
  drawBackground(ctx, THEMES[themeIndex], story.scroll)

  if (game.phase === 'title') drawTitleScene(ctx, story)
  else if (game.phase === 'victory') drawVictoryScene(ctx, story)
  else drawEncounterScene(ctx, game, story)

  drawFloaters(ctx, story)
  ctx.restore()
}
