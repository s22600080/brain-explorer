import { CONFIG, DEFAULT_CONFIG } from './config'

type Mode = 'LIVE' | 'NEXT_RUN'
type Boundary = 'run'

type Control = {
  id: string
  type: 'number'
  category: string
  label: string
  description: string
  unit: string
  default: number
  min: number
  max: number
  step: number
  applyMode: Mode
  integrity: 'COSMETIC' | 'GAMEPLAY'
}

type Binding = {
  control: Control
  boundary?: Boundary
  read(): number
  write(value: number): void
}

const bindings: Binding[] = []

function addNumber<S extends keyof typeof CONFIG>(
  section: S,
  key: keyof (typeof CONFIG)[S] & string,
  category: string,
  label: string,
  min: number,
  max: number,
  step: number,
  unit: string,
  boundary?: Boundary,
): void {
  const values = CONFIG[section] as Record<string, number>
  const defaults = DEFAULT_CONFIG[section] as Record<string, number>
  const integrity: 'COSMETIC' | 'GAMEPLAY' = section === 'game' ? 'GAMEPLAY' : 'COSMETIC'
  bindings.push({
    control: Object.freeze({
      id: `${section}.${key}`,
      type: 'number',
      category,
      label,
      description:
        boundary === 'run'
          ? '다음 미니게임 판을 시작할 때 적용됩니다.'
          : '현재 3D 프리뷰에 즉시 반영됩니다.',
      unit,
      default: defaults[key],
      min,
      max,
      step,
      applyMode: boundary === 'run' ? 'NEXT_RUN' : 'LIVE',
      integrity,
    }),
    boundary,
    read: () => values[key],
    write: value => {
      values[key] = value
    },
  })
}

addNumber('camera', 'fov', '카메라', '시야각', 25, 65, 1, '°')
addNumber('camera', 'distance', '카메라', '카메라 거리', 3.0, 8.5, 0.05, 'm')
addNumber('camera', 'damping', '카메라', '시점 부드러움', 0.04, 0.35, 0.01, '')
addNumber('brain', 'spinSpeed', '3D 뇌 모델', '자동 회전 속도', 0, 0.6, 0.02, 'rad/s')
addNumber('brain', 'pulseIntensity', '3D 뇌 모델', '시냅스 펄스 밝기', 0, 2.0, 0.1, '×')
addNumber('brain', 'xrayOpacity', '3D 뇌 모델', '속 보기 겉면 투명도', 0.06, 0.45, 0.01, '')
addNumber('game', 'timeScale', '미니게임 난이도', '시간 여유 배율', 0.5, 2.5, 0.1, '×', 'run')
addNumber('game', 'passThreshold', '미니게임 난이도', '완료 기준 정확도', 40, 90, 5, '%', 'run')

const byId = new Map(bindings.map(binding => [binding.control.id, binding]))
let requested = Object.fromEntries(bindings.map(({ control }) => [control.id, control.default]))

let unranked = false
const gameplayModified = () =>
  bindings.some(
    binding => binding.control.integrity === 'GAMEPLAY' && binding.read() !== binding.control.default,
  )

export const tuning = {
  get unranked(): boolean {
    return unranked
  },
  controls: Object.freeze(bindings.map(binding => binding.control)),
  read() {
    return {
      requested: { ...requested },
      active: Object.fromEntries(bindings.map(binding => [binding.control.id, binding.read()])),
    }
  },
  apply(patch: unknown): void {
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
      throw new Error('Invalid patch')
    }
    const entries = Object.entries(patch)
    if (entries.length > bindings.length) throw new Error('Invalid patch')
    for (const [id, value] of entries) {
      const control = byId.get(id)?.control
      if (
        !control ||
        typeof value !== 'number' ||
        !Number.isFinite(value) ||
        value < control.min ||
        value > control.max
      ) {
        throw new Error('Invalid value')
      }
      const steps = (value - control.min) / control.step
      if (value !== control.default && Math.abs(steps - Math.round(steps)) > 1e-6) {
        throw new Error('Invalid increment')
      }
    }
    const candidate = { ...requested, ...patch } as Record<string, number>
    requested = candidate
    for (const [id, value] of entries) {
      const binding = byId.get(id)!
      if (binding.control.applyMode === 'LIVE') binding.write(value)
    }
    unranked ||= gameplayModified()
  },
  activate(boundary: Boundary): void {
    for (const binding of bindings) {
      if (binding.boundary === boundary) binding.write(requested[binding.control.id])
    }
    // Reset only at the start of a clean new run.
    unranked = boundary === 'run' ? gameplayModified() : unranked || gameplayModified()
  },
}
