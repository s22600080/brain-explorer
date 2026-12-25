import './styles/main.css'
import { Audio } from './engine/audio'
import { SAVE_KEY, SaveStore } from './engine/save'
import type { BrainScene } from './game/brainScene'
import { getMasteryStats } from './game/rules'
import { AtlasUi } from './ui/atlasUi'

async function boot(): Promise<void> {
  const canvas = document.querySelector<HTMLCanvasElement>('#game')!
  const uiRoot = document.querySelector<HTMLElement>('#ui')!
  const firstRun = safeGet(SAVE_KEY) === null
  const save = new SaveStore()
  const audio = new Audio()

  let brainScene: BrainScene | undefined

  const syncAwakened = () => {
    if (!brainScene) return
    const stats = getMasteryStats(save.data.records, save.data.age)
    brainScene.setAwakened(stats.awakenedRegions)
  }

  const applyAudio = () => {
    audio.setVolumes(save.data.musicVolume, save.data.sfxVolume, save.data.muted)
  }

  const ui = new AtlasUi(uiRoot, save, audio, {
    onSelectRegion: (region, orbit = true) => {
      brainScene?.setSelection(region, orbit)
      if (region) ui.syncSpinButton(false)
    },
    onPresetView: preset => {
      brainScene?.setPresetView(preset)
    },
    onZoom: delta => {
      brainScene?.zoom(delta)
    },
    onToggleXray: () => {
      if (!brainScene) return
      const next = !brainScene.seeThrough
      brainScene.setSeeThrough(next)
      ui.syncXrayButton(next)
    },
    onToggleSpin: () => {
      if (!brainScene) return
      const next = !brainScene.autoSpin
      brainScene.autoSpin = next
      save.update({ autoSpin: next })
      ui.syncSpinButton(next)
    },
    onAgeChanged: age => {
      brainScene?.setAgeMode(age)
      syncAwakened()
    },
    onSettingsChanged: patch => {
      const qualityChanged = patch.quality !== undefined && patch.quality !== save.data.quality
      save.update(patch)
      applyAudio()
      if (brainScene) {
        brainScene.reducedMotion = save.data.reducedMotion
        if (patch.autoSpin !== undefined) brainScene.autoSpin = save.data.autoSpin
      }
      if (qualityChanged && renderer) {
        renderer.applyQuality(save.data.quality)
      }
    },
    onGameActiveChange: active => {
      if (brainScene) brainScene.paused = active
    },
    onRegionCelebration: region => {
      syncAwakened()
      brainScene?.triggerCelebration(region)
    },
  })

  applyAudio()
  ui.setBootProgress(0.12, '3D 렌더링 엔진 불러오는 중…')

  let renderer: import('./engine/renderer').Renderer | undefined
  let loaded = 0
  const track = <T>(p: Promise<T>, label: string): Promise<T> =>
    p.then(v => {
      loaded += 1
      ui.setBootProgress(0.15 + (loaded / 3) * 0.85, label)
      return v
    })

  const [{ Renderer, suggestQuality }, { BrainScene }] = await Promise.all([
    track(import('./engine/renderer'), '3D 뇌 모델 생성 중…'),
    track(import('./game/brainScene'), '시냅스 네트워크 연결 중…'),
    track(document.fonts.ready, '화면 준비 완료!'),
  ])

  const prefersReduced =
    typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

  if (firstRun) {
    save.update({
      quality: suggestQuality(),
      reducedMotion: prefersReduced,
      autoSpin: !prefersReduced,
    })
  }

  renderer = new Renderer(canvas, save.data.quality)
  brainScene = new BrainScene(renderer, canvas, {
    onSelectRegion: region => {
      audio.unlock()
      audio.play('select')
      ui.selectRegion(region, true)
    },
    onHoverRegion: (region, x, y) => {
      ui.setHoverTooltip(region, x, y)
    },
  })
  brainScene.reducedMotion = save.data.reducedMotion
  brainScene.autoSpin = save.data.autoSpin && !save.data.reducedMotion
  brainScene.setAgeMode(save.data.age)
  syncAwakened()
  ui.syncSpinButton(brainScene.autoSpin)

  // Unlock audio & start subtle neural ambient pad on the player's first gesture.
  const unlockOnce = () => {
    audio.unlock()
    audio.startMusic()
    window.removeEventListener('pointerdown', unlockOnce)
    window.removeEventListener('keydown', unlockOnce)
  }
  window.addEventListener('pointerdown', unlockOnce)
  window.addEventListener('keydown', unlockOnce)

  // Keyboard orbit & zoom when exploring the 3D brain.
  window.addEventListener('keydown', e => {
    if (ui.mode !== 'explore' || ui.activeModal !== 'none' || !brainScene) return
    if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
      brainScene.nudgeOrbit(-0.18, 0)
      ui.syncSpinButton(false)
    } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
      brainScene.nudgeOrbit(0.18, 0)
      ui.syncSpinButton(false)
    } else if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
      brainScene.nudgeOrbit(0, -0.14)
      ui.syncSpinButton(false)
    } else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
      brainScene.nudgeOrbit(0, 0.14)
      ui.syncSpinButton(false)
    } else if (e.key === '+' || e.key === '=') {
      brainScene.zoom(-0.45)
    } else if (e.key === '-' || e.key === '_') {
      brainScene.zoom(0.45)
    }
  })

  // Render loop pauses cleanly while minigame overlay or hidden tab is active.
  let prevTime = performance.now()
  const frame = (now: number) => {
    requestAnimationFrame(frame)
    const dt = (now - prevTime) / 1000
    prevTime = now
    if (document.hidden || !brainScene || brainScene.paused) return
    brainScene.render(dt)
  }
  requestAnimationFrame(frame)

  // Brief smooth transition from custom loader to live 3D atlas.
  window.setTimeout(() => ui.enterExplore(), 220)

  // Read-only test/smoke hook.
  ;(window as unknown as { __game: unknown }).__game = {
    get state() {
      const stats = getMasteryStats(save.data.records, save.data.age)
      return {
        mode: ui.mode,
        modal: ui.activeModal,
        age: save.data.age,
        selected: ui.selectedRegion,
        seeThrough: brainScene?.seeThrough ?? false,
        activeGame: ui.activeGame,
        yaw: brainScene?.yaw ?? 0,
        pitch: brainScene?.pitch ?? 0,
        fov: brainScene?.camera.fov ?? 36,
        awakenedCount: stats.awakenedCount,
        totalPlays: stats.totalPlays,
      }
    },
    brainScene,
    ui,
    save,
  }
}

function safeGet(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

boot().catch(err => {
  console.error(err)
  const status = document.querySelector<HTMLElement>('#boot-status')
  const retry = document.querySelector<HTMLButtonElement>('#boot-retry')
  if (status && retry) {
    status.textContent = `시작 중 오류가 발생했습니다: ${String((err as Error)?.message ?? err)}`
    retry.hidden = false
    retry.onclick = () => location.reload()
  }
})
