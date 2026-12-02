import type { RunLog } from './game'
import type { SimParams } from './params'

export interface FoeSummary {
  foe: string
  reachedPct: number
  /** Share of runs that reached this foe and beat it. */
  clearPct: number
  hpStart: number
  hpEnd: number
  damageTaken: number
  balls: number
  volleys: number
  coins: number
  seconds: number
}

export interface Summary {
  runs: number
  winPct: number
  winCi95: number
  bankGain: number
  totalEarned: number
  foes: FoeSummary[]
  itemsPerRun: Record<string, number>
}

const mean = (xs: number[]): number => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0)

export const summarize = (logs: RunLog[], params: SimParams): Summary => {
  const n = logs.length
  const wins = logs.filter((l) => l.won).length
  const p = n ? wins / n : 0
  const items: Record<string, number> = {}
  for (const log of logs) for (const id of log.bought) items[id] = (items[id] ?? 0) + 1 / n
  return {
    runs: n,
    winPct: 100 * p,
    winCi95: 100 * 1.96 * Math.sqrt((p * (1 - p)) / Math.max(1, n)),
    bankGain: mean(logs.map((l) => l.bankGain)),
    totalEarned: mean(logs.map((l) => l.totalEarned)),
    itemsPerRun: items,
    foes: params.foes.map((foe, i) => {
      const fights = logs.flatMap((l) => (l.fights[i] ? [l.fights[i]] : []))
      const cleared = fights.filter((f) => f.won)
      return {
        foe: foe.name,
        reachedPct: (100 * fights.length) / Math.max(1, n),
        clearPct: (100 * cleared.length) / Math.max(1, fights.length),
        hpStart: mean(fights.map((f) => f.hpStart)),
        hpEnd: mean(cleared.map((f) => f.hpEnd)),
        damageTaken: mean(fights.map((f) => f.damageTaken)),
        balls: mean(fights.map((f) => f.ballsDropped)),
        volleys: mean(fights.map((f) => f.volleys)),
        coins: mean(fights.map((f) => f.coinsEarned)),
        seconds: mean(fights.map((f) => f.frames / 60)),
      }
    }),
  }
}

const pad = (s: string | number, w: number): string => String(s).padStart(w)
const f1 = (x: number): string => x.toFixed(1)

export const formatSummary = (title: string, s: Summary): string => {
  const lines = [
    `== ${title}`,
    `runs ${s.runs}   win ${f1(s.winPct)}% ±${f1(s.winCi95)}   bank/run ${f1(s.bankGain)}   earned/run ${f1(s.totalEarned)}`,
    '',
    `${'foe'.padEnd(15)}${pad('reach%', 8)}${pad('clear%', 8)}${pad('hpIn', 7)}${pad('hpOut', 7)}${pad('dmgIn', 7)}${pad('balls', 7)}${pad('volley', 8)}${pad('coins', 7)}${pad('secs', 6)}`,
    ...s.foes.map(
      (f) =>
        `${f.foe.padEnd(15)}${pad(f1(f.reachedPct), 8)}${pad(f1(f.clearPct), 8)}${pad(f1(f.hpStart), 7)}${pad(f1(f.hpEnd), 7)}${pad(f1(f.damageTaken), 7)}${pad(f1(f.balls), 7)}${pad(f1(f.volleys), 8)}${pad(f1(f.coins), 7)}${pad(f1(f.seconds), 6)}`,
    ),
  ]
  const items = Object.entries(s.itemsPerRun).sort((a, b) => b[1] - a[1])
  if (items.length) lines.push('', 'items bought per run: ' + items.map(([id, k]) => `${id} ${k.toFixed(2)}`).join(', '))
  return lines.join('\n')
}
