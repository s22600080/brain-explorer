import { AGE_MODES, type AgeGroup } from '../game/data'
import { isValidRecord, mergeRecords, normalizeRecord, type PlayRecord } from '../game/rules'

export type Locale = 'ko'
export type Quality = 'low' | 'medium' | 'high'

export type SaveData = {
  version: 2
  locale: Locale
  age: AgeGroup | null
  records: PlayRecord[]
  musicVolume: number
  sfxVolume: number
  muted: boolean
  quality: Quality
  reducedMotion: boolean
  autoSpin: boolean
}

export const SAVE_KEY = 'synatlas.save.v2'
export const LEGACY_AGE_KEY = 'brain.age'
export const LEGACY_LOG_KEY = 'brain.log'

export function defaultSave(): SaveData {
  return {
    version: 2,
    locale: 'ko',
    age: null,
    records: [],
    musicVolume: 0.35,
    sfxVolume: 0.8,
    muted: false,
    quality: 'high',
    reducedMotion: false,
    autoSpin: true,
  }
}

const clamp01 = (v: unknown, fallback: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : fallback

export function parseSave(raw: string | null): SaveData {
  const base = defaultSave()
  if (!raw) return base
  let data: Record<string, unknown>
  try {
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return base
    data = parsed as Record<string, unknown>
  } catch {
    return base
  }
  if (data.version !== 2) return base

  const age =
    typeof data.age === 'string' && data.age in AGE_MODES ? (data.age as AgeGroup) : null
  const rawRecords = Array.isArray(data.records) ? data.records : []
  const validRecords = rawRecords
    .filter(isValidRecord)
    .map(r => normalizeRecord(r, age ?? 'adult'))

  return {
    version: 2,
    locale: 'ko',
    age,
    records: mergeRecords(validRecords, []),
    musicVolume: clamp01(data.musicVolume, base.musicVolume),
    sfxVolume: clamp01(data.sfxVolume, base.sfxVolume),
    muted: data.muted === true,
    quality:
      data.quality === 'low' || data.quality === 'medium' || data.quality === 'high'
        ? data.quality
        : base.quality,
    reducedMotion: data.reducedMotion === true,
    autoSpin: data.autoSpin !== false,
  }
}

export class SaveStore {
  data: SaveData

  constructor(
    private readonly storage: Pick<Storage, 'getItem' | 'setItem'> | undefined = globalThis.localStorage,
  ) {
    let raw: string | null = null
    try {
      raw = this.storage?.getItem(SAVE_KEY) ?? null
    } catch {
      raw = null
    }
    this.data = parseSave(raw)

    // Migrate legacy brain-explorer browser storage if present and new store is empty.
    if (!raw && this.storage) {
      try {
        const legacyAgeRaw = this.storage.getItem(LEGACY_AGE_KEY)
        const legacyLogRaw = this.storage.getItem(LEGACY_LOG_KEY)
        let legacyAge: unknown = null
        if (legacyAgeRaw) {
          try {
            legacyAge = JSON.parse(legacyAgeRaw)
          } catch {
            legacyAge = legacyAgeRaw
          }
        }
        const legacyLog = legacyLogRaw ? JSON.parse(legacyLogRaw) : null
        let migrated = false
        if (typeof legacyAge === 'string' && legacyAge in AGE_MODES) {
          this.data.age = legacyAge as AgeGroup
          migrated = true
        }
        if (Array.isArray(legacyLog)) {
          const valid = legacyLog
            .filter(isValidRecord)
            .map(r => normalizeRecord(r, this.data.age ?? 'adult'))
          if (valid.length) {
            this.data.records = mergeRecords(valid, [])
            migrated = true
          }
        }
        if (migrated) this.persist()
      } catch {
        // Ignore unreadable legacy keys.
      }
    }
  }

  private persist(): void {
    try {
      this.storage?.setItem(SAVE_KEY, JSON.stringify(this.data))
    } catch {
      // Private browsing or quota limit: continue in memory.
    }
  }

  update(patch: Partial<SaveData>): void {
    this.data = { ...this.data, ...patch }
    this.persist()
  }

  addRecord(record: PlayRecord): void {
    this.data = {
      ...this.data,
      records: mergeRecords(this.data.records, [record]),
    }
    this.persist()
  }

  clearRecordsForAge(age: AgeGroup): void {
    this.data = {
      ...this.data,
      records: this.data.records.filter(r => r[5] !== age),
    }
    this.persist()
  }
}
