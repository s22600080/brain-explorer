import { describe, expect, it } from 'vitest'
import {
  AGE_LIST,
  AGE_MODES,
  GAME_IDS,
  GAMES,
  POLYOMINOES,
  REGION_IDS,
  REGIONS,
  WORD_BANK,
  getDisclaimer,
} from '../src/game/data'

describe('brain atlas data integrity', () => {
  it('defines all 7 brain regions with 4 age-specific tips and non-empty Korean copy', () => {
    expect(REGION_IDS).toHaveLength(7)
    for (const id of REGION_IDS) {
      const r = REGIONS[id]
      expect(r.name.length).toBeGreaterThan(0)
      expect(r.kidAlias.length).toBeGreaterThan(0)
      expect(r.desc.length).toBeGreaterThan(10)
      for (const age of AGE_LIST) {
        expect(r.tips[age.id].length).toBeGreaterThanOrEqual(2)
      }
    }
  })

  it('maps all 8 games to valid regions and covers every single region', () => {
    expect(GAME_IDS).toHaveLength(8)
    const covered = new Set(GAME_IDS.map(id => GAMES[id].region))
    expect(covered.size).toBe(7)
    for (const id of REGION_IDS) {
      expect(covered.has(id)).toBe(true)
    }
  })

  it('provides 8 chiral polyominoes and 64 unique Korean words', () => {
    expect(POLYOMINOES).toHaveLength(8)
    for (const shape of POLYOMINOES) {
      expect(shape.length).toBeGreaterThanOrEqual(4)
    }
    expect(WORD_BANK).toHaveLength(64)
    expect(new Set(WORD_BANK).size).toBe(64)
  })

  it('provides honest non-medical disclaimers for every age mode', () => {
    for (const age of Object.keys(AGE_MODES) as Array<keyof typeof AGE_MODES>) {
      const note = getDisclaimer(age)
      expect(note.length).toBeGreaterThan(15)
    }
  })
})
