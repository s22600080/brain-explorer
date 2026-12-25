import * as THREE from 'three'
import type { Renderer } from '../engine/renderer'
import { CONFIG } from './config'
import { REGIONS, type AgeGroup, type RegionId } from './data'

export type PresetView = 'side' | 'top' | 'front' | 'back'

const PRESET_VIEWS: Record<PresetView, readonly [number, number]> = {
  side: [-Math.PI / 2, 0.04],
  top: [-Math.PI / 2, 1.38],
  front: [0, 0.04],
  back: [Math.PI, 0.08],
}

/** Portrait FOV compensation so narrow viewports keep the full 3D brain visible. */
export function effectiveFov(baseFov: number, aspect: number): number {
  const safeAspect = Math.max(0.35, Number.isFinite(aspect) ? aspect : 1)
  if (safeAspect >= 1) return baseFov
  const rad = THREE.MathUtils.degToRad(baseFov)
  const v = 2 * Math.atan(Math.tan(rad * 0.5) / Math.max(0.56, safeAspect * 0.92))
  return Math.min(76, THREE.MathUtils.radToDeg(v))
}

interface BrainMeshMeta {
  regionOf: (RegionId | null)[]
  shade: number[]
  isHippo: boolean
}

interface NeuralPath {
  curve: THREE.CatmullRomCurve3
  from: RegionId
  to: RegionId
  line: THREE.Line
  material: THREE.LineBasicMaterial
}

interface PulseSpark {
  pathIdx: number
  t: number
  speed: number
  size: number
  color: THREE.Color
}

interface BurstParticle {
  pos: THREE.Vector3
  vel: THREE.Vector3
  life: number
  maxLife: number
  color: THREE.Color
}

export interface BrainSceneCallbacks {
  onSelectRegion: (region: RegionId) => void
  onHoverRegion: (region: RegionId | null, clientX: number, clientY: number) => void
}

export class BrainScene {
  readonly scene = new THREE.Scene()
  readonly camera = new THREE.PerspectiveCamera(36, 1, 0.1, 60)
  private readonly brain = new THREE.Group()
  private readonly meshes: THREE.Mesh[] = []
  private readonly hippoMeshes: THREE.Mesh[] = []
  private readonly neuralPaths: NeuralPath[] = []
  private readonly sparks: PulseSpark[] = []
  private readonly sparkMesh: THREE.InstancedMesh
  private readonly burstMesh: THREE.InstancedMesh
  private readonly burstParticles: BurstParticle[] = []
  private readonly ambientDust: THREE.Points
  private readonly rimLight: THREE.DirectionalLight
  private readonly keyLight: THREE.DirectionalLight
  private readonly hemiLight: THREE.HemisphereLight
  private readonly shockRing: THREE.Mesh
  private shockLife = 0

  // Interactive camera/orbit state
  yaw = -1.12
  pitch = 0.2
  targetYaw = -1.12
  targetPitch = 0.2
  zoomOffset = 0
  autoSpin = true
  reducedMotion = false
  seeThrough = false
  selected: RegionId | null = null
  hovered: RegionId | null = null
  ageMode: AgeGroup | null = 'adult'
  awakened = new Set<RegionId>()
  paused = false

  private time = 0
  private lastPulseIntensity = -1
  private lastXrayOpacity = -1
  private readonly pointers = new Map<number, [number, number]>()
  private dragMoved = 0
  private pinchDist = 0
  private readonly raycaster = new THREE.Raycaster()
  private readonly dummy = new THREE.Object3D()
  private readonly tmpColor = new THREE.Color()
  private readonly greyColor = new THREE.Color('#8e93a6')
  private readonly bgCurrent = new THREE.Color('#0c2838')
  private readonly bgTarget = new THREE.Color('#0c2838')

  constructor(
    private readonly renderer: Renderer,
    private readonly canvas: HTMLCanvasElement,
    private readonly callbacks: BrainSceneCallbacks,
  ) {
    this.scene.background = this.bgCurrent

    // Balanced studio lighting with restrained intensities to prevent glare.
    this.hemiLight = new THREE.HemisphereLight(0xf6fbff, 0x26324d, 0.92)
    this.scene.add(this.hemiLight)

    this.keyLight = new THREE.DirectionalLight(0xffffff, 0.72)
    this.keyLight.position.set(2.8, 4.2, 4.6)
    this.camera.add(this.keyLight)

    this.rimLight = new THREE.DirectionalLight(0x7ef9ff, 0.45)
    this.rimLight.position.set(-3.4, 1.8, -2.5)
    this.camera.add(this.rimLight)
    this.scene.add(this.camera)
    this.scene.add(this.brain)

    // Build sculpted procedural 3D brain anatomy.
    this.buildCerebrum()
    this.buildCerebellum()
    this.buildBrainstem()
    this.buildHippocampus()
    this.buildNeuralTracts()

    // Instanced action-potential synapse pulses travelling along pathways.
    const sparkGeo = new THREE.SphereGeometry(0.02, 10, 10)
    const sparkMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
    })
    this.sparkMesh = new THREE.InstancedMesh(sparkGeo, sparkMat, 48)
    this.sparkMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.brain.add(this.sparkMesh)
    this.initSparks()

    // Instanced celebration burst particles on completing a game.
    const burstGeo = new THREE.SphereGeometry(0.038, 8, 8)
    const burstMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.92,
    })
    this.burstMesh = new THREE.InstancedMesh(burstGeo, burstMat, 64)
    this.burstMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.burstMesh.count = 0
    this.brain.add(this.burstMesh)

    // Subtle radial selection / celebration pulse ring around the brain.
    const ringGeo = new THREE.RingGeometry(1.18, 1.24, 64)
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffd35c,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    })
    this.shockRing = new THREE.Mesh(ringGeo, ringMat)
    this.shockRing.rotation.x = Math.PI * 0.45
    this.brain.add(this.shockRing)

    // Gentle floating background neural stardust.
    this.ambientDust = this.buildAmbientDust()
    this.scene.add(this.ambientDust)

    this.bindInput()
    this.paintBrain()
    this.updateThemeTarget()
  }

  private hash(x: number, y: number, z: number): number {
    const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453123
    return s - Math.floor(s)
  }

  private noise3(x: number, y: number, z: number): number {
    const i = Math.floor(x)
    const j = Math.floor(y)
    const k = Math.floor(z)
    const fx = x - i
    const fy = y - j
    const fz = z - k
    const u = fx * fx * (3 - 2 * fx)
    const v = fy * fy * (3 - 2 * fy)
    const w = fz * fz * (3 - 2 * fz)
    const h = (a: number, b: number, c: number) => this.hash(i + a, j + b, k + c)
    const mix = (a: number, b: number, t: number) => a + (b - a) * t
    return mix(
      mix(mix(h(0, 0, 0), h(1, 0, 0), u), mix(h(0, 1, 0), h(1, 1, 0), u), v),
      mix(mix(h(0, 0, 1), h(1, 0, 1), u), mix(h(0, 1, 1), h(1, 1, 1), u), v),
      w,
    )
  }

  /** Domain-warped two-octave cortical gyri/sulci groove field. */
  private corticalGroove(x: number, y: number, z: number): number {
    const wx = this.noise3(x * 2.0 + 7.1, y * 2.0, z * 2.0) - 0.5
    const wy = this.noise3(x * 2.0, y * 2.0 + 3.4, z * 2.0) - 0.5
    const wz = this.noise3(x * 2.0, y * 2.0, z * 2.0 + 5.7) - 0.5
    const primary = this.noise3(x * 4.5 + wx * 2.15, y * 4.5 + wy * 2.15, z * 4.5 + wz * 1.6) - 0.5
    const detail = this.noise3(x * 8.4 + wy * 1.1, y * 8.4 + wz * 1.1, z * 8.4 + wx * 1.1) - 0.5
    const g1 = Math.max(0, 1 - Math.abs(primary) * 10.5)
    const g2 = Math.max(0, 1 - Math.abs(detail) * 13.5) * 0.35
    return Math.min(1, g1 + g2)
  }

  private registerMesh(
    geo: THREE.BufferGeometry,
    regionOf: (RegionId | null)[],
    shade: number[],
    isHippo = false,
  ): THREE.Mesh {
    const count = geo.attributes.position.count
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(count * 3), 3))
    geo.computeVertexNormals()
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: isHippo ? 0.42 : 0.68,
      metalness: isHippo ? 0.12 : 0.04,
    })
    const mesh = new THREE.Mesh(geo, mat)
    mesh.userData = { regionOf, shade, isHippo } satisfies BrainMeshMeta
    this.brain.add(mesh)
    this.meshes.push(mesh)
    if (isHippo) this.hippoMeshes.push(mesh)
    return mesh
  }

  private buildCerebrum(): void {
    for (const side of [-1, 1] as const) {
      const geo = new THREE.SphereGeometry(1, 140, 108)
      const pos = geo.attributes.position
      const regionOf: (RegionId | null)[] = []
      const shade: number[] = []

      for (let i = 0; i < pos.count; i++) {
        const dx = pos.getX(i)
        const dy = pos.getY(i)
        const dz = pos.getZ(i)
        const lat = dx * side

        // Anatomical proportions: elongated AP axis, rounded dorsal crown, slight frontal taper.
        const frontTaper = dz > 0 ? 1 - dz * 0.1 : 1
        let x = dx * 0.68 * frontTaper
        let y = dy * (dy > 0 ? 0.87 : 0.56)
        const z = dz * 1.29

        // Temporal lobe ventrolateral bulge + subtle Sylvian fissure indent.
        const low = Math.max(0, -dy)
        const temporalBulge =
          Math.max(0, lat) * Math.min(1, low * 2.3) * Math.exp(-((dz - 0.06) ** 2) / 0.18)
        y -= temporalBulge * 0.25
        x *= 1 + temporalBulge * 0.14

        // Flatten medial longitudinal fissure plane.
        if (lat < 0) x *= 0.15
        x += side * 0.125

        const gr = this.corticalGroove(dx * 1.12 + side * 3.1, dy * 1.05, dz * 1.22)
        const relief = 1 - gr * 0.072
        pos.setXYZ(i, side * 0.125 + (x - side * 0.125) * relief, y * relief + 0.12, z * relief)

        let r: RegionId
        if (dy < -0.11 && lat > 0.14 && dz > -0.56 && dz < 0.54) r = 'temporal'
        else if (dz < -0.66) r = 'occipital'
        else if (dz > 0.42) r = 'prefrontal'
        else if (dz > 0.0 && dy > -0.11) r = 'motor'
        else if (dy > -0.11) r = 'parietal'
        else r = dz > 0 ? 'prefrontal' : 'occipital'

        regionOf.push(r)
        shade.push(1 - gr * 0.4)
      }
      this.registerMesh(geo, regionOf, shade, false)
    }
  }

  private buildCerebellum(): void {
    for (const side of [-1, 1] as const) {
      const geo = new THREE.SphereGeometry(1, 72, 80)
      const pos = geo.attributes.position
      const shade: number[] = []
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i)
        const y = pos.getY(i)
        const z = pos.getZ(i)
        const folia = Math.max(0, Math.sin(y * 39 + x * 2.8))
        const f = 1 - folia * 0.052
        pos.setXYZ(i, x * 0.43 * f + side * 0.33, y * 0.29 * f - 0.5, z * 0.42 * f - 0.77)
        shade.push(1 - folia * 0.32)
      }
      this.registerMesh(geo, Array(pos.count).fill('cerebellum'), shade, false)
    }
  }

  private buildBrainstem(): void {
    const geo = new THREE.CylinderGeometry(0.195, 0.125, 0.78, 32, 10)
    const pos = geo.attributes.position
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i)
      const y = pos.getY(i)
      const z = pos.getZ(i)
      // Subtle pons bulge near the upper front of the brainstem.
      const pons = Math.exp(-((y - 0.16) ** 2) / 0.05) * (z > 0 ? 0.06 : 0.01)
      pos.setXYZ(i, x * (1 + pons * 0.6), y, z + pons)
    }
    geo.rotateX(0.3)
    geo.translate(0, -0.68, -0.3)
    const count = pos.count
    this.registerMesh(geo, Array(count).fill(null), Array(count).fill(0.92), false)
  }

  private buildHippocampus(): void {
    for (const side of [-1, 1] as const) {
      const pts = [
        [0.34, -0.25, 0.37],
        [0.46, -0.28, 0.13],
        [0.44, -0.19, -0.16],
        [0.3, -0.02, -0.37],
        [0.16, 0.13, -0.34],
      ].map(([x, y, z]) => new THREE.Vector3(x * side, y, z))
      const curve = new THREE.CatmullRomCurve3(pts)
      const geo = new THREE.TubeGeometry(curve, 52, 0.09, 18, false)
      const count = geo.attributes.position.count
      this.registerMesh(geo, Array(count).fill('hippocampus'), Array(count).fill(1), true)
    }
  }

  private buildNeuralTracts(): void {
    const pairs: [RegionId, RegionId][] = [
      ['prefrontal', 'motor'],
      ['motor', 'parietal'],
      ['parietal', 'occipital'],
      ['prefrontal', 'temporal'],
      ['temporal', 'hippocampus'],
      ['hippocampus', 'prefrontal'],
      ['parietal', 'cerebellum'],
      ['occipital', 'temporal'],
      ['motor', 'cerebellum'],
      ['hippocampus', 'parietal'],
    ]

    for (const side of [-1, 1] as const) {
      for (const [from, to] of pairs) {
        const a = REGIONS[from].anchor
        const b = REGIONS[to].anchor
        const p0 = new THREE.Vector3(a[0] * side, a[1], a[2])
        const p2 = new THREE.Vector3(b[0] * side, b[1], b[2])
        const mid = p0.clone().add(p2).multiplyScalar(0.5)
        // Arch slightly inward/dorsal like white-matter association tracts.
        mid.multiplyScalar(0.84)
        mid.y += 0.14
        const curve = new THREE.CatmullRomCurve3([p0, mid, p2])
        const points = curve.getPoints(24)
        const geo = new THREE.BufferGeometry().setFromPoints(points)
        const material = new THREE.LineBasicMaterial({
          color: new THREE.Color(REGIONS[from].glow),
          transparent: true,
          opacity: 0.14,
          depthWrite: false,
        })
        const line = new THREE.Line(geo, material)
        this.brain.add(line)
        this.neuralPaths.push({ curve, from, to, line, material })
      }
    }
  }

  private initSparks(): void {
    const count = this.sparkMesh.count
    for (let i = 0; i < count; i++) {
      const pathIdx = i % this.neuralPaths.length
      const p = this.neuralPaths[pathIdx]
      this.sparks.push({
        pathIdx,
        t: (i / count + Math.random() * 0.25) % 1,
        speed: 0.22 + (i % 7) * 0.045,
        size: 0.72 + (i % 5) * 0.14,
        color: new THREE.Color(REGIONS[p.from].glow),
      })
    }
  }

  private buildAmbientDust(): THREE.Points {
    const count = 140
    const positions = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) {
      const r = 4.2 + Math.random() * 5.8
      const theta = Math.random() * Math.PI * 2
      const phi = Math.acos(2 * Math.random() - 1)
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta)
      positions[i * 3 + 1] = r * Math.cos(phi)
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta)
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    const mat = new THREE.PointsMaterial({
      color: 0xa8e6ff,
      size: 0.055,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
    })
    return new THREE.Points(geo, mat)
  }

  private bindInput(): void {
    const el = this.canvas
    el.addEventListener('pointerdown', e => {
      if (this.paused) return
      el.setPointerCapture(e.pointerId)
      this.pointers.set(e.pointerId, [e.clientX, e.clientY])
      this.dragMoved = this.pointers.size === 1 ? 0 : 99
      this.pinchDist = 0
      this.autoSpin = false
    })

    el.addEventListener('pointermove', e => {
      if (this.paused) return
      const prev = this.pointers.get(e.pointerId)
      if (!prev) {
        if (e.pointerType === 'mouse') this.handleHover(e.clientX, e.clientY)
        return
      }
      const dx = e.clientX - prev[0]
      const dy = e.clientY - prev[1]
      this.pointers.set(e.pointerId, [e.clientX, e.clientY])
      if (this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()]
        const dist = Math.hypot(a[0] - b[0], a[1] - b[1])
        if (this.pinchDist > 0) this.zoom((this.pinchDist - dist) * 0.012)
        this.pinchDist = dist
        return
      }
      this.dragMoved += Math.abs(dx) + Math.abs(dy)
      this.yaw = this.targetYaw = this.yaw + dx * 0.0075
      this.pitch = this.targetPitch = THREE.MathUtils.clamp(this.pitch + dy * 0.0075, -1.45, 1.45)
    })

    el.addEventListener('pointerup', e => {
      this.pointers.delete(e.pointerId)
      if (this.paused || this.dragMoved > 8 || this.pointers.size > 0) return
      const hit = this.pickRegion(e.clientX, e.clientY)
      if (hit) this.callbacks.onSelectRegion(hit)
    })

    el.addEventListener('pointercancel', e => {
      this.pointers.delete(e.pointerId)
    })

    el.addEventListener('pointerleave', () => {
      if (this.hovered) {
        this.hovered = null
        this.canvas.style.cursor = 'grab'
        this.callbacks.onHoverRegion(null, 0, 0)
      }
    })

    el.addEventListener(
      'wheel',
      e => {
        if (this.paused) return
        e.preventDefault()
        this.zoom(e.deltaY * 0.0025)
      },
      { passive: false },
    )
  }

  private pickRegion(clientX: number, clientY: number): RegionId | null {
    const rect = this.canvas.getBoundingClientRect()
    if (rect.width < 1 || rect.height < 1) return null
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    )
    this.raycaster.setFromCamera(ndc, this.camera)
    const hits = this.raycaster.intersectObjects(this.meshes, false)
    if (!hits.length) return null

    const xray = this.seeThrough || this.selected === 'hippocampus'
    let chosen = hits[0]
    if (xray) {
      const hippoHit = hits.find(h => (h.object.userData as BrainMeshMeta).isHippo)
      if (hippoHit) chosen = hippoHit
    }
    const meta = chosen.object.userData as BrainMeshMeta
    const faceIndex = chosen.face?.a ?? 0
    return meta.regionOf[faceIndex] ?? null
  }

  private handleHover(clientX: number, clientY: number): void {
    const hit = this.pickRegion(clientX, clientY)
    this.canvas.style.cursor = hit ? 'pointer' : 'grab'
    if (hit !== this.hovered) {
      this.hovered = hit
      this.paintBrain()
    }
    this.callbacks.onHoverRegion(hit, clientX, clientY)
  }

  setSelection(region: RegionId | null, orbitToRegion = true): void {
    this.selected = region
    if (region && orbitToRegion) {
      const [vy, vx] = REGIONS[region].view
      this.setView(vy, vx)
    }
    this.paintBrain()
    this.updateThemeTarget()
    if (region) {
      this.triggerShockRing(REGIONS[region].color)
    }
  }

  setAgeMode(age: AgeGroup | null): void {
    this.ageMode = age
    this.updateThemeTarget()
    this.paintBrain()
  }

  setAwakened(regions: Iterable<RegionId>): void {
    this.awakened = new Set(regions)
    this.paintBrain()
  }

  setSeeThrough(enabled: boolean): void {
    this.seeThrough = enabled
    this.paintBrain()
  }

  setPresetView(preset: PresetView): void {
    const [y, x] = PRESET_VIEWS[preset]
    this.setView(y, x)
  }

  setView(y: number, x: number): void {
    this.autoSpin = false
    this.targetYaw = this.yaw + Math.atan2(Math.sin(y - this.yaw), Math.cos(y - this.yaw))
    this.targetPitch = THREE.MathUtils.clamp(x, -1.45, 1.45)
    if (this.reducedMotion) {
      this.yaw = this.targetYaw
      this.pitch = this.targetPitch
    }
  }

  zoom(delta: number): void {
    this.zoomOffset = THREE.MathUtils.clamp(this.zoomOffset + delta, -1.35, 2.8)
  }

  nudgeOrbit(dyaw: number, dpitch: number): void {
    this.autoSpin = false
    this.targetYaw += dyaw
    this.targetPitch = THREE.MathUtils.clamp(this.targetPitch + dpitch, -1.45, 1.45)
  }

  private triggerShockRing(hexColor: string): void {
    const mat = this.shockRing.material as THREE.MeshBasicMaterial
    mat.color.set(hexColor)
    this.shockLife = 1.0
  }

  /** Burst luminous synaptic sparks from a newly passed/awakened region! */
  triggerCelebration(region: RegionId): void {
    const info = REGIONS[region]
    this.triggerShockRing(info.color)
    this.burstParticles.length = 0
    for (let i = 0; i < 56; i++) {
      const side = i % 2 === 0 ? 1 : -1
      const origin = new THREE.Vector3(
        info.anchor[0] * side,
        info.anchor[1],
        info.anchor[2],
      )
      const dir = new THREE.Vector3(
        Math.random() * 2 - 1,
        Math.random() * 2 - 1,
        Math.random() * 2 - 1,
      )
      if (dir.lengthSq() < 1e-4) dir.set(0, 1, 0)
      dir.normalize()
      const speed = 0.7 + Math.random() * 1.4
      this.burstParticles.push({
        pos: origin.clone(),
        vel: dir.multiplyScalar(speed),
        life: 0,
        maxLife: 0.9 + Math.random() * 0.55,
        color: new THREE.Color(i % 3 === 0 ? '#fff5c2' : info.glow),
      })
    }
  }

  private updateThemeTarget(): void {
    const isLight = this.ageMode === 'kid' || this.ageMode === 'senior'
    const region = this.selected ? REGIONS[this.selected] : null
    if (isLight) {
      const base = new THREE.Color(region ? region.lightBg : '#d4f3ea')
      if (this.ageMode === 'senior') base.lerp(new THREE.Color('#ffffff'), 0.48)
      this.bgTarget.copy(base)
      this.hemiLight.intensity = 1.05
      this.hemiLight.groundColor.set('#96a8b8')
      ;(this.ambientDust.material as THREE.PointsMaterial).color.set('#3d6382')
      ;(this.ambientDust.material as THREE.PointsMaterial).opacity = 0.2
    } else {
      this.bgTarget.set(region ? region.darkBg : '#0d2638')
      this.hemiLight.intensity = 0.92
      this.hemiLight.groundColor.set('#1b2742')
      ;(this.ambientDust.material as THREE.PointsMaterial).color.set(region ? region.glow : '#8be8ff')
      ;(this.ambientDust.material as THREE.PointsMaterial).opacity = 0.34
    }
    this.rimLight.color.set(region ? region.glow : '#7ef9ff')
  }

  paintBrain(): void {
    const xray = this.seeThrough || this.selected === 'hippocampus'
    const xrayAlpha = THREE.MathUtils.clamp(CONFIG.brain.xrayOpacity, 0.06, 0.5)
    this.lastXrayOpacity = xrayAlpha

    for (const mesh of this.meshes) {
      const { regionOf, shade, isHippo } = mesh.userData as BrainMeshMeta
      const attr = mesh.geometry.attributes.color as THREE.BufferAttribute
      for (let i = 0; i < attr.count; i++) {
        const r = regionOf[i]
        this.tmpColor.set(r ? REGIONS[r].color : '#c2aea7')
        if (r && this.awakened.has(r)) {
          // Gently brighten awakened regions so progress is felt right on the 3D brain.
          this.tmpColor.lerp(new THREE.Color('#ffffff'), 0.12)
        }
        if (this.selected && r !== this.selected) {
          const dimAmt = r === this.hovered ? 0.38 : 0.72
          this.tmpColor.lerp(this.greyColor, dimAmt).multiplyScalar(0.86)
        } else if (!this.selected && this.hovered && r === this.hovered) {
          this.tmpColor.lerp(new THREE.Color('#ffffff'), 0.16)
        }
        this.tmpColor.multiplyScalar(shade[i])
        attr.setXYZ(i, this.tmpColor.r, this.tmpColor.g, this.tmpColor.b)
      }
      attr.needsUpdate = true

      const mat = mesh.material as THREE.MeshStandardMaterial
      const fade = xray && !isHippo
      mat.transparent = fade
      mat.opacity = fade ? xrayAlpha : 1
      mat.depthWrite = !fade
      if (isHippo && xray) {
        mat.emissive.set('#8f1d73')
        mat.emissiveIntensity = 1.05
      } else if (this.selected && !fade && regionOf[0] === this.selected) {
        mat.emissive.set(REGIONS[this.selected].color)
        mat.emissiveIntensity = 0.12
      } else {
        mat.emissive.set('#000000')
        mat.emissiveIntensity = 0
      }
      mat.needsUpdate = true
    }

    // Update neural tract visibility based on X-ray, selection, and awakened regions.
    for (const p of this.neuralPaths) {
      const relevant =
        (this.selected && (p.from === this.selected || p.to === this.selected)) ||
        (this.awakened.has(p.from) && this.awakened.has(p.to))
      const baseOpacity = xray ? 0.42 : relevant ? 0.24 : 0.06
      p.material.opacity = Math.min(0.75, baseOpacity * Math.max(0.25, CONFIG.brain.pulseIntensity))
      if (this.selected && (p.from === this.selected || p.to === this.selected)) {
        p.material.color.set(REGIONS[this.selected].glow)
      } else {
        p.material.color.set(REGIONS[p.from].glow)
      }
    }
  }

  /** Step animations and render the 3D scene. */
  render(dt: number): void {
    const safeDt = Math.min(0.08, Math.max(0.001, dt))
    this.time += safeDt

    if (
      Math.abs(CONFIG.brain.xrayOpacity - this.lastXrayOpacity) > 1e-4 ||
      Math.abs(CONFIG.brain.pulseIntensity - this.lastPulseIntensity) > 1e-4
    ) {
      this.lastPulseIntensity = CONFIG.brain.pulseIntensity
      this.paintBrain()
    }

    // Smooth background color transition.
    this.bgCurrent.lerp(this.bgTarget, Math.min(1, safeDt * 6))

    // Smooth orbit & optional idle spin.
    if (this.autoSpin && !this.reducedMotion) {
      this.targetYaw += CONFIG.brain.spinSpeed * safeDt
    }
    const damp = this.reducedMotion ? 1 : Math.min(1, CONFIG.camera.damping * (safeDt * 60))
    this.yaw += (this.targetYaw - this.yaw) * damp
    this.pitch += (this.targetPitch - this.pitch) * damp

    // Gentle living float bobbing.
    const floatY = this.reducedMotion ? 0 : Math.sin(this.time * 1.4) * 0.035
    this.brain.rotation.set(this.pitch, this.yaw, 0)

    // Responsive framing: shift brain into open viewport space beside the desktop drawer.
    const w = this.canvas.clientWidth || window.innerWidth
    const h = this.canvas.clientHeight || window.innerHeight
    const aspect = w / Math.max(1, h)
    const isDesktopSplit = w >= 920
    const isLandscapeSplit = !isDesktopSplit && h <= 460 && w >= 560
    const offsetX = isDesktopSplit ? -0.62 : isLandscapeSplit ? -0.96 : 0
    const offsetY = isDesktopSplit ? 0.06 : isLandscapeSplit ? 0.24 : 1.18
    this.brain.position.set(offsetX, offsetY + floatY, 0)

    // Portrait FOV compensation + Tweak-driven FOV & camera distance.
    const targetFov = effectiveFov(CONFIG.camera.fov, aspect)
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = targetFov
      this.camera.updateProjectionMatrix()
    }
    const dist = THREE.MathUtils.clamp(CONFIG.camera.distance + this.zoomOffset, 2.7, 9.5)
    const extraBack = isDesktopSplit ? 0.35 : Math.max(0, (1.05 - aspect) * 1.4)
    this.camera.position.set(0, 0, dist + extraBack)
    this.camera.lookAt(0, 0, 0)

    // Animate synapse action-potential pulses along neural tracts.
    const pulsePower = CONFIG.brain.pulseIntensity
    const xray = this.seeThrough || this.selected === 'hippocampus'
    const fullResonance = this.awakened.size >= 7
    const speedFactor = this.reducedMotion ? 0.15 : fullResonance ? 1.35 : 1.0

    for (let i = 0; i < this.sparks.length; i++) {
      const sp = this.sparks[i]
      const path = this.neuralPaths[sp.pathIdx]
      const activePath =
        xray ||
        fullResonance ||
        (this.selected && (path.from === this.selected || path.to === this.selected)) ||
        this.awakened.has(path.from) ||
        this.awakened.has(path.to)

      sp.t = (sp.t + sp.speed * speedFactor * safeDt) % 1
      const pt = path.curve.getPointAt(sp.t)
      const pulseScale =
        pulsePower <= 0.01
          ? 0
          : sp.size * (activePath ? 1.15 : 0.45) * Math.min(1.5, 0.55 + pulsePower * 0.5)
      this.dummy.position.copy(pt)
      this.dummy.scale.setScalar(pulseScale)
      this.dummy.updateMatrix()
      this.sparkMesh.setMatrixAt(i, this.dummy.matrix)

      if (this.selected && (path.from === this.selected || path.to === this.selected)) {
        this.tmpColor.set(REGIONS[this.selected].glow)
      } else if (fullResonance) {
        this.tmpColor.set('#fff3b0')
      } else {
        this.tmpColor.copy(sp.color)
      }
      this.sparkMesh.setColorAt(i, this.tmpColor)
    }
    this.sparkMesh.instanceMatrix.needsUpdate = true
    if (this.sparkMesh.instanceColor) this.sparkMesh.instanceColor.needsUpdate = true

    // Animate radial shock ring.
    if (this.shockLife > 0) {
      this.shockLife = Math.max(0, this.shockLife - safeDt * 1.45)
      const progress = 1 - this.shockLife
      this.shockRing.scale.setScalar(0.85 + progress * 0.85)
      ;(this.shockRing.material as THREE.MeshBasicMaterial).opacity =
        this.shockLife * (this.reducedMotion ? 0 : 0.48)
    } else {
      ;(this.shockRing.material as THREE.MeshBasicMaterial).opacity = 0
    }

    // Animate celebration sparks.
    let alive = 0
    for (let i = 0; i < this.burstParticles.length; i++) {
      const bp = this.burstParticles[i]
      bp.life += safeDt
      if (bp.life >= bp.maxLife) continue
      bp.pos.addScaledVector(bp.vel, safeDt)
      bp.vel.multiplyScalar(0.96)
      const remain = 1 - bp.life / bp.maxLife
      this.dummy.position.copy(bp.pos)
      this.dummy.scale.setScalar(remain * 1.4)
      this.dummy.updateMatrix()
      this.burstMesh.setMatrixAt(alive, this.dummy.matrix)
      this.burstMesh.setColorAt(alive, bp.color)
      alive += 1
    }
    this.burstMesh.count = alive
    if (alive > 0) {
      this.burstMesh.instanceMatrix.needsUpdate = true
      if (this.burstMesh.instanceColor) this.burstMesh.instanceColor.needsUpdate = true
    }

    // Gentle ambient stardust drift.
    if (!this.reducedMotion) {
      this.ambientDust.rotation.y += safeDt * 0.025
      this.ambientDust.rotation.x += safeDt * 0.008
    }

    this.renderer.render(this.scene, this.camera)
  }
}
