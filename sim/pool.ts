// Runs batches of games across child processes (one per CPU, capped by --jobs).
import { fork, type ChildProcess } from 'node:child_process'
import { availableParallelism } from 'node:os'
import { fileURLToPath } from 'node:url'
import type { MetaState } from '../src/types'
import { makeBot } from './bots'
import { simulateRun, type RunLog, type RunOptions } from './game'
import type { SimParams } from './params'

export interface Batch {
  bot: string
  params: SimParams
  meta: MetaState
  seeds: number[]
  /** Optional per-seed meta, overriding `meta`. Used by campaigns. */
  metas?: MetaState[]
  options?: RunOptions
}

export const runBatchInline = (batch: Batch): RunLog[] => {
  const bot = makeBot(batch.bot)
  return batch.seeds.map((seed, i) =>
    simulateRun(bot, batch.params, batch.metas?.[i] ?? batch.meta, seed, batch.options),
  )
}

let jobs = Math.max(1, availableParallelism())
export const setJobs = (n: number): void => {
  jobs = Math.max(1, n)
}

const workerPath = fileURLToPath(new URL('./worker.ts', import.meta.url))
let workers: ChildProcess[] = []

const getWorkers = (): ChildProcess[] => {
  if (workers.length === 0) {
    workers = Array.from({ length: jobs }, () => fork(workerPath, [], { execArgv: process.execArgv }))
  }
  return workers
}

export const shutdownPool = (): void => {
  for (const w of workers) w.kill()
  workers = []
}

const send = (worker: ChildProcess, batch: Batch): Promise<RunLog[]> =>
  new Promise((resolve, reject) => {
    const onMessage = (msg: { logs?: RunLog[]; error?: string }) => {
      worker.off('exit', onExit)
      if (msg.error) reject(new Error(msg.error))
      else resolve(msg.logs ?? [])
    }
    const onExit = (code: number) => reject(new Error(`sim worker exited with code ${code}`))
    worker.once('message', onMessage)
    worker.once('exit', onExit)
    worker.send(batch)
  })

/** Splits seeds across workers. Results come back in seed order. */
export const runBatch = async (batch: Batch): Promise<RunLog[]> => {
  if (jobs === 1 || batch.seeds.length < 4) return runBatchInline(batch)
  const pool = getWorkers()
  const pick = <T>(items: T[], i: number): T[] => items.filter((_, k) => k % pool.length === i)
  const results = await Promise.all(
    pool.map((w, i) =>
      send(w, { ...batch, seeds: pick(batch.seeds, i), metas: batch.metas && pick(batch.metas, i) }),
    ),
  )
  const out: RunLog[] = []
  for (let k = 0; k < batch.seeds.length; k++) out.push(results[k % pool.length][Math.floor(k / pool.length)])
  return out
}
