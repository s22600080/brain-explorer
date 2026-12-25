import { afterEach, describe, expect, it } from 'vitest'
import { CONFIG, DEFAULT_CONFIG } from '../src/game/config'
import { tuning } from '../src/game/tuning'

const defaults = Object.fromEntries(tuning.controls.map(c => [c.id, c.default]))

afterEach(() => {
  tuning.apply(defaults)
  tuning.activate('run')
})

describe('Synapse Atlas tuning catalog', () => {
  it('validates the full patch before committing and preserves DEFAULT_CONFIG', () => {
    const before = tuning.read()
    for (const badPatch of [
      { 'camera.fov': 999 },
      { 'camera.fov': 37.5 }, // off-step (step is 1)
      { 'camera.fov': '40' },
      { 'camera.fov': Number.POSITIVE_INFINITY },
      { 'unknown.id': 1 },
      { 'brain.spinSpeed': 0.2, 'game.passThreshold': 999 },
    ]) {
      expect(() => tuning.apply(badPatch as Record<string, unknown>)).toThrow()
      expect(tuning.read()).toEqual(before)
    }

    tuning.apply({ 'camera.fov': 44, 'brain.spinSpeed': 0.36 })
    expect(CONFIG.camera.fov).toBe(44)
    expect(CONFIG.brain.spinSpeed).toBe(0.36)
    expect(DEFAULT_CONFIG.camera.fov).toBe(36)
    expect(DEFAULT_CONFIG.brain.spinSpeed).toBe(0.18)
  })

  it('defers NEXT_RUN gameplay controls until run activation', () => {
    tuning.apply({ 'game.timeScale': 1.3, 'game.passThreshold': 70 })
    expect(CONFIG.game.timeScale).toBe(DEFAULT_CONFIG.game.timeScale)
    expect(CONFIG.game.passThreshold).toBe(DEFAULT_CONFIG.game.passThreshold)
    expect(tuning.read().requested['game.timeScale']).toBe(1.3)

    tuning.activate('run')
    expect(CONFIG.game.timeScale).toBe(1.3)
    expect(CONFIG.game.passThreshold).toBe(70)
  })

  it('ignores cosmetic controls for unranked status and latches gameplay tweaks until clean run', () => {
    tuning.activate('run')
    tuning.apply({ 'camera.fov': 46, 'brain.xrayOpacity': 0.3, 'brain.pulseIntensity': 1.5 })
    expect(tuning.unranked).toBe(false)

    // Pending NEXT_RUN gameplay change does not taint the current run until activated.
    tuning.apply({ 'game.timeScale': 1.5 })
    expect(tuning.unranked).toBe(false)

    // Activating the run latches unranked = true.
    tuning.activate('run')
    expect(tuning.unranked).toBe(true)

    // Resetting values mid-run keeps unranked latched until the next clean run starts.
    tuning.apply(defaults)
    expect(tuning.unranked).toBe(true)

    tuning.activate('run')
    expect(tuning.unranked).toBe(false)
  })

  it('provides Korean labels and groups for every control', () => {
    expect(tuning.controls.length).toBeGreaterThanOrEqual(6)
    for (const c of tuning.controls) {
      expect(/[가-힣]/.test(c.label)).toBe(true)
      expect(/[가-힣]/.test(c.category)).toBe(true)
    }
  })
})
