/**
 * Central gameplay and 3D presentation tuning for Synapse Atlas (시냅스 아틀라스).
 * Source defaults remain immutable for Tweak Reset and Save with Manus.
 */
export const DEFAULT_CONFIG = {
  camera: {
    fov: 36,
    distance: 5.25,
    damping: 0.14,
  },
  brain: {
    /** Radians per second for gentle idle orbit. */
    spinSpeed: 0.18,
    /** Multiplier for glowing synapse pulse brightness and density. */
    pulseIntensity: 1.0,
    /** Cortex opacity when X-ray (속 보기) mode is enabled. */
    xrayOpacity: 0.16,
  },
  game: {
    /** Global time-allowance multiplier applied on top of age-mode pacing. */
    timeScale: 1.0,
    /** Accuracy percentage (0–100) required to awaken a brain region. */
    passThreshold: 60,
  },
} as const

type MutableConfig<T> = {
  -readonly [K in keyof T]: T[K] extends number
    ? number
    : T[K] extends object
      ? MutableConfig<T[K]>
      : T[K]
}

export const CONFIG: MutableConfig<typeof DEFAULT_CONFIG> = structuredClone(DEFAULT_CONFIG)
