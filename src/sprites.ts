export type SpriteId = 'hero' | 'slime' | 'bat' | 'goblin' | 'boss' | 'captive'

interface SpriteDef {
  readonly rows: readonly string[]
  readonly palette: Readonly<Record<string, string>>
}

const SPRITES: Readonly<Record<SpriteId, SpriteDef>> = {
  hero: {
    palette: { h: '#9aa5b1', s: '#f2c9a0', k: '#1f2937', b: '#3b82f6', B: '#1e3a8a', w: '#e5e7eb' },
    rows: [
      '...hhhhh....',
      '..hhhhhhh..w',
      '..hsssssh..w',
      '..ssksskss.w',
      '...ssssss..w',
      '..bbbbbbbbww',
      '.sbbbbbbbb.w',
      '..bBBBBBb...',
      '..bbbbbbb...',
      '..kk....kk..',
      '..kk....kk..',
      '.kkk...kkk..',
    ],
  },
  slime: {
    palette: { g: '#4ade80', G: '#16a34a', w: '#ffffff', k: '#111827' },
    rows: [
      '............',
      '............',
      '....gggg....',
      '...gggggg...',
      '..gggggggg..',
      '..gwkggwkg..',
      '.gggggggggg.',
      '.gggkkkkggg.',
      '.gggggggggg.',
      '.Gggggggggg.',
      'GGGGGGGGGGGG',
      '............',
    ],
  },
  bat: {
    palette: { p: '#7c3aed', P: '#4c1d95', r: '#ef4444', w: '#ffffff', k: '#111827' },
    rows: [
      '............',
      'P....pp....P',
      'PP..pppp..PP',
      'PpPppppppPpP',
      'PpppwrrwpppP',
      '..PppppppP..',
      '...PppppP...',
      '....PppP....',
      '....k..k....',
      '............',
      '............',
      '............',
    ],
  },
  goblin: {
    palette: { g: '#84cc16', G: '#3f6212', y: '#facc15', k: '#111827', w: '#ffffff', b: '#92400e' },
    rows: [
      '............',
      'GG........GG',
      '.GGggggggGG.',
      '..gggggggg..',
      '..gykggkyg..',
      '..gggwwggg..',
      '...gggggg...',
      '..bbbbbbbb..',
      '.gbbbbbbbbg.',
      '..bbbbbbbb..',
      '...gg..gg...',
      '..GGG..GGG..',
    ],
  },
  boss: {
    palette: { o: '#f97316', R: '#dc2626', D: '#7f1d1d', y: '#facc15', k: '#111827', w: '#ffffff' },
    rows: [
      'o..............o',
      'oo............oo',
      '.oo..RRRRRR..oo.',
      '..oRRRRRRRRRRo..',
      '...RRRRRRRRRR...',
      '..RRyyRRRRyyRR..',
      '..RRykRRRRkyRR..',
      '..RRRRRRRRRRRR..',
      '..RRwRwRwRwRRR..',
      '...RRRRRRRRRR...',
      '..DDRRRRRRRRDD..',
      '.DDDRRRRRRRRDDD.',
      '.DDDDRRRRRRDDDD.',
      '..DD.RRRRRR.DD..',
      '....DDD..DDD....',
      '...kkkk..kkkk...',
    ],
  },
  captive: {
    palette: { c: '#9ca3af', f: '#fbcfe8', k: '#111827', y: '#facc15' },
    rows: [
      'cccccccccccc',
      'c..........c',
      'c...ff.ff..c',
      'c...ffffff.c',
      'c...fkffkf.c',
      'c...ffyyff.c',
      'c...ffffff.c',
      'c...f.ff.f.c',
      'c..........c',
      'c..........c',
      'cccccccccccc',
      '............',
    ],
  },
}

const CAGE_CHAR = 'c'
const cache = new Map<string, HTMLCanvasElement>()

export interface SpriteSize {
  readonly w: number
  readonly h: number
}

export const spriteSize = (id: SpriteId, scale: number): SpriteSize => {
  const { rows } = SPRITES[id]
  return { w: Math.max(...rows.map((r) => r.length)) * scale, h: rows.length * scale }
}

const buildSprite = (id: SpriteId, scale: number, hideCage: boolean): HTMLCanvasElement => {
  const { rows, palette } = SPRITES[id]
  const size = spriteSize(id, scale)
  const canvas = document.createElement('canvas')
  canvas.width = size.w
  canvas.height = size.h
  const g = canvas.getContext('2d')
  if (!g) return canvas
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const key = row[x]
      const color = palette[key]
      if (!color || (hideCage && key === CAGE_CHAR)) continue
      g.fillStyle = color
      g.fillRect(x * scale, y * scale, scale, scale)
    }
  })
  return canvas
}

export interface DrawSpriteOptions {
  readonly alpha?: number
  readonly hideCage?: boolean
}

export const drawSprite = (
  ctx: CanvasRenderingContext2D,
  id: SpriteId,
  x: number,
  y: number,
  scale: number,
  options: DrawSpriteOptions = {},
): void => {
  const hideCage = options.hideCage ?? false
  const key = `${id}:${scale}:${hideCage}`
  let sprite = cache.get(key)
  if (!sprite) {
    sprite = buildSprite(id, scale, hideCage)
    cache.set(key, sprite)
  }
  ctx.save()
  ctx.globalAlpha *= options.alpha ?? 1
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(sprite, Math.round(x), Math.round(y))
  ctx.restore()
}
