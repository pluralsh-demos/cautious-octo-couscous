// AI playtester for Plinko Wars. See sim/README.md.
import { writeFileSync } from 'node:fs'
import { buyMeta, META_UPGRADES } from '../src/meta'
import type { MetaState } from '../src/types'
import { UPGRADES } from '../src/upgrades'
import { BOT_NAMES } from './bots'
import { DEFAULT_DROP_GAP_FRAMES, type RunLog } from './game'
import { defaultParams, setParam, type SimParams } from './params'
import { runBatch, setJobs, shutdownPool } from './pool'
import { formatSummary, summarize, type Summary } from './report'

const USAGE = `usage: npm run sim -- <command> [options]

commands
  batch      Play N runs with one bot and print a report.
  compare    Play N runs with every bot (aim x shop policy) and print a win table.
  items      Force-buy each shop item in turn. Shows how strong each item is.
  sweep      Try several values of one param. --param foes.3.maxHp --values 50,60,70
  tune       Bisect one param to hit a target win rate. --param foes.3.maxHp --target 50 --lo 40 --hi 120
  campaign   Play whole campaigns with meta upgrades. Reports runs until the first win.

options
  --bot <aim+shop>    aim: random|center|scout   shop: none|random|greedy|force:<item>   (default scout+greedy)
  --runs <n>          runs per measurement (default 200)
  --seed <n>          first seed (default 1). Same seeds = same boards, so comparisons are paired.
  --set k=v           override a param, repeatable. e.g. --set foes.3.maxHp=60 --set enrageStep=0.3
  --meta k=lvl        start with meta levels, repeatable. e.g. --meta ball=1 --meta relic=2
  --gap <frames>      min frames between clicks; the bot also waits while 5 hero balls are in play (default 20)
  --jobs <n>          worker processes (default: CPU count)
  --json <file>       also write raw results as JSON

params (for --set / --param)
  foes.<i>.maxHp, foes.<i>.damage, foes.<i>.aim   i = 0 Slime, 1 Cave Bat, 2 Goblin, 3 Pegmaster
  initialStats.<maxHp|ballsPerEnrage|ballRestitution|bumperBonus|slotBonus|bossDamage|armor|ballDensity>
  enrageStep, enemyDropScale, clearHeal, shopPriceGrowth, shopOfferCount, winBankMultiplier
  prices.<${UPGRADES.map((u) => u.id).join('|')}>
`

interface Args {
  cmd: string
  opts: Record<string, string>
  sets: [string, number][]
  metas: [string, number][]
}

const parseArgs = (argv: string[]): Args => {
  const [cmd = 'help', ...rest] = argv
  const opts: Record<string, string> = {}
  const sets: [string, number][] = []
  const metas: [string, number][] = []
  for (let i = 0; i < rest.length; i++) {
    const key = rest[i].replace(/^--/, '')
    const value = rest[i + 1]
    if (value === undefined) throw new Error(`Missing value for --${key}`)
    i++
    if (key === 'set' || key === 'meta') {
      const [k, v] = value.split('=')
      if (v === undefined || Number.isNaN(Number(v))) throw new Error(`--${key} expects k=<number>, got ${value}`)
      ;(key === 'set' ? sets : metas).push([k, Number(v)])
    } else opts[key] = value
  }
  return { cmd, opts, sets, metas }
}

const num = (opts: Record<string, string>, key: string, fallback: number): number =>
  opts[key] === undefined ? fallback : Number(opts[key])

const main = async (): Promise<void> => {
  const { cmd, opts, sets, metas } = parseArgs(process.argv.slice(2))
  if (cmd === 'help' || cmd === '--help') return void console.log(USAGE)
  if (opts.jobs) setJobs(Number(opts.jobs))

  const bot = opts.bot ?? 'scout+greedy'
  const runs = num(opts, 'runs', 200)
  const firstSeed = num(opts, 'seed', 1)
  const seeds = Array.from({ length: runs }, (_, i) => firstSeed + i * 1000)
  const options = { dropGapFrames: num(opts, 'gap', DEFAULT_DROP_GAP_FRAMES) }
  const baseParams = (): SimParams => {
    const p = defaultParams()
    for (const [k, v] of sets) setParam(p, k, v)
    return p
  }
  const meta: MetaState = { bank: 0, best: 0, wins: 0, levels: Object.fromEntries(metas) }
  const json: Record<string, unknown> = { cmd, bot, runs, sets, metas }
  const measure = async (params: SimParams, botName = bot): Promise<{ logs: RunLog[]; s: Summary }> => {
    const logs = await runBatch({ bot: botName, params, meta, seeds, options })
    return { logs, s: summarize(logs, params) }
  }
  const started = performance.now()

  switch (cmd) {
    case 'batch': {
      const params = baseParams()
      const { logs, s } = await measure(params)
      console.log(formatSummary(bot, s))
      Object.assign(json, { params, summary: s, logs })
      break
    }
    case 'compare': {
      const params = baseParams()
      const rows: Record<string, Summary> = {}
      console.log(`${'bot'.padEnd(18)}${'win%'.padStart(8)}${'±'.padStart(6)}  clear% per foe`)
      for (const name of BOT_NAMES) {
        const { s } = await measure(params, name)
        rows[name] = s
        console.log(
          `${name.padEnd(18)}${s.winPct.toFixed(1).padStart(8)}${s.winCi95.toFixed(1).padStart(6)}  ` +
            s.foes.map((f) => `${f.foe.split(' ').pop()} ${f.clearPct.toFixed(0)}`).join('  '),
        )
      }
      Object.assign(json, { params, rows })
      break
    }
    case 'items': {
      const params = baseParams()
      const aim = bot.split('+')[0]
      const base = (await measure(params, `${aim}+none`)).s
      console.log(`baseline ${aim}+none: win ${base.winPct.toFixed(1)}%\n`)
      console.log(`${'item'.padEnd(10)}${'bought/run'.padStart(11)}${'win%'.padStart(8)}${'delta'.padStart(8)}`)
      const rows: Record<string, Summary> = { none: base }
      for (const u of UPGRADES) {
        const { s } = await measure(params, `${aim}+force:${u.id}`)
        rows[u.id] = s
        const k = s.itemsPerRun[u.id] ?? 0
        console.log(
          `${u.id.padEnd(10)}${k.toFixed(2).padStart(11)}${s.winPct.toFixed(1).padStart(8)}${(s.winPct - base.winPct).toFixed(1).padStart(8)}`,
        )
      }
      Object.assign(json, { params, rows })
      break
    }
    case 'sweep': {
      const param = opts.param
      const values = (opts.values ?? '').split(',').filter(Boolean).map(Number)
      if (!param || values.length === 0) throw new Error('sweep needs --param and --values')
      const rows: { value: number; summary: Summary }[] = []
      console.log(`${param.padEnd(20)}${'win%'.padStart(8)}${'±'.padStart(6)}  clear% per foe`)
      for (const value of values) {
        const params = baseParams()
        setParam(params, param, value)
        const { s } = await measure(params)
        rows.push({ value, summary: s })
        console.log(
          `${String(value).padEnd(20)}${s.winPct.toFixed(1).padStart(8)}${s.winCi95.toFixed(1).padStart(6)}  ` +
            s.foes.map((f) => `${f.foe.split(' ').pop()} ${f.clearPct.toFixed(0)}`).join('  '),
        )
      }
      Object.assign(json, { param, rows })
      break
    }
    case 'tune': {
      const param = opts.param
      if (!param) throw new Error('tune needs --param')
      const target = num(opts, 'target', 50)
      let lo = num(opts, 'lo', 1)
      let hi = num(opts, 'hi', 200)
      const integer = opts.integer !== 'false'
      // Probe to learn which direction raises the win rate.
      const winAt = async (v: number): Promise<number> => {
        const params = baseParams()
        setParam(params, param, v)
        const { s } = await measure(params)
        console.log(`  ${param}=${v}  win ${s.winPct.toFixed(1)}% ±${s.winCi95.toFixed(1)}`)
        return s.winPct
      }
      const wLo = await winAt(lo)
      const wHi = await winAt(hi)
      if ((wLo - target) * (wHi - target) > 0) {
        console.log(`Target ${target}% is not between ${wLo.toFixed(1)}% and ${wHi.toFixed(1)}%. Widen --lo/--hi.`)
        break
      }
      const rising = wHi > wLo
      for (let i = 0; i < 12 && hi - lo > (integer ? 1 : 1e-3 * Math.abs(hi)); i++) {
        const mid = integer ? Math.round((lo + hi) / 2) : (lo + hi) / 2
        const w = await winAt(mid)
        if (w < target === rising) lo = mid
        else hi = mid
      }
      console.log(`\n${param} ≈ ${lo}..${hi} gives about ${target}% wins for ${bot}`)
      Object.assign(json, { param, target, lo, hi })
      break
    }
    case 'campaign': {
      const campaigns = num(opts, 'campaigns', 40)
      const maxRuns = num(opts, 'max-runs', 30)
      const params = baseParams()
      const metasNow: MetaState[] = Array.from({ length: campaigns }, () => ({ ...meta }))
      const firstWin: (number | null)[] = Array(campaigns).fill(null)
      const winRateByRun: number[] = []
      for (let run = 0; run < maxRuns; run++) {
        const logs = await runBatch({
          bot,
          params,
          meta,
          metas: metasNow,
          seeds: metasNow.map((_, c) => firstSeed + c * 100_003 + run * 7),
          options,
        })
        winRateByRun.push((100 * logs.filter((l) => l.won).length) / campaigns)
        logs.forEach((log, c) => {
          if (log.won && firstWin[c] === null) firstWin[c] = run + 1
          const banked = { ...metasNow[c], bank: metasNow[c].bank + log.bankGain, wins: metasNow[c].wins + (log.won ? 1 : 0) }
          metasNow[c] = spendBank(banked)
        })
      }
      const done = firstWin.filter((x): x is number => x !== null).sort((a, b) => a - b)
      const q = (p: number): string => (done.length ? String(done[Math.min(done.length - 1, Math.floor(p * done.length))]) : '-')
      console.log(`== campaign ${bot}: ${campaigns} campaigns x ${maxRuns} runs, meta bought greedily after each run`)
      console.log(`first win: ${done.length}/${campaigns} campaigns. runs needed: median ${q(0.5)}, p25 ${q(0.25)}, p90 ${q(0.9)}`)
      console.log('win% by run #: ' + winRateByRun.map((w, i) => `${i + 1}:${w.toFixed(0)}`).join(' '))
      const avgLevels = Object.fromEntries(
        META_UPGRADES.map((u) => [u.id, metasNow.reduce((a, m) => a + (m.levels[u.id] ?? 0), 0) / campaigns]),
      )
      console.log('avg meta levels at end: ' + Object.entries(avgLevels).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(', '))
      Object.assign(json, { params, firstWin, winRateByRun, avgLevels })
      break
    }
    default:
      console.log(USAGE)
      process.exitCode = 1
  }

  console.error(`(${((performance.now() - started) / 1000).toFixed(1)}s)`)
  if (opts.json) writeFileSync(opts.json, JSON.stringify(json, null, 1))
}

/** Meta policy for campaigns: keep buying the cheapest affordable upgrade. */
const spendBank = (meta: MetaState): MetaState => {
  let current = meta
  while (true) {
    const options = META_UPGRADES.map((u) => ({ id: u.id, level: current.levels[u.id] ?? 0, u }))
      .filter((o) => o.level < o.u.maxLevel && o.u.cost(o.level) <= current.bank)
      .sort((a, b) => a.u.cost(a.level) - b.u.cost(b.level))
    if (options.length === 0) return current
    current = buyMeta(current, options[0].id) ?? current
  }
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err)
    process.exitCode = 1
  })
  .finally(shutdownPool)
