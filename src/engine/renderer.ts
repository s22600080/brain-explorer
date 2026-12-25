import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import type { Quality } from './save'

type Preset = {
  pixelRatio: number
  bloom: boolean
  antialias: boolean
}

export const QUALITY_PRESETS: Record<Quality, Preset> = {
  low: { pixelRatio: 1, bloom: false, antialias: false },
  medium: { pixelRatio: 1.5, bloom: false, antialias: true },
  high: { pixelRatio: 2, bloom: true, antialias: true },
}

/**
 * Per-pixel HDR sanitize + ceiling clamp pass placed immediately after scene rendering
 * and before UnrealBloomPass so non-finite channels can never spread into bloom tiles.
 */
const HdrSanitizeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uMaxHdr: { value: 4.0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uMaxHdr;
    varying vec2 vUv;
    float cleanChannel(float c) {
      return (isnan(c) || isinf(c)) ? 0.0 : clamp(c, 0.0, uMaxHdr);
    }
    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      gl_FragColor = vec4(
        cleanChannel(texel.r),
        cleanChannel(texel.g),
        cleanChannel(texel.b),
        (isnan(texel.a) || isinf(texel.a)) ? 1.0 : clamp(texel.a, 0.0, 1.0)
      );
    }
  `,
}

export function suggestQuality(): Quality {
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
  const cores = navigator.hardwareConcurrency ?? 4
  if (coarse || cores <= 4) return 'medium'
  return 'high'
}

export class Renderer {
  readonly gl: THREE.WebGLRenderer
  private composer?: EffectComposer
  private sanitize?: ShaderPass
  private bloom?: UnrealBloomPass
  private preset: Preset
  private scene?: THREE.Scene
  private camera?: THREE.PerspectiveCamera

  constructor(readonly canvas: HTMLCanvasElement, quality: Quality) {
    this.preset = QUALITY_PRESETS[quality]
    this.gl = new THREE.WebGLRenderer({
      canvas,
      antialias: this.preset.antialias,
      alpha: true,
      powerPreference: 'high-performance',
    })
    this.gl.outputColorSpace = THREE.SRGBColorSpace
    this.gl.toneMapping = THREE.ACESFilmicToneMapping
    this.gl.toneMappingExposure = 1.02
    this.applyQuality(quality)
    window.addEventListener('resize', () => this.resize())
  }

  applyQuality(quality: Quality): void {
    this.preset = QUALITY_PRESETS[quality]
    this.gl.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.preset.pixelRatio))
    this.sanitize?.dispose()
    this.bloom?.dispose()
    this.composer?.dispose()
    this.composer = undefined
    this.sanitize = undefined
    this.bloom = undefined
    this.resize()
  }

  private ensureComposer(scene: THREE.Scene, camera: THREE.PerspectiveCamera): EffectComposer | undefined {
    if (!this.preset.bloom) return undefined
    if (this.composer && this.scene === scene && this.camera === camera) return this.composer
    this.scene = scene
    this.camera = camera
    const size = this.gl.getSize(new THREE.Vector2())
    this.composer = new EffectComposer(this.gl)
    this.composer.addPass(new RenderPass(scene, camera))
    this.sanitize = new ShaderPass(HdrSanitizeShader)
    this.composer.addPass(this.sanitize)
    // Restrained bloom reserved for deliberate synapse pulses and X-ray hippocampus glow.
    this.bloom = new UnrealBloomPass(size, 0.32, 0.35, 1.08)
    this.composer.addPass(this.bloom)
    this.composer.addPass(new OutputPass())
    this.composer.setSize(size.x, size.y)
    return this.composer
  }

  resize(): void {
    const w = this.canvas.clientWidth || window.innerWidth
    const h = this.canvas.clientHeight || window.innerHeight
    this.gl.setSize(w, h, false)
    this.composer?.setSize(w, h)
    if (this.camera) {
      this.camera.aspect = w / h
      this.camera.updateProjectionMatrix()
    }
  }

  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera): void {
    const w = this.canvas.clientWidth || window.innerWidth
    const h = this.canvas.clientHeight || window.innerHeight
    if (w < 1 || h < 1) return
    if (Math.abs(camera.aspect - w / h) > 1e-3) {
      camera.aspect = w / h
      camera.updateProjectionMatrix()
    }
    const composer = this.ensureComposer(scene, camera)
    if (composer) composer.render()
    else this.gl.render(scene, camera)
  }
}
