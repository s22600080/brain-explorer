import type { Audio } from '../engine/audio'
import type { Quality, SaveStore } from '../engine/save'
import type { PresetView } from '../game/brainScene'
import { CONFIG } from '../game/config'
import {
  AGE_LIST,
  AGE_MODES,
  GAME_IDS,
  GAMES,
  REGION_IDS,
  REGIONS,
  getDisclaimer,
  type AgeGroup,
  type GameId,
  type RegionId,
} from '../game/data'
import {
  MinigameRunner,
  type MinigameHudState,
  type MinigameResult,
} from '../game/minigames'
import {
  MAX_LEVEL,
  computeNextLevel,
  dayKey,
  getLevelForGame,
  getMasteryStats,
  getTodayGames,
  isAccuracyPassed,
  isRegionAwakened,
  playedGamesOnDay,
  playsForGame,
} from '../game/rules'
import { tuning } from '../game/tuning'

export type ScreenMode = 'boot' | 'explore' | 'game'

export interface UiHandlers {
  onSelectRegion: (region: RegionId | null, orbit?: boolean) => void
  onPresetView: (preset: PresetView) => void
  onZoom: (delta: number) => void
  onToggleXray: () => void
  onToggleSpin: () => void
  onAgeChanged: (age: AgeGroup) => void
  onSettingsChanged: (patch: {
    musicVolume?: number
    sfxVolume?: number
    muted?: boolean
    quality?: Quality
    reducedMotion?: boolean
    autoSpin?: boolean
  }) => void
  onGameActiveChange: (active: boolean) => void
  onRegionCelebration: (region: RegionId) => void
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, c => {
    switch (c) {
      case '&':
        return '&amp;'
      case '<':
        return '&lt;'
      case '>':
        return '&gt;'
      case '"':
        return '&quot;'
      default:
        return '&#39;'
    }
  })
}

export class AtlasUi {
  mode: ScreenMode = 'boot'
  selectedRegion: RegionId | null = null
  seeThrough = false
  activeModal: 'none' | 'age' | 'records' | 'settings' = 'none'
  activeGame: GameId | null = null
  private activeGameUnranked = false
  private resetArmed = false

  private readonly root: HTMLElement
  private readonly runner: MinigameRunner

  private bootEl!: HTMLElement
  private bootBar!: HTMLElement
  private bootStatus!: HTMLElement
  private bootRetry!: HTMLButtonElement
  private exploreEl!: HTMLElement
  private gameEl!: HTMLElement
  private tooltipEl!: HTMLElement
  private modalHost!: HTMLElement

  constructor(
    root: HTMLElement,
    private readonly save: SaveStore,
    private readonly audio: Audio,
    private readonly handlers: UiHandlers,
  ) {
    this.root = root
    this.runner = new MinigameRunner(audio)
    this.mountShell()
    this.applyThemeVars(null)
    this.applyAgeAttribute()
  }

  private mountShell(): void {
    this.root.innerHTML = `
      <section class="screen screen-boot is-active" data-screen="boot" aria-label="로딩 화면">
        <div class="boot-card">
          <img class="boot-icon" src="./favicon.png" alt="시냅스 아틀라스 로고" width="76" height="76" />
          <h1 class="boot-title">시냅스 아틀라스</h1>
          <p class="boot-subtitle">3D 두뇌 탐험 &amp; 인지 훈련 아틀라스</p>
          <div class="boot-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="10">
            <i id="boot-fill"></i>
          </div>
          <p class="boot-status" id="boot-status">3D 신경망 모델 준비 중…</p>
          <button type="button" class="btn-solid boot-retry" id="boot-retry" hidden>다시 시도</button>
        </div>
      </section>

      <section class="screen screen-explore" data-screen="explore">
        <header class="top-bar">
          <button type="button" class="brand-btn" id="brand-home" title="처음 화면으로">
            <img src="./favicon.png" alt="" width="30" height="30" />
            <span class="brand-text">
              <strong>시냅스 아틀라스</strong>
              <small id="mastery-pill"></small>
            </span>
          </button>
          <div class="top-actions">
            <button type="button" class="icon-pill" id="btn-mute" aria-label="소리 전환"></button>
            <button type="button" class="top-pill" id="btn-records">내 기록</button>
            <button type="button" class="top-pill" id="btn-settings">설정</button>
            <button type="button" class="top-pill top-pill-accent" id="btn-age"></button>
          </div>
        </header>

        <div class="stage-overlay">
          <div class="stage-hint" id="stage-hint">3D 뇌를 끌어서 돌리고, 궁금한 부위를 눌러 보세요</div>
          <div class="stage-controls">
            <div class="region-chips" id="region-chips" role="group" aria-label="뇌 부위 선택"></div>
            <div class="view-tools" role="group" aria-label="3D 시점 도구">
              <button type="button" class="tool-btn" data-preset="side">옆</button>
              <button type="button" class="tool-btn" data-preset="top">위</button>
              <button type="button" class="tool-btn" data-preset="front">앞</button>
              <button type="button" class="tool-btn" data-preset="back">뒤</button>
              <span class="tool-sep" aria-hidden="true"></span>
              <button type="button" class="tool-btn tool-btn-xray" id="btn-xray" aria-pressed="false">속 보기</button>
              <button type="button" class="tool-btn" id="btn-spin" aria-pressed="true">회전</button>
              <button type="button" class="tool-btn" id="btn-zin" aria-label="크게 보기">+</button>
              <button type="button" class="tool-btn" id="btn-zout" aria-label="작게 보기">−</button>
            </div>
          </div>
        </div>

        <aside class="atlas-panel" id="atlas-panel" aria-live="polite"></aside>
      </section>

      <section class="screen screen-game" data-screen="game" role="dialog" aria-modal="true" aria-labelledby="g-title">
        <div class="game-shell">
          <header class="game-head">
            <div class="game-head-left">
              <span class="game-region-badge" id="g-region-badge"></span>
              <h2 id="g-title"></h2>
            </div>
            <div class="game-head-right">
              <span class="combo-badge" id="g-combo" hidden></span>
              <button type="button" class="top-pill" id="g-close">그만하기</button>
            </div>
          </header>
          <div class="game-progress-track">
            <div class="game-progress-fill" id="g-progress"></div>
          </div>
          <div class="game-hud-row">
            <span id="g-stat"></span>
            <span class="game-feedback" id="g-feedback" aria-live="polite"></span>
          </div>
          <div class="game-body" id="g-body"></div>
        </div>
      </section>

      <div class="hover-tooltip" id="hover-tooltip" hidden></div>
      <div class="modal-host" id="modal-host" hidden></div>
    `

    this.bootEl = this.root.querySelector('[data-screen="boot"]')!
    this.bootBar = this.root.querySelector('#boot-fill')!
    this.bootStatus = this.root.querySelector('#boot-status')!
    this.bootRetry = this.root.querySelector('#boot-retry')!
    this.exploreEl = this.root.querySelector('[data-screen="explore"]')!
    this.gameEl = this.root.querySelector('[data-screen="game"]')!
    this.tooltipEl = this.root.querySelector('#hover-tooltip')!
    this.modalHost = this.root.querySelector('#modal-host')!

    this.bindStaticEvents()
  }

  private bindStaticEvents(): void {
    this.root.querySelector('#brand-home')?.addEventListener('click', () => {
      this.audio.play('ui')
      this.selectRegion(null)
    })

    this.root.querySelector('#btn-mute')?.addEventListener('click', () => {
      this.audio.unlock()
      const nextMuted = !this.save.data.muted
      this.handlers.onSettingsChanged({ muted: nextMuted })
      if (!nextMuted) this.audio.play('ui')
      this.refreshHeader()
    })

    this.root.querySelector('#btn-records')?.addEventListener('click', () => {
      this.audio.play('ui')
      this.openRecordsModal()
    })

    this.root.querySelector('#btn-settings')?.addEventListener('click', () => {
      this.audio.play('ui')
      this.openSettingsModal()
    })

    this.root.querySelector('#btn-age')?.addEventListener('click', () => {
      this.audio.play('ui')
      this.openAgeModal(true)
    })

    this.root.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach(btn => {
      btn.addEventListener('click', () => {
        this.audio.play('ui')
        this.handlers.onPresetView(btn.dataset.preset as PresetView)
        this.syncSpinButton(false)
      })
    })

    this.root.querySelector('#btn-xray')?.addEventListener('click', () => {
      this.audio.play('xray')
      this.handlers.onToggleXray()
    })

    this.root.querySelector('#btn-spin')?.addEventListener('click', () => {
      this.audio.play('ui')
      this.handlers.onToggleSpin()
    })

    this.root.querySelector('#btn-zin')?.addEventListener('click', () => {
      this.audio.play('ui')
      this.handlers.onZoom(-0.55)
    })

    this.root.querySelector('#btn-zout')?.addEventListener('click', () => {
      this.audio.play('ui')
      this.handlers.onZoom(0.55)
    })

    this.root.querySelector('#region-chips')?.addEventListener('click', e => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-region]')
      if (!btn?.dataset.region) return
      const region = btn.dataset.region as RegionId
      this.audio.play('select')
      this.selectRegion(region, true)
    })

    this.root.querySelector('#g-close')?.addEventListener('click', () => {
      this.audio.play('ui')
      this.closeGame()
    })

    window.addEventListener('keydown', e => {
      if (e.key !== 'Escape') return
      if (this.activeModal === 'records' || this.activeModal === 'settings') {
        this.closeModal()
      } else if (this.activeModal === 'age' && this.save.data.age) {
        this.closeModal()
      } else if (this.mode === 'game') {
        this.closeGame()
      }
    })
  }

  setBootProgress(frac: number, label?: string): void {
    const clamped = Math.min(1, Math.max(0.04, frac))
    this.bootBar.style.transform = `scaleX(${clamped.toFixed(3)})`
    const bar = this.bootBar.parentElement
    bar?.setAttribute('aria-valuenow', String(Math.round(clamped * 100)))
    if (label) this.bootStatus.textContent = label
  }

  showBootError(message: string, onRetry: () => void): void {
    this.bootStatus.textContent = message
    this.bootRetry.hidden = false
    this.bootRetry.onclick = () => {
      this.bootRetry.hidden = true
      onRetry()
    }
  }

  enterExplore(): void {
    this.mode = 'explore'
    this.bootEl.classList.remove('is-active')
    this.gameEl.classList.remove('is-active')
    this.exploreEl.classList.add('is-active')
    this.refreshAll()
    if (!this.save.data.age) {
      this.openAgeModal(false)
    }
  }

  syncXrayButton(enabled: boolean): void {
    this.seeThrough = enabled
    const btn = this.root.querySelector<HTMLButtonElement>('#btn-xray')
    if (btn) {
      btn.setAttribute('aria-pressed', String(enabled))
      btn.textContent = enabled ? '겉 보기' : '속 보기'
    }
  }

  syncSpinButton(spinning: boolean): void {
    const btn = this.root.querySelector<HTMLButtonElement>('#btn-spin')
    if (btn) {
      btn.setAttribute('aria-pressed', String(spinning))
    }
  }

  setHoverTooltip(region: RegionId | null, clientX: number, clientY: number): void {
    if (!region || this.mode !== 'explore' || this.activeModal !== 'none') {
      this.tooltipEl.hidden = true
      return
    }
    const age = this.save.data.age
    const info = REGIONS[region]
    const awakened = isRegionAwakened(this.save.data.records, age, region)
    const label = age === 'kid' ? `${info.kidAlias} (${info.name})` : info.name
    this.tooltipEl.innerHTML = `<span class="tt-dot" style="background:${info.color}"></span><strong>${label}</strong>${awakened ? '<span class="tt-check">✓</span>' : ''}`
    this.tooltipEl.hidden = false
    const x = Math.min(window.innerWidth - 190, Math.max(12, clientX + 16))
    const y = Math.min(window.innerHeight - 54, Math.max(12, clientY - 18))
    this.tooltipEl.style.transform = `translate3d(${x}px, ${y}px, 0)`
  }

  applyAgeAttribute(): void {
    const age = this.save.data.age ?? 'adult'
    document.documentElement.dataset.age = age
  }

  private applyThemeVars(region: RegionId | null): void {
    const style = document.documentElement.style
    const info = region ? REGIONS[region] : null
    style.setProperty('--region-color', info ? info.color : '#ffd35c')
    style.setProperty('--region-light', info ? info.lightBg : '#d4f3ea')
    style.setProperty('--region-dark', info ? info.darkBg : '#0d2638')
    style.setProperty('--region-glow', info ? info.glow : '#7ef9ff')
  }

  selectRegion(region: RegionId | null, orbit = true, preferredGame?: GameId): void {
    this.selectedRegion = region
    this.applyThemeVars(region)
    this.handlers.onSelectRegion(region, orbit)
    this.refreshChips()
    this.renderPanel(preferredGame)
  }

  refreshAll(): void {
    this.applyAgeAttribute()
    this.applyThemeVars(this.selectedRegion)
    this.refreshHeader()
    this.refreshChips()
    this.renderPanel()
  }

  private refreshHeader(): void {
    const age = this.save.data.age
    const stats = getMasteryStats(this.save.data.records, age)
    const pill = this.root.querySelector<HTMLElement>('#mastery-pill')
    if (pill) {
      pill.textContent = `활성화 ${stats.awakenedCount}/7 · ${stats.rankTitle}`
    }
    const ageBtn = this.root.querySelector<HTMLButtonElement>('#btn-age')
    if (ageBtn) {
      ageBtn.textContent = age ? `나이대: ${AGE_MODES[age].name}` : '나이대 선택'
    }
    const muteBtn = this.root.querySelector<HTMLButtonElement>('#btn-mute')
    if (muteBtn) {
      const muted = this.save.data.muted
      muteBtn.textContent = muted ? '음소거' : '소리 켜짐'
      muteBtn.setAttribute('aria-pressed', String(!muted))
    }
  }

  private refreshChips(): void {
    const age = this.save.data.age
    const host = this.root.querySelector<HTMLElement>('#region-chips')
    if (!host) return
    host.innerHTML = REGION_IDS.map(id => {
      const info = REGIONS[id]
      const done = isRegionAwakened(this.save.data.records, age, id)
      const label = age === 'kid' ? info.kidAlias : info.name
      const active = this.selectedRegion === id
      return `<button type="button" class="region-chip${done ? ' is-done' : ''}" data-region="${id}" aria-pressed="${active}" style="--chip:${info.color}">${escapeHtml(label)}${done ? ' ✓' : ''}</button>`
    }).join('')
  }

  private renderTodayStrip(): string {
    const age = this.save.data.age
    const todayList = getTodayGames(this.save.data.records, age)
    const playedToday = playedGamesOnDay(this.save.data.records, age, dayKey(Date.now()))
    const doneCount = todayList.filter(g => playedToday.has(g)).length
    const stats = getMasteryStats(this.save.data.records, age)

    return `
      <div class="today-card">
        <div class="today-head">
          <div>
            <h3>${doneCount === 3 ? '오늘의 세 게임 완료!' : '오늘의 세 게임'}</h3>
            <p>${doneCount === 3 ? '오늘 추천 훈련을 모두 마쳤어요.' : '서로 다른 3개 부위를 균형 있게 추천해요.'}</p>
          </div>
          <span class="streak-pill">연속 ${stats.streakDays}일</span>
        </div>
        <div class="today-grid">
          ${todayList
            .map(gId => {
              const g = GAMES[gId]
              const reg = REGIONS[g.region]
              const did = playedToday.has(gId)
              return `
                <button type="button" class="today-btn${did ? ' is-did' : ''}" data-today-game="${gId}" style="--chip:${reg.color}">
                  <span class="today-dot"></span>
                  <strong>${escapeHtml(g.name)}</strong>
                  <small>${did ? '완료 ✓' : `${reg.name} · ${getLevelForGame(this.save.data.records, age, gId)}단계`}</small>
                </button>
              `
            })
            .join('')}
        </div>
      </div>
    `
  }

  private renderPanel(preferredGame?: GameId): void {
    const panel = this.root.querySelector<HTMLElement>('#atlas-panel')
    if (!panel) return
    const age = this.save.data.age
    const stats = getMasteryStats(this.save.data.records, age)

    if (!this.selectedRegion) {
      const headline = age === 'kid' ? '뇌를 빙글빙글 돌려봐요!' : '3D 두뇌를 돌려 탐험해 보세요'
      const lead =
        age === 'kid'
          ? '궁금한 색깔을 톡 누르면 뇌 대장이 나와요. 게임으로 시냅스를 반짝이게 깨워 봐요!'
          : '궁금한 부위를 직접 클릭하거나 아래 버튼으로 선택하면 역할과 훈련법을 알려드려요. 바로 오늘의 게임부터 시작할 수도 있습니다.'

      panel.innerHTML = `
        <div class="panel-inner">
          <div class="panel-eyebrow">3D NEURAL ATLAS · ${stats.awakenedCount} / 7 활성화</div>
          <h2 class="panel-title">${headline}</h2>
          <p class="panel-lead">${lead}</p>
          <div class="mastery-bar-wrap">
            <div class="mastery-bar"><i style="width:${Math.round((stats.awakenedCount / 7) * 100)}%"></i></div>
            <span>${stats.rankTitle} · 누적 ${stats.totalPlays}판</span>
          </div>
          <button type="button" class="btn-solid panel-cta" id="btn-start-today">
            <span>오늘의 게임 바로 시작</span>
            <small>추천 부위로 이동 →</small>
          </button>
          ${this.renderTodayStrip()}
          <p class="panel-disclaimer">${escapeHtml(getDisclaimer(age))}</p>
        </div>
      `
    } else {
      const id = this.selectedRegion
      const info = REGIONS[id]
      const isKid = age === 'kid'
      const title = isKid ? info.kidAlias : info.name
      const desc = isKid ? info.kidDesc : info.desc
      const whereText = isKid
        ? `어른들은 ${info.name}이라고 불러요. ${info.kidWhere}.`
        : `${info.where}에 있어요.`
      const tips = info.tips[age ?? 'adult']
      const awakened = isRegionAwakened(this.save.data.records, age, id)

      const gamesForRegion = GAME_IDS.filter(g => GAMES[g].region === id)
      if (preferredGame && gamesForRegion.includes(preferredGame)) {
        gamesForRegion.sort((a, b) => Number(b === preferredGame) - Number(a === preferredGame))
      }

      panel.innerHTML = `
        <div class="panel-inner">
          <div class="panel-region-top">
            <button type="button" class="text-link" id="btn-back-overview">← 전체 보기</button>
            <span class="status-chip${awakened ? ' is-awake' : ''}" style="--chip:${info.color}">
              ${awakened ? '시냅스 활성화 완료 ✓' : '훈련 전'}
            </span>
          </div>
          <h2 class="panel-title" style="--accent:${info.color}">${escapeHtml(title)}</h2>
          <p class="panel-lead">${escapeHtml(desc)}</p>
          <p class="panel-where">${escapeHtml(whereText)}</p>

          <div class="game-list">
            ${gamesForRegion
              .map(gId => {
                const g = GAMES[gId]
                const lvl = getLevelForGame(this.save.data.records, age, gId)
                const helpText = isKid ? g.kidHelp : g.help
                return `
                  <div class="game-launch-card">
                    <button type="button" class="btn-solid game-play-btn" data-play="${gId}">
                      <span class="game-play-title">
                        <small class="game-tag">${escapeHtml(g.tag)}</small>
                        <strong>${escapeHtml(g.name)}</strong>
                      </span>
                      <span class="game-level-pill">${lvl}단계 시작</span>
                    </button>
                    <p class="game-help">${escapeHtml(helpText)}</p>
                  </div>
                `
              })
              .join('')}
          </div>

          <details class="tips-box">
            <summary>${isKid ? '집에서 놀면서 해보기' : '게임 말고 생활에서 해보기'}</summary>
            <ul>
              ${tips.map(tip => `<li>${escapeHtml(tip)}</li>`).join('')}
            </ul>
          </details>

          ${this.renderTodayStrip()}
          <p class="panel-disclaimer">${escapeHtml(getDisclaimer(age))}</p>
        </div>
      `
    }

    panel.querySelector('#btn-start-today')?.addEventListener('click', () => {
      this.audio.play('select')
      const played = playedGamesOnDay(this.save.data.records, age, dayKey(Date.now()))
      const list = getTodayGames(this.save.data.records, age)
      const next = list.find(g => !played.has(g)) ?? list[0]
      this.selectRegion(GAMES[next].region, true, next)
    })

    panel.querySelector('#btn-back-overview')?.addEventListener('click', () => {
      this.audio.play('ui')
      this.selectRegion(null)
    })

    panel.querySelectorAll<HTMLButtonElement>('[data-today-game]').forEach(btn => {
      btn.addEventListener('click', () => {
        const gId = btn.dataset.todayGame as GameId
        this.audio.play('select')
        this.selectRegion(GAMES[gId].region, true, gId)
      })
    })

    panel.querySelectorAll<HTMLButtonElement>('[data-play]').forEach(btn => {
      btn.addEventListener('click', () => {
        const gId = btn.dataset.play as GameId
        this.audio.play('select')
        this.openGameIntro(gId)
      })
    })
  }

  /* ─── Minigame Overlay ──────────────────────────────────────────────────── */

  openGameIntro(gameId: GameId): void {
    this.activeGame = gameId
    this.mode = 'game'
    this.runner.stop()
    this.tooltipEl.hidden = true
    this.closeModal()

    const g = GAMES[gameId]
    const reg = REGIONS[g.region]
    const age = this.save.data.age
    const lvl = getLevelForGame(this.save.data.records, age, gameId)
    this.applyThemeVars(g.region)

    this.exploreEl.classList.remove('is-active')
    this.gameEl.classList.add('is-active')
    this.handlers.onGameActiveChange(true)

    this.root.querySelector<HTMLElement>('#g-region-badge')!.textContent =
      age === 'kid' ? reg.kidAlias : reg.name
    this.root.querySelector<HTMLElement>('#g-title')!.textContent = `${g.name} · ${lvl}단계`
    this.root.querySelector<HTMLElement>('#g-stat')!.textContent = `${g.tag} 훈련`
    const fb = this.root.querySelector<HTMLElement>('#g-feedback')!
    fb.textContent = ''
    fb.dataset.kind = 'neutral'
    this.root.querySelector<HTMLElement>('#g-combo')!.hidden = true
    this.root.querySelector<HTMLElement>('#g-progress')!.style.width = '0%'

    const body = this.root.querySelector<HTMLElement>('#g-body')!
    body.innerHTML = `
      <div class="mg-intro">
        <div class="mg-intro-level">현재 적응형 난이도 <strong>${lvl} / ${MAX_LEVEL}단계</strong></div>
        <p class="mg-intro-help">${escapeHtml(age === 'kid' ? g.kidHelp : g.help)}</p>
        <p class="mg-intro-keys">조작: ${escapeHtml(g.keyHint)} · 정확도 ${CONFIG.game.passThreshold}% 이상 시 완료</p>
        <button type="button" class="btn-solid mg-start-btn" id="mg-go">훈련 시작하기</button>
      </div>
    `
    const goBtn = body.querySelector<HTMLButtonElement>('#mg-go')!
    goBtn.addEventListener('click', () => {
      this.audio.unlock()
      this.audio.play('ui')
      this.beginGameRun(gameId)
    })
    goBtn.focus()
  }

  private beginGameRun(gameId: GameId): void {
    // Activate NEXT_RUN tuning boundary and snapshot unranked eligibility.
    tuning.activate('run')
    this.activeGameUnranked = tuning.unranked

    const g = GAMES[gameId]
    const age = this.save.data.age
    const lvl = getLevelForGame(this.save.data.records, age, gameId)
    this.root.querySelector<HTMLElement>('#g-title')!.textContent = `${g.name} · ${lvl}단계`

    const body = this.root.querySelector<HTMLElement>('#g-body')!
    this.runner.start(body, gameId, lvl, age, {
      onHud: hud => this.updateGameHud(hud),
      onFinish: result => this.showGameResults(result),
    })
  }

  private updateGameHud(hud: MinigameHudState): void {
    this.root.querySelector<HTMLElement>('#g-stat')!.textContent = hud.progressText
    this.root.querySelector<HTMLElement>('#g-progress')!.style.width = `${Math.min(100, Math.max(0, hud.progressPct)).toFixed(1)}%`
    const fb = this.root.querySelector<HTMLElement>('#g-feedback')!
    fb.textContent = hud.feedbackText
    fb.dataset.kind = hud.feedbackKind
    const comboEl = this.root.querySelector<HTMLElement>('#g-combo')!
    if (hud.combo >= 2) {
      comboEl.hidden = false
      comboEl.textContent = `${hud.combo}연속!`
    } else {
      comboEl.hidden = true
    }
  }

  private showGameResults(result: MinigameResult): void {
    const age = this.save.data.age ?? 'adult'
    const g = GAMES[result.gameId]
    const reg = REGIONS[g.region]
    const accPct = Math.round(result.accuracy01 * 100)
    const passed = isAccuracyPassed(result.accuracy01, CONFIG.game.passThreshold)
    const nextLvl = computeNextLevel(result.level, result.accuracy01)
    const wasAwakened = isRegionAwakened(this.save.data.records, age, g.region)
    const isUnranked = this.activeGameUnranked || tuning.unranked

    if (!isUnranked) {
      this.save.addRecord([Date.now(), result.gameId, result.level, accPct, nextLvl, age])
    }

    this.audio.play(passed ? 'win' : 'lose')
    this.root.querySelector<HTMLElement>('#g-progress')!.style.width = '100%'
    this.root.querySelector<HTMLElement>('#g-stat')!.textContent = `정확도 ${accPct}%`
    const fb = this.root.querySelector<HTMLElement>('#g-feedback')!
    fb.textContent = passed ? '훈련 완료!' : '한 번 더 도전해 보세요'
    fb.dataset.kind = passed ? 'perfect' : 'neutral'

    // Pick next recommended game or unawakened region.
    const playedToday = playedGamesOnDay(this.save.data.records, age, dayKey(Date.now()))
    const todayList = getTodayGames(this.save.data.records, age)
    const nextToday = todayList.find(x => !playedToday.has(x))
    const unawakened = REGION_IDS.find(r => !isRegionAwakened(this.save.data.records, age, r))
    const nextGame =
      nextToday ??
      (unawakened ? GAME_IDS.find(x => GAMES[x].region === unawakened && x !== result.gameId) : undefined)

    const levelBanner =
      nextLvl > result.level
        ? `실력이 올라 다음 판은 ${nextLvl}단계로 시작해요!`
        : nextLvl < result.level
          ? `편안하게 연습할 수 있도록 다음 판은 ${nextLvl}단계로 조절돼요.`
          : `다음 판도 ${nextLvl}단계에서 이어서 도전해요.`

    const body = this.root.querySelector<HTMLElement>('#g-body')!
    body.innerHTML = `
      <div class="mg-results">
        ${passed && !wasAwakened && !isUnranked ? `<div class="mg-awake-banner">${escapeHtml(reg.name)} 시냅스 활성화 완료!</div>` : ''}
        <div class="mg-score-big">${result.good} <small>/ ${result.total}</small></div>
        <div class="mg-result-pills">
          <span>정확도 <strong>${accPct}%</strong></span>
          <span>최대 콤보 <strong>${result.maxCombo}</strong></span>
          ${result.extraNote ? `<span>${escapeHtml(result.extraNote)}</span>` : ''}
        </div>
        <p class="mg-result-msg">${escapeHtml(levelBanner)}</p>
        ${!nextToday && todayList.includes(result.gameId) ? '<p class="mg-today-done">오늘의 세 게임을 모두 완료했어요!</p>' : ''}
        ${isUnranked ? '<p class="mg-unranked-note">Preview Tweak으로 게임 난이도 값이 변경되어 이번 판 기록은 저장되지 않았습니다.</p>' : ''}
        <div class="mg-result-actions">
          <button type="button" class="btn-ghost" id="mg-again">다시 하기</button>
          <button type="button" class="btn-solid" id="mg-next">
            ${nextGame ? `다음: ${escapeHtml(age === 'kid' ? REGIONS[GAMES[nextGame].region].kidAlias : REGIONS[GAMES[nextGame].region].name)}` : '3D 뇌로 돌아가기'}
          </button>
        </div>
      </div>
    `

    body.querySelector('#mg-again')?.addEventListener('click', () => {
      this.audio.play('ui')
      this.beginGameRun(result.gameId)
    })

    body.querySelector('#mg-next')?.addEventListener('click', () => {
      this.audio.play('select')
      const celebrateRegion = passed ? g.region : null
      this.closeGame(false)
      if (nextGame) {
        this.selectRegion(GAMES[nextGame].region, true, nextGame)
      } else {
        this.selectRegion(g.region, false, result.gameId)
      }
      if (celebrateRegion) this.handlers.onRegionCelebration(celebrateRegion)
    })
  }

  closeGame(keepCurrentRegion = true): void {
    const prevGame = this.activeGame
    this.runner.stop()
    this.activeGame = null
    this.mode = 'explore'
    this.gameEl.classList.remove('is-active')
    this.exploreEl.classList.add('is-active')
    this.root.querySelector<HTMLElement>('#g-body')!.innerHTML = ''
    this.handlers.onGameActiveChange(false)
    this.refreshAll()
    if (keepCurrentRegion && prevGame) {
      this.selectRegion(GAMES[prevGame].region, false, prevGame)
    }
  }

  /* ─── Modals (Age / Records / Settings) ─────────────────────────────────── */

  closeModal(): void {
    this.activeModal = 'none'
    this.resetArmed = false
    this.modalHost.hidden = true
    this.modalHost.innerHTML = ''
  }

  openAgeModal(canCancel: boolean): void {
    this.activeModal = 'age'
    this.tooltipEl.hidden = true
    this.modalHost.hidden = false
    const current = this.save.data.age
    this.modalHost.innerHTML = `
      <div class="modal-backdrop" id="modal-bg">
        <div class="modal-card modal-age" role="dialog" aria-modal="true" aria-labelledby="age-title">
          <div class="modal-head">
            <div>
              <h2 id="age-title">누가 탐험할 건가요?</h2>
              <p>나이대에 맞춰 화면 테마, 설명, 게임 속도가 달라져요.</p>
            </div>
            ${canCancel ? '<button type="button" class="top-pill" id="modal-x">그대로 두기</button>' : ''}
          </div>
          <div class="age-grid">
            ${AGE_LIST.map(
              m => `
              <button type="button" class="age-card${current === m.id ? ' is-current' : ''}" data-age-pick="${m.id}" style="--age-col:${m.badgeColor}">
                <div class="age-card-top">
                  <strong>${m.name}</strong>
                  <span>${m.span}</span>
                </div>
                <p>${m.tagline}</p>
              </button>
            `,
            ).join('')}
          </div>
          <p class="modal-foot-note">나이대만 이 브라우저에 저장되며, 훈련 기록은 나이대별로 따로 관리됩니다.</p>
        </div>
      </div>
    `

    this.modalHost.querySelectorAll<HTMLButtonElement>('[data-age-pick]').forEach(btn => {
      btn.addEventListener('click', () => {
        const picked = btn.dataset.agePick as AgeGroup
        this.audio.unlock()
        this.audio.play('select')
        this.save.update({ age: picked })
        this.closeModal()
        this.handlers.onAgeChanged(picked)
        this.refreshAll()
      })
    })

    if (canCancel) {
      this.modalHost.querySelector('#modal-x')?.addEventListener('click', () => this.closeModal())
      this.modalHost.querySelector('#modal-bg')?.addEventListener('click', e => {
        if (e.target === e.currentTarget) this.closeModal()
      })
    }
  }

  private renderRadarSvg(scores: Record<RegionId, number>): string {
    const cx = 135
    const cy = 122
    const maxR = 78
    const n = REGION_IDS.length
    const pt = (idx: number, frac: number) => {
      const a = -Math.PI / 2 + (idx * Math.PI * 2) / n
      return [cx + Math.cos(a) * maxR * frac, cy + Math.sin(a) * maxR * frac] as const
    }

    const rings = [0.33, 0.66, 1]
      .map(f => {
        const pts = REGION_IDS.map((_, i) => pt(i, f).map(v => v.toFixed(1)).join(',')).join(' ')
        return `<polygon points="${pts}" fill="none" stroke="currentColor" stroke-opacity="0.18" stroke-width="1"/>`
      })
      .join('')

    const axes = REGION_IDS.map((_, i) => {
      const [x, y] = pt(i, 1)
      return `<line x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="currentColor" stroke-opacity="0.14"/>`
    }).join('')

    const dataPts = REGION_IDS.map((r, i) => {
      const frac = Math.max(0.08, scores[r] / 100)
      return pt(i, frac).map(v => v.toFixed(1)).join(',')
    }).join(' ')

    const labels = REGION_IDS.map((r, i) => {
      const [lx, ly] = pt(i, 1.24)
      const shortName = r === 'motor' ? '운동·감각' : REGIONS[r].name
      return `<text x="${lx.toFixed(1)}" y="${(ly + 4).toFixed(1)}" text-anchor="middle" fill="currentColor" font-size="11" font-weight="600">${shortName}</text>`
    }).join('')

    const dots = REGION_IDS.map((r, i) => {
      const [dx, dy] = pt(i, Math.max(0.08, scores[r] / 100))
      return `<circle cx="${dx.toFixed(1)}" cy="${dy.toFixed(1)}" r="4" fill="${REGIONS[r].color}" stroke="#0b1224" stroke-width="1.5"/>`
    }).join('')

    return `
      <svg class="radar-svg" viewBox="0 0 270 244" role="img" aria-label="7개 뇌 부위 균형 레이더 차트">
        ${rings}
        ${axes}
        <polygon points="${dataPts}" fill="var(--region-color)" fill-opacity="0.28" stroke="var(--region-color)" stroke-width="2.4" stroke-linejoin="round"/>
        ${dots}
        ${labels}
      </svg>
    `
  }

  private renderGrowthChartSvg(gameId: GameId, age: AgeGroup | null): string {
    const list = playsForGame(this.save.data.records, age, gameId).slice(-20)
    if (!list.length) return '<p class="rec-empty">아직 플레이 기록이 없어요</p>'
    const W = 310
    const H = 84
    const x = (i: number) => (list.length < 2 ? W / 2 : 14 + (i * (W - 44)) / (list.length - 1))
    const y = (lvl: number) => H - 12 - ((lvl - 1) * (H - 24)) / (MAX_LEVEL - 1)
    const poly = list.map((e, i) => `${x(i).toFixed(1)},${y(e[2]).toFixed(1)}`).join(' ')
    const area = `${x(0).toFixed(1)},${H - 12} ${poly} ${x(list.length - 1).toFixed(1)},${H - 12}`
    const col = REGIONS[GAMES[gameId].region].color

    return `
      <svg class="growth-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${GAMES[gameId].name} 최근 ${list.length}판 성장 그래프">
        <line x1="8" x2="${W - 24}" y1="${y(1)}" y2="${y(1)}" stroke="currentColor" stroke-opacity="0.22"/>
        <line x1="8" x2="${W - 24}" y1="${y(MAX_LEVEL)}" y2="${y(MAX_LEVEL)}" stroke="currentColor" stroke-opacity="0.22"/>
        <text x="${W - 18}" y="${y(1) + 4}" fill="currentColor" font-size="11">1</text>
        <text x="${W - 18}" y="${y(MAX_LEVEL) + 4}" fill="currentColor" font-size="11">10</text>
        <polygon points="${area}" fill="${col}" fill-opacity="0.18"/>
        <polyline points="${poly}" fill="none" stroke="${col}" stroke-width="2.8" stroke-linejoin="round" stroke-linecap="round"/>
        ${list
          .map((e, i) => {
            const d = new Date(e[0])
            const tip = `${GAMES[gameId].name} · ${d.getMonth() + 1}월 ${d.getDate()}일 · ${e[2]}단계 · 정확도 ${e[3]}%`
            return `<g class="rec-pt" data-tip="${escapeHtml(tip)}"><circle cx="${x(i).toFixed(1)}" cy="${y(e[2]).toFixed(1)}" r="11" fill="transparent"/><circle cx="${x(i).toFixed(1)}" cy="${y(e[2]).toFixed(1)}" r="4" fill="${col}" stroke="currentColor" stroke-width="1.2"/></g>`
          })
          .join('')}
      </svg>
    `
  }

  openRecordsModal(): void {
    this.activeModal = 'records'
    this.tooltipEl.hidden = true
    this.modalHost.hidden = false
    const age = this.save.data.age ?? 'adult'
    const stats = getMasteryStats(this.save.data.records, age)

    this.modalHost.innerHTML = `
      <div class="modal-backdrop" id="modal-bg">
        <div class="modal-card modal-records" role="dialog" aria-modal="true" aria-labelledby="rec-title">
          <div class="modal-head">
            <div>
              <h2 id="rec-title">${AGE_MODES[age].name} 성장 기록</h2>
              <p>${stats.rankTitle} · 하루에 서로 다른 3게임을 하면 연속 기록이 이어져요.</p>
            </div>
            <button type="button" class="top-pill" id="modal-x">닫기</button>
          </div>

          <div class="kpi-grid">
            <div class="kpi-tile"><span>활성 부위</span><strong>${stats.awakenedCount} / 7</strong></div>
            <div class="kpi-tile"><span>총 훈련</span><strong>${stats.totalPlays}판</strong></div>
            <div class="kpi-tile"><span>연속 기록</span><strong>${stats.streakDays}일</strong></div>
            <div class="kpi-tile"><span>평균 정확도</span><strong>${stats.averageAccuracy}%</strong></div>
          </div>

          <div class="radar-section">
            <div class="radar-copy">
              <h3>7개 부위 신경 균형</h3>
              <p>최근 훈련 정확도와 도달 단계를 종합해 부위별 균형을 보여줘요.</p>
              <p class="rec-tip" id="rec-tip">아래 그래프의 점을 누르거나 올리면 날짜와 정확도가 표시됩니다.</p>
            </div>
            ${this.renderRadarSvg(stats.regionScores)}
          </div>

          <div class="rec-list">
            ${GAME_IDS.map(gId => {
              const plays = playsForGame(this.save.data.records, age, gId)
              const best = plays.length ? Math.max(...plays.map(e => e[2])) : 0
              const next = getLevelForGame(this.save.data.records, age, gId)
              return `
                <div class="rec-item">
                  <div class="rec-item-head">
                    <strong><i class="rec-dot" style="background:${REGIONS[GAMES[gId].region].color}"></i>${escapeHtml(GAMES[gId].name)}</strong>
                    <small>${best ? `최고 ${best}단계 · ` : ''}다음 ${next}단계</small>
                  </div>
                  ${this.renderGrowthChartSvg(gId, age)}
                </div>
              `
            }).join('')}
          </div>

          <p class="modal-foot-note">기록은 이 브라우저(localStorage)에만 안전하게 보관됩니다. ${escapeHtml(getDisclaimer(age))}</p>
        </div>
      </div>
    `

    const tipEl = this.modalHost.querySelector<HTMLElement>('#rec-tip')!
    this.modalHost.querySelectorAll<SVGElement>('.rec-pt').forEach(node => {
      const show = () => {
        if (node.dataset.tip) tipEl.textContent = node.dataset.tip
      }
      node.addEventListener('pointerenter', show)
      node.addEventListener('click', show)
    })

    this.modalHost.querySelector('#modal-x')?.addEventListener('click', () => this.closeModal())
    this.modalHost.querySelector('#modal-bg')?.addEventListener('click', e => {
      if (e.target === e.currentTarget) this.closeModal()
    })
  }

  openSettingsModal(): void {
    this.activeModal = 'settings'
    this.resetArmed = false
    this.tooltipEl.hidden = true
    this.modalHost.hidden = false
    const d = this.save.data
    const ageName = AGE_MODES[d.age ?? 'adult'].name

    this.modalHost.innerHTML = `
      <div class="modal-backdrop" id="modal-bg">
        <div class="modal-card modal-settings" role="dialog" aria-modal="true" aria-labelledby="set-title">
          <div class="modal-head">
            <div>
              <h2 id="set-title">설정</h2>
              <p>소리, 3D 품질, 움직임 옵션을 조절할 수 있어요.</p>
            </div>
            <button type="button" class="top-pill" id="modal-x">닫기</button>
          </div>

          <div class="set-rows">
            <label class="set-row">
              <span>효과음 음량</span>
              <input type="range" id="set-sfx" min="0" max="100" value="${Math.round(d.sfxVolume * 100)}" />
            </label>
            <label class="set-row">
              <span>배경 사운드 음량</span>
              <input type="range" id="set-music" min="0" max="100" value="${Math.round(d.musicVolume * 100)}" />
            </label>
            <div class="set-row">
              <span>3D 그래픽 품질</span>
              <div class="seg-group" id="set-quality">
                ${(['low', 'medium', 'high'] as Quality[])
                  .map(
                    q =>
                      `<button type="button" data-q="${q}" aria-pressed="${d.quality === q}">${q === 'low' ? '낮음' : q === 'medium' ? '보통' : '높음'}</button>`,
                  )
                  .join('')}
              </div>
            </div>
            <label class="set-row set-check">
              <span>모션 줄이기 (회전·파동 최소화)</span>
              <input type="checkbox" id="set-motion" ${d.reducedMotion ? 'checked' : ''} />
            </label>
            <label class="set-row set-check">
              <span>3D 뇌 자동 회전</span>
              <input type="checkbox" id="set-spin" ${d.autoSpin ? 'checked' : ''} />
            </label>
          </div>

          <div class="set-actions">
            <button type="button" class="btn-ghost" id="set-age-btn">나이대 변경 (현재: ${ageName})</button>
            <button type="button" class="btn-danger" id="set-reset-btn">${ageName} 기록 초기화</button>
          </div>
        </div>
      </div>
    `

    this.modalHost.querySelector<HTMLInputElement>('#set-sfx')?.addEventListener('input', e => {
      const v = Number((e.target as HTMLInputElement).value) / 100
      this.handlers.onSettingsChanged({ sfxVolume: v, muted: false })
      this.refreshHeader()
    })

    this.modalHost.querySelector<HTMLInputElement>('#set-music')?.addEventListener('input', e => {
      const v = Number((e.target as HTMLInputElement).value) / 100
      this.handlers.onSettingsChanged({ musicVolume: v, muted: false })
      this.refreshHeader()
    })

    this.modalHost.querySelectorAll<HTMLButtonElement>('#set-quality [data-q]').forEach(btn => {
      btn.addEventListener('click', () => {
        const q = btn.dataset.q as Quality
        this.audio.play('ui')
        this.handlers.onSettingsChanged({ quality: q })
        this.modalHost.querySelectorAll<HTMLButtonElement>('#set-quality [data-q]').forEach(b => {
          b.setAttribute('aria-pressed', String(b.dataset.q === q))
        })
      })
    })

    this.modalHost.querySelector<HTMLInputElement>('#set-motion')?.addEventListener('change', e => {
      const checked = (e.target as HTMLInputElement).checked
      this.handlers.onSettingsChanged({ reducedMotion: checked })
    })

    this.modalHost.querySelector<HTMLInputElement>('#set-spin')?.addEventListener('change', e => {
      const checked = (e.target as HTMLInputElement).checked
      this.handlers.onSettingsChanged({ autoSpin: checked })
      this.syncSpinButton(checked)
    })

    this.modalHost.querySelector('#set-age-btn')?.addEventListener('click', () => {
      this.audio.play('ui')
      this.openAgeModal(true)
    })

    const resetBtn = this.modalHost.querySelector<HTMLButtonElement>('#set-reset-btn')!
    resetBtn.addEventListener('click', () => {
      if (!this.resetArmed) {
        this.resetArmed = true
        resetBtn.textContent = `정말 ${ageName} 기록을 모두 지울까요? (다시 누르기)`
        return
      }
      this.audio.play('wrong')
      this.save.clearRecordsForAge(d.age ?? 'adult')
      this.handlers.onAgeChanged(d.age ?? 'adult')
      this.closeModal()
      this.refreshAll()
    })

    this.modalHost.querySelector('#modal-x')?.addEventListener('click', () => this.closeModal())
    this.modalHost.querySelector('#modal-bg')?.addEventListener('click', e => {
      if (e.target === e.currentTarget) this.closeModal()
    })
  }
}
