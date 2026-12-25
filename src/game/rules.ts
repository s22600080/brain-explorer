import { CONFIG } from './config'
import {
  AGE_MODES,
  GAME_IDS,
  GAMES,
  REGION_IDS,
  getMasteryTitle,
  type AgeGroup,
  type GameId,
  type RegionId,
} from './data'

export const MAX_LEVEL = 10
export const MAX_RECORDS = 1500

/**
 * Compact play record tuple (compatible with brain-explorer log schema):
 * [timestampMs, gameId, playedLevel, accuracyPct(0..100), nextLevel, ageGroup]
 */
export type PlayRecord = [number, GameId, number, number, number, AgeGroup]

export interface MasteryStats {
  awakenedRegions: RegionId[]
  awakenedCount: number
  totalPlays: number
  averageAccuracy: number
  streakDays: number
  rankTitle: string
  regionScores: Record<RegionId, number>
}

export function isValidRecord(row: unknown): row is PlayRecord {
  if (!Array.isArray(row) || row.length < 5) return false
  const [ts, gameId, lvl, acc, nextLvl, age] = row
  if (typeof ts !== 'number' || !Number.isFinite(ts)) return false
  if (typeof gameId !== 'string' || !(gameId in GAMES)) return false
  if (
    typeof lvl !== 'number' ||
    typeof acc !== 'number' ||
    typeof nextLvl !== 'number' ||
    !Number.isFinite(lvl) ||
    !Number.isFinite(acc) ||
    !Number.isFinite(nextLvl)
  ) {
    return false
  }
  if (age !== undefined && (typeof age !== 'string' || !(age in AGE_MODES))) return false
  return true
}

export function clampLevel(n: number): number {
  return Math.min(MAX_LEVEL, Math.max(1, Math.round(n)))
}

export function normalizeRecord(row: PlayRecord, fallbackAge: AgeGroup = 'adult'): PlayRecord {
  const age = row[5] && row[5] in AGE_MODES ? row[5] : fallbackAge
  return [
    Math.floor(row[0]),
    row[1],
    clampLevel(row[2]),
    Math.min(100, Math.max(0, Math.round(row[3]))),
    clampLevel(row[4]),
    age,
  ]
}

/** Adaptive 1–10 difficulty step: 100% → +2, ≥80% → +1, <50% → -1, else 0. */
export function computeNextLevel(currentLevel: number, accuracy01: number): number {
  const acc = Math.min(1, Math.max(0, accuracy01))
  const delta = acc >= 0.999 ? 2 : acc >= 0.8 ? 1 : acc < 0.5 ? -1 : 0
  return clampLevel(currentLevel + delta)
}

export function isAccuracyPassed(
  accuracy01: number,
  thresholdPct = CONFIG.game.passThreshold,
): boolean {
  return Math.round(Math.min(1, Math.max(0, accuracy01)) * 100) >= thresholdPct
}

export function mergeRecords(a: readonly PlayRecord[], b: readonly PlayRecord[]): PlayRecord[] {
  const map = new Map<string, PlayRecord>()
  for (const row of [...a, ...b]) {
    if (!isValidRecord(row)) continue
    const key = `${row[0]}_${row[1]}`
    const prev = map.get(key)
    if (!prev || !prev[5]) map.set(key, normalizeRecord(row))
  }
  return [...map.values()].sort((x, y) => x[0] - y[0]).slice(-MAX_RECORDS)
}

export function recordsForAge(records: readonly PlayRecord[], age: AgeGroup | null): PlayRecord[] {
  const target = age ?? 'adult'
  return records.filter(r => !r[5] || r[5] === target)
}

export function playsForGame(
  records: readonly PlayRecord[],
  age: AgeGroup | null,
  gameId: GameId,
): PlayRecord[] {
  return recordsForAge(records, age).filter(r => r[1] === gameId && r[0] > 1_000_000)
}

export function getLevelForGame(
  records: readonly PlayRecord[],
  age: AgeGroup | null,
  gameId: GameId,
): number {
  const list = recordsForAge(records, age).filter(r => r[1] === gameId)
  const latest = list[list.length - 1]
  if (latest) return clampLevel(latest[4])
  return AGE_MODES[age ?? 'adult'].start
}

export function isRegionAwakened(
  records: readonly PlayRecord[],
  age: AgeGroup | null,
  regionId: RegionId,
  thresholdPct = CONFIG.game.passThreshold,
): boolean {
  return recordsForAge(records, age).some(
    r => GAMES[r[1]].region === regionId && r[3] >= thresholdPct,
  )
}

export function dayKey(timestampMs: number): string {
  const d = new Date(timestampMs)
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
}

export function playedGamesOnDay(
  records: readonly PlayRecord[],
  age: AgeGroup | null,
  key: string,
): Set<GameId> {
  return new Set(
    recordsForAge(records, age)
      .filter(r => r[0] > 1_000_000 && dayKey(r[0]) === key)
      .map(r => r[1]),
  )
}

/**
 * Pick 3 recommended games from distinct brain regions, prioritizing those played
 * least recently prior to today.
 */
export function getTodayGames(
  records: readonly PlayRecord[],
  age: AgeGroup | null,
  nowMs = Date.now(),
): GameId[] {
  const today = dayKey(nowMs)
  const seed = Math.floor((nowMs - new Date(nowMs).getTimezoneOffset() * 60_000) / 86_400_000)
  const scoped = recordsForAge(records, age)

  const lastPlayedDayStart = (g: GameId): number => {
    const prev = scoped.filter(r => r[1] === g && r[0] > 1_000_000 && dayKey(r[0]) !== today)
    const last = prev[prev.length - 1]
    if (!last) return 0
    const d = new Date(last[0])
    d.setHours(0, 0, 0, 0)
    return d.getTime()
  }

  const ordered = GAME_IDS.map((g, idx) => ({
    g,
    last: lastPlayedDayStart(g),
    tie: (((idx * 3 + seed * 5) % GAME_IDS.length) + GAME_IDS.length) % GAME_IDS.length,
  })).sort((a, b) => a.last - b.last || a.tie - b.tie)

  const out: GameId[] = []
  const usedRegions = new Set<RegionId>()
  for (const item of ordered) {
    const region = GAMES[item.g].region
    if (usedRegions.has(region)) continue
    usedRegions.add(region)
    out.push(item.g)
    if (out.length === 3) break
  }
  return out
}

export function getStreak(
  records: readonly PlayRecord[],
  age: AgeGroup | null,
  nowMs = Date.now(),
): number {
  const d = new Date(nowMs)
  const hasFullDay = () => playedGamesOnDay(records, age, dayKey(d.getTime())).size >= 3
  if (!hasFullDay()) d.setDate(d.getDate() - 1)
  let streak = 0
  while (hasFullDay() && streak < 3650) {
    streak += 1
    d.setDate(d.getDate() - 1)
  }
  return streak
}

export function getMasteryStats(
  records: readonly PlayRecord[],
  age: AgeGroup | null,
  nowMs = Date.now(),
): MasteryStats {
  const scoped = recordsForAge(records, age).filter(r => r[0] > 1_000_000)
  const awakenedRegions = REGION_IDS.filter(r => isRegionAwakened(records, age, r))
  const totalPlays = scoped.length
  const averageAccuracy = totalPlays
    ? Math.round(scoped.reduce((sum, r) => sum + r[3], 0) / totalPlays)
    : 0

  const regionScores = {} as Record<RegionId, number>
  for (const r of REGION_IDS) {
    const regionGames = GAME_IDS.filter(g => GAMES[g].region === r)
    const recent = scoped.filter(rec => regionGames.includes(rec[1])).slice(-6)
    if (!recent.length) {
      regionScores[r] = 0
    } else {
      const avgAcc = recent.reduce((s, x) => s + x[3], 0) / recent.length
      const maxLvl = Math.max(...recent.map(x => x[2]))
      regionScores[r] = Math.min(100, Math.round(avgAcc * 0.65 + (maxLvl / MAX_LEVEL) * 35))
    }
  }

  return {
    awakenedRegions,
    awakenedCount: awakenedRegions.length,
    totalPlays,
    averageAccuracy,
    streakDays: getStreak(records, age, nowMs),
    rankTitle: getMasteryTitle(awakenedRegions.length, totalPlays),
    regionScores,
  }
}

export function effectiveSlow(age: AgeGroup | null): number {
  return AGE_MODES[age ?? 'adult'].slow * CONFIG.game.timeScale
}
