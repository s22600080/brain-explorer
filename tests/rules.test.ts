import { describe, expect, it } from 'vitest'
import {
  MAX_LEVEL,
  computeNextLevel,
  dayKey,
  getLevelForGame,
  getMasteryStats,
  getStreak,
  getTodayGames,
  isAccuracyPassed,
  isRegionAwakened,
  playedGamesOnDay,
  playsForGame,
  type PlayRecord,
} from '../src/game/rules'
import { GAMES, REGION_IDS } from '../src/game/data'

describe('adaptive leveling & pass rules', () => {
  it('advances +2 on 100%, +1 on >=80%, holds on 50~79%, and drops -1 below 50%', () => {
    expect(computeNextLevel(3, 1.0)).toBe(5)
    expect(computeNextLevel(3, 0.8)).toBe(4)
    expect(computeNextLevel(3, 0.79)).toBe(3)
    expect(computeNextLevel(3, 0.5)).toBe(3)
    expect(computeNextLevel(3, 0.49)).toBe(2)
  })

  it('clamps levels strictly between MIN_LEVEL (1) and MAX_LEVEL (10)', () => {
    expect(computeNextLevel(10, 1.0)).toBe(MAX_LEVEL)
    expect(computeNextLevel(9, 1.0)).toBe(MAX_LEVEL)
    expect(computeNextLevel(1, 0.0)).toBe(1)
    expect(computeNextLevel(0, 0.1)).toBe(1)
  })

  it('respects configurable pass thresholds', () => {
    expect(isAccuracyPassed(0.6, 60)).toBe(true)
    expect(isAccuracyPassed(0.59, 60)).toBe(false)
    expect(isAccuracyPassed(0.75, 80)).toBe(false)
    expect(isAccuracyPassed(0.8, 80)).toBe(true)
  })
})

describe('records, today 3 games, streak, and mastery', () => {
  const now = new Date('2026-12-25T12:00:00+09:00').getTime()
  const dayMs = 86_400_000

  it('isolates records and adaptive levels per age group', () => {
    const records: PlayRecord[] = [
      [now - 1000, 'prefrontal', 1, 100, 3, 'adult'],
      [now, 'prefrontal', 1, 40, 1, 'kid'],
    ]
    expect(getLevelForGame(records, 'adult', 'prefrontal')).toBe(3)
    expect(getLevelForGame(records, 'kid', 'prefrontal')).toBe(1)
    expect(getLevelForGame(records, 'senior', 'prefrontal')).toBe(1)
    expect(playsForGame(records, 'adult', 'prefrontal')).toHaveLength(1)
  })

  it('always recommends 3 games from 3 distinct brain regions and prioritizes least-played', () => {
    const list = getTodayGames([], 'adult')
    expect(list).toHaveLength(3)
    const regions = new Set(list.map(g => GAMES[g].region))
    expect(regions.size).toBe(3)

    const records: PlayRecord[] = [
      [now - 5000, 'prefrontal', 1, 80, 2, 'adult'],
      [now - 4000, 'motor', 1, 80, 2, 'adult'],
      [now - 3000, 'parietal', 1, 80, 2, 'adult'],
      [now - 2000, 'speed', 1, 80, 2, 'adult'],
    ]
    const nextList = getTodayGames(records, 'adult')
    expect(nextList).toHaveLength(3)
    expect(new Set(nextList.map(g => GAMES[g].region)).size).toBe(3)
    expect(nextList).not.toContain('prefrontal')
  })

  it('counts consecutive daily streaks when 3+ distinct games are completed per day', () => {
    const today = now
    const yesterday = now - dayMs
    const twoDaysAgo = now - dayMs * 2
    const records: PlayRecord[] = [
      // Yesterday: 3 distinct games
      [yesterday, 'prefrontal', 1, 80, 2, 'adult'],
      [yesterday + 100, 'motor', 1, 80, 2, 'adult'],
      [yesterday + 200, 'occipital', 1, 80, 2, 'adult'],
      // Two days ago: 3 distinct games
      [twoDaysAgo, 'temporal', 1, 80, 2, 'adult'],
      [twoDaysAgo + 100, 'cerebellum', 1, 80, 2, 'adult'],
      [twoDaysAgo + 200, 'hippocampus', 1, 80, 2, 'adult'],
    ]
    // Even if today is not yet finished, streak from yesterday carries over.
    expect(getStreak(records, 'adult', today)).toBe(2)

    // Completing 3 distinct games today extends the streak to 3.
    records.push(
      [today, 'prefrontal', 2, 100, 4, 'adult'],
      [today + 100, 'parietal', 1, 80, 2, 'adult'],
      [today + 200, 'hippocampus', 1, 80, 2, 'adult'],
    )
    expect(playedGamesOnDay(records, 'adult', dayKey(today)).size).toBe(3)
    expect(getStreak(records, 'adult', today)).toBe(3)
  })

  it('tracks region awakening and overall mastery rank', () => {
    const records: PlayRecord[] = REGION_IDS.map((region, idx) => {
      const gameId =
        region === 'prefrontal'
          ? 'prefrontal'
          : region === 'motor'
            ? 'motor'
            : region === 'parietal'
              ? 'parietal'
              : region === 'occipital'
                ? 'occipital'
                : region === 'temporal'
                  ? 'temporal'
                  : region === 'cerebellum'
                    ? 'cerebellum'
                    : 'hippocampus'
      return [now + idx, gameId, 3, 90, 4, 'adult']
    })
    for (const r of REGION_IDS) {
      expect(isRegionAwakened(records, 'adult', r)).toBe(true)
    }
    const stats = getMasteryStats(records, 'adult', now)
    expect(stats.awakenedCount).toBe(7)
    expect(stats.totalPlays).toBe(7)
    expect(stats.averageAccuracy).toBe(90)
    expect(stats.rankTitle).toBe('시냅스 아틀라스 마스터')
  })
})
