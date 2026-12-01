import { META_KEY } from './config'
import type { MetaState } from './types'

const EMPTY_META: MetaState = { bank: 0, best: 0, wins: 0, levels: {} }

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

const toCount = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0

export const loadMeta = (): MetaState => {
  try {
    const raw = localStorage.getItem(META_KEY)
    if (!raw) return EMPTY_META
    const parsed: unknown = JSON.parse(raw)
    if (!isRecord(parsed)) return EMPTY_META
    const levels: Record<string, number> = {}
    if (isRecord(parsed.levels)) {
      for (const [id, level] of Object.entries(parsed.levels)) levels[id] = toCount(level)
    }
    return { bank: toCount(parsed.bank), best: toCount(parsed.best), wins: toCount(parsed.wins), levels }
  } catch {
    return EMPTY_META
  }
}

export const saveMeta = (meta: MetaState): void => {
  try {
    localStorage.setItem(META_KEY, JSON.stringify(meta))
  } catch {
    // Storage can be blocked. The game works without it.
  }
}
