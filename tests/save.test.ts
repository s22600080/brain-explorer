import { describe, expect, it } from 'vitest'
import {
  defaultSave,
  LEGACY_AGE_KEY,
  LEGACY_LOG_KEY,
  parseSave,
  SAVE_KEY,
  SaveStore,
} from '../src/engine/save'

describe('save store & migration', () => {
  it('falls back to defaults on missing, corrupt, or foreign JSON', () => {
    expect(parseSave(null)).toEqual(defaultSave())
    expect(parseSave('{broken')).toEqual(defaultSave())
    expect(parseSave('[]')).toEqual(defaultSave())
    expect(parseSave(JSON.stringify({ version: 999, musicVolume: 0.1 }))).toEqual(defaultSave())
  })

  it('clamps volumes, validates quality/age, and filters malformed play records', () => {
    const parsed = parseSave(
      JSON.stringify({
        version: 2,
        age: 'senior',
        musicVolume: 5,
        sfxVolume: -1,
        quality: 'ultra',
        records: [
          [1700000000000, 'prefrontal', 3, 85, 4, 'senior'],
          [1700000001000, 'invalid_game', 1, 80, 2, 'senior'],
          ['bad', 'motor', 1, 80, 2, 'adult'],
        ],
      }),
    )
    expect(parsed.age).toBe('senior')
    expect(parsed.musicVolume).toBe(1)
    expect(parsed.sfxVolume).toBe(0)
    expect(parsed.quality).toBe('high')
    expect(parsed.records).toHaveLength(1)
    expect(parsed.records[0][1]).toBe('prefrontal')
  })

  it('migrates legacy brain-explorer localStorage keys automatically', () => {
    const mem = new Map<string, string>([
      [LEGACY_AGE_KEY, 'kid'],
      [
        LEGACY_LOG_KEY,
        JSON.stringify([[1700000000000, 'hippocampus', 2, 100, 4, 'kid']]),
      ],
    ])
    const storage = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => void mem.set(k, v),
    }
    const store = new SaveStore(storage)
    expect(store.data.age).toBe('kid')
    expect(store.data.records).toHaveLength(1)
    expect(store.data.records[0][1]).toBe('hippocampus')
    expect(mem.has(SAVE_KEY)).toBe(true)
  })

  it('adds records, clears per-age records, and survives broken storage', () => {
    const mem = new Map<string, string>()
    const storage = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => void mem.set(k, v),
    }
    const store = new SaveStore(storage)
    store.addRecord([1000, 'motor', 1, 80, 2, 'adult'])
    store.addRecord([2000, 'motor', 1, 100, 3, 'kid'])
    store.clearRecordsForAge('adult')
    expect(store.data.records).toHaveLength(1)
    expect(store.data.records[0][5]).toBe('kid')

    const broken = {
      getItem: () => {
        throw new Error('denied')
      },
      setItem: () => {
        throw new Error('quota')
      },
    }
    const resilient = new SaveStore(broken)
    expect(() => resilient.update({ muted: true })).not.toThrow()
    expect(resilient.data.muted).toBe(true)
  })
})
