import type { Audio } from '../engine/audio'
import {
  AGE_MODES,
  COMPASS_LABELS,
  GAMES,
  POLYOMINOES,
  REGIONS,
  WORD_BANK,
  type AgeGroup,
  type GameId,
} from './data'
import { effectiveSlow } from './rules'

export interface MinigameHudState {
  progressText: string
  progressPct: number
  combo: number
  feedbackText: string
  feedbackKind: 'neutral' | 'good' | 'perfect' | 'bad'
}

export interface MinigameResult {
  gameId: GameId
  level: number
  good: number
  total: number
  accuracy01: number
  maxCombo: number
  extraNote?: string
}

export interface MinigameCallbacks {
  onHud: (hud: MinigameHudState) => void
  onFinish: (result: MinigameResult) => void
}

const rnd = (n: number) => Math.floor(Math.random() * n)

function shuffle<T>(arr: readonly T[]): T[] {
  const out = [...arr]
  for (let i = out.length - 1; i > 0; i--) {
    const j = rnd(i + 1)
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

function drawPolyomino(
  canvas: HTMLCanvasElement,
  shape: readonly (readonly [number, number])[],
  angle: number,
  flip: boolean,
  accent: string,
): void {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const W = canvas.width
  const H = canvas.height
  ctx.clearRect(0, 0, W, H)
  ctx.save()
  ctx.translate(W / 2, H / 2)
  ctx.rotate(angle)
  if (flip) ctx.scale(-1, 1)

  const maxX = Math.max(...shape.map(p => p[0])) + 1
  const maxY = Math.max(...shape.map(p => p[1])) + 1
  const cx = maxX / 2
  const cy = maxY / 2
  const cell = W * 0.165

  for (const [ax, ay] of shape) {
    const x = (ax - cx) * cell
    const y = (ay - cy) * cell
    const s = cell - 4
    // Chunky beveled game block
    ctx.fillStyle = '#181c2e'
    roundRect(ctx, x + 2, y + 4, s, s, 6)
    ctx.fill()
    ctx.fillStyle = accent
    roundRect(ctx, x, y, s, s, 6)
    ctx.fill()
    ctx.fillStyle = 'rgba(255,255,255,0.28)'
    roundRect(ctx, x + 3, y + 3, s - 6, Math.max(4, s * 0.28), 3)
    ctx.fill()
    ctx.strokeStyle = '#181c2e'
    ctx.lineWidth = 2.5
    roundRect(ctx, x, y, s, s, 6)
    ctx.stroke()
  }
  ctx.restore()
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

export class MinigameRunner {
  private timers: number[] = []
  private rafIds: number[] = []
  private keyHandlers: Array<(e: KeyboardEvent) => void> = []
  private active = false

  constructor(private readonly audio: Audio) {}

  stop(): void {
    this.active = false
    for (const id of this.timers) {
      window.clearTimeout(id)
      window.clearInterval(id)
    }
    this.timers = []
    for (const id of this.rafIds) {
      window.cancelAnimationFrame(id)
    }
    this.rafIds = []
    for (const h of this.keyHandlers) {
      window.removeEventListener('keydown', h)
    }
    this.keyHandlers = []
  }

  private later(fn: () => void, ms: number): number {
    const id = window.setTimeout(() => {
      if (this.active) fn()
    }, ms)
    this.timers.push(id)
    return id
  }

  private every(fn: () => void, ms: number): number {
    const id = window.setInterval(() => {
      if (this.active) fn()
    }, ms)
    this.timers.push(id)
    return id
  }

  private raf(fn: (now: number) => void): void {
    const id = window.requestAnimationFrame(now => {
      if (this.active) fn(now)
    })
    this.rafIds.push(id)
  }

  private onKey(fn: (e: KeyboardEvent) => void): void {
    const wrapped = (e: KeyboardEvent) => {
      if (this.active) fn(e)
    }
    this.keyHandlers.push(wrapped)
    window.addEventListener('keydown', wrapped)
  }

  start(
    container: HTMLElement,
    gameId: GameId,
    level: number,
    age: AgeGroup | null,
    callbacks: MinigameCallbacks,
  ): void {
    this.stop()
    this.active = true
    container.innerHTML = ''
    const slow = effectiveSlow(age)
    const less = AGE_MODES[age ?? 'adult'].less
    const regionColor = REGIONS[GAMES[gameId].region].color

    switch (gameId) {
      case 'prefrontal':
        this.runPrefrontal(container, level, slow, less, callbacks)
        break
      case 'motor':
        this.runMotor(container, level, slow, regionColor, callbacks)
        break
      case 'parietal':
        this.runParietal(container, level, slow, regionColor, callbacks)
        break
      case 'speed':
        this.runSpeed(container, level, slow, callbacks)
        break
      case 'occipital':
        this.runOccipital(container, level, slow, callbacks)
        break
      case 'temporal':
        this.runTemporal(container, level, slow, less, callbacks)
        break
      case 'cerebellum':
        this.runCerebellum(container, level, slow, callbacks)
        break
      case 'hippocampus':
        this.runHippocampus(container, level, slow, less, regionColor, callbacks)
        break
    }
  }

  private runRounds(
    gameId: GameId,
    level: number,
    total: number,
    callbacks: MinigameCallbacks,
    ask: (
      roundIdx: number,
      answer: (ok: boolean, msg?: string, waitMs?: number, kind?: 'good' | 'perfect' | 'bad') => void,
    ) => void,
  ): void {
    let idx = 0
    let good = 0
    let combo = 0
    let maxCombo = 0

    const nextRound = () => {
      if (!this.active) return
      // Clear per-round timers/keys while keeping the runner active.
      for (const id of this.timers) {
        window.clearTimeout(id)
        window.clearInterval(id)
      }
      this.timers = []
      for (const id of this.rafIds) window.cancelAnimationFrame(id)
      this.rafIds = []
      for (const h of this.keyHandlers) window.removeEventListener('keydown', h)
      this.keyHandlers = []

      if (idx >= total) {
        this.stop()
        callbacks.onFinish({
          gameId,
          level,
          good,
          total,
          accuracy01: total > 0 ? good / total : 0,
          maxCombo,
        })
        return
      }

      let done = false
      callbacks.onHud({
        progressText: `${idx + 1} / ${total} · ${good}개 맞힘`,
        progressPct: (idx / total) * 100,
        combo,
        feedbackText: '',
        feedbackKind: 'neutral',
      })

      ask(idx, (ok, msg, waitMs = 760, kind) => {
        if (done || !this.active) return
        done = true
        for (const id of this.timers) {
          window.clearTimeout(id)
          window.clearInterval(id)
        }
        this.timers = []
        for (const id of this.rafIds) window.cancelAnimationFrame(id)
        this.rafIds = []
        for (const h of this.keyHandlers) window.removeEventListener('keydown', h)
        this.keyHandlers = []

        idx += 1
        if (ok) {
          good += 1
          combo += 1
          maxCombo = Math.max(maxCombo, combo)
          this.audio.play(kind === 'perfect' ? 'perfect' : 'correct', combo - 1)
        } else {
          combo = 0
          this.audio.play('wrong')
        }
        callbacks.onHud({
          progressText: `${Math.min(idx, total)} / ${total} · ${good}개 맞힘`,
          progressPct: (idx / total) * 100,
          combo,
          feedbackText: msg || (ok ? (combo >= 3 ? `정답! ${combo}연속!` : '맞았어요!') : '아쉬워요'),
          feedbackKind: kind ?? (ok ? 'good' : 'bad'),
        })
        this.later(nextRound, waitMs)
      })
    }
    nextRound()
  }

  /** 1. 전전두엽: 숫자 거꾸로 기억하기 (5문제) */
  private runPrefrontal(
    container: HTMLElement,
    level: number,
    slow: number,
    less: number,
    callbacks: MinigameCallbacks,
  ): void {
    const len = Math.max(2, 2 + level - less)
    const stepMs = 820 * slow

    this.runRounds('prefrontal', level, 5, callbacks, (_, answer) => {
      const seq = Array.from({ length: len }, () => rnd(10))
      const want = [...seq].reverse().join('')
      let typed = ''

      container.innerHTML = `
        <div class="mg-stage">
          <p class="mg-sub">숫자가 차례로 나타나요. 잘 기억해 두세요!</p>
          <div class="mg-pips">${seq.map(() => '<span class="mg-pip"></span>').join('')}</div>
          <div class="mg-big-digit" id="mg-digit">•</div>
        </div>
      `
      const digitEl = container.querySelector<HTMLElement>('#mg-digit')!
      const pips = [...container.querySelectorAll<HTMLElement>('.mg-pip')]

      seq.forEach((n, i) => {
        this.later(() => {
          digitEl.textContent = String(n)
          digitEl.classList.add('is-pop')
          pips[i]?.classList.add('is-lit')
          this.audio.play('tick')
        }, 380 + i * stepMs)
        this.later(() => {
          digitEl.textContent = ''
          digitEl.classList.remove('is-pop')
        }, 380 + i * stepMs + stepMs * 0.72)
      })

      this.later(() => {
        container.innerHTML = `
          <div class="mg-stage">
            <p class="mg-sub">방금 본 ${len}자리 숫자를 <strong>거꾸로</strong> 입력하세요</p>
            <div class="mg-slots" id="mg-slots">
              ${Array.from({ length: len }, () => '<span class="mg-slot"></span>').join('')}
            </div>
            <div class="mg-numpad">
              ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `<button type="button" class="mg-key" data-k="${n}">${n}</button>`).join('')}
              <button type="button" class="mg-key mg-key-muted" data-k="clear">전체 지움</button>
              <button type="button" class="mg-key" data-k="0">0</button>
              <button type="button" class="mg-key mg-key-muted" data-k="back" aria-label="한 글자 지우기">⌫</button>
            </div>
          </div>
        `
        const slots = [...container.querySelectorAll<HTMLElement>('.mg-slot')]
        const syncSlots = () => {
          slots.forEach((s, idx) => {
            s.textContent = typed[idx] ?? ''
            s.classList.toggle('is-filled', idx < typed.length)
          })
        }

        const pushKey = (k: string) => {
          if (k === 'clear') {
            typed = ''
            this.audio.play('ui')
            syncSlots()
            return
          }
          if (k === 'back') {
            typed = typed.slice(0, -1)
            this.audio.play('ui')
            syncSlots()
            return
          }
          if (typed.length >= len) return
          typed += k
          this.audio.play('tick')
          syncSlots()
          if (typed.length === len) {
            const ok = typed === want
            slots.forEach(s => s.classList.add(ok ? 'is-ok' : 'is-err'))
            answer(ok, ok ? '정확히 거꾸로 맞혔어요!' : `정답은 ${want}이에요`, ok ? 720 : 1450)
          }
        }

        container.querySelector('.mg-numpad')?.addEventListener('click', e => {
          const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-k]')
          if (btn?.dataset.k) pushKey(btn.dataset.k)
        })

        this.onKey(e => {
          if (e.key >= '0' && e.key <= '9') {
            e.preventDefault()
            pushKey(e.key)
          } else if (e.key === 'Backspace') {
            e.preventDefault()
            pushKey('back')
          }
        })
      }, 380 + len * stepMs)
    })
  }

  /** 2. 운동·감각 영역: 빠르게 터치하기 (20개) */
  private runMotor(
    container: HTMLElement,
    level: number,
    slow: number,
    accent: string,
    callbacks: MinigameCallbacks,
  ): void {
    const n = level < 4 ? 4 : 5
    const total = 20
    const limitMs = Math.max(420, 1300 - 95 * (level - 1)) * slow
    let shown = 0
    let hits = 0
    let combo = 0
    let maxCombo = 0
    let activeIdx = -1
    let spawnedAt = 0
    let timeoutId = 0
    const reactionTimes: number[] = []

    container.innerHTML = `
      <div class="mg-stage">
        <div class="mg-motor-meta">
          <span id="mg-rt">반응속도 준비 중…</span>
        </div>
        <div class="mg-grid mg-grid-motor" style="--cols:${n}">
          ${Array.from({ length: n * n }, (_, i) => `<button type="button" class="mg-cell" data-i="${i}" aria-label="${i + 1}번 칸"><span class="mg-pulse-dot"></span></button>`).join('')}
        </div>
      </div>
    `
    const cells = [...container.querySelectorAll<HTMLButtonElement>('.mg-cell')]
    const rtEl = container.querySelector<HTMLElement>('#mg-rt')!

    const clearActive = () => {
      if (timeoutId) {
        window.clearTimeout(timeoutId)
        timeoutId = 0
      }
      if (activeIdx >= 0) {
        const c = cells[activeIdx]
        c.classList.remove('is-target')
        c.style.removeProperty('--target-color')
        c.style.removeProperty('--target-ms')
      }
      activeIdx = -1
    }

    const nextTarget = () => {
      if (!this.active) return
      clearActive()
      if (shown >= total) {
        const avgRt = reactionTimes.length
          ? Math.round(reactionTimes.reduce((a, b) => a + b, 0) / reactionTimes.length)
          : 0
        this.stop()
        callbacks.onFinish({
          gameId: 'motor',
          level,
          good: hits,
          total,
          accuracy01: hits / total,
          maxCombo,
          extraNote: avgRt > 0 ? `평균 반응속도 ${avgRt} ms` : undefined,
        })
        return
      }

      this.later(() => {
        const nextIdx = rnd(n * n)
        activeIdx = nextIdx
        shown += 1
        spawnedAt = performance.now()
        const cell = cells[nextIdx]
        cell.style.setProperty('--target-color', accent)
        cell.style.setProperty('--target-ms', `${Math.round(limitMs)}ms`)
        cell.classList.add('is-target')
        callbacks.onHud({
          progressText: `${shown} / ${total} · ${hits}개 명중`,
          progressPct: ((shown - 1) / total) * 100,
          combo,
          feedbackText: '',
          feedbackKind: 'neutral',
        })
        timeoutId = this.later(() => {
          combo = 0
          this.audio.play('wrong')
          callbacks.onHud({
            progressText: `${shown} / ${total} · ${hits}개 명중`,
            progressPct: (shown / total) * 100,
            combo,
            feedbackText: '사라졌어요!',
            feedbackKind: 'bad',
          })
          nextTarget()
        }, limitMs)
      }, 160 + rnd(320))
    }

    const tapCell = (idx: number) => {
      if (!this.active || activeIdx < 0) return
      const isHit = idx === activeIdx
      const cell = cells[idx]
      if (isHit) {
        const rt = Math.max(40, Math.round(performance.now() - spawnedAt))
        reactionTimes.push(rt)
        hits += 1
        combo += 1
        maxCombo = Math.max(maxCombo, combo)
        rtEl.textContent = `방금 반응: ${rt} ms`
        cell.classList.add('is-hit')
        this.later(() => cell.classList.remove('is-hit'), 200)
        this.audio.play(rt < limitMs * 0.45 ? 'perfect' : 'correct', combo - 1)
        callbacks.onHud({
          progressText: `${shown} / ${total} · ${hits}개 명중`,
          progressPct: (shown / total) * 100,
          combo,
          feedbackText: rt < limitMs * 0.45 ? `번개 터치! ${rt}ms` : `${rt}ms`,
          feedbackKind: rt < limitMs * 0.45 ? 'perfect' : 'good',
        })
      } else {
        combo = 0
        cell.classList.add('is-miss')
        this.later(() => cell.classList.remove('is-miss'), 220)
        this.audio.play('wrong')
        callbacks.onHud({
          progressText: `${shown} / ${total} · ${hits}개 명중`,
          progressPct: (shown / total) * 100,
          combo,
          feedbackText: '다른 칸을 눌렀어요',
          feedbackKind: 'bad',
        })
      }
      nextTarget()
    }

    cells.forEach((btn, idx) => {
      btn.addEventListener('pointerdown', e => {
        e.preventDefault()
        tapCell(idx)
      })
      btn.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          tapCell(idx)
        }
      })
    })

    nextTarget()
  }

  /** 3. 두정엽: 도형 돌려보기 (10문제) */
  private runParietal(
    container: HTMLElement,
    level: number,
    slow: number,
    accent: string,
    callbacks: MinigameCallbacks,
  ): void {
    const turns = level < 4 ? 4 : 8
    const limitSec = Math.max(4, Math.round((16 - level) * slow))

    this.runRounds('parietal', level, 10, callbacks, (_, answer) => {
      const shape = POLYOMINOES[rnd(POLYOMINOES.length)]
      const baseAngle = (rnd(4) * Math.PI) / 2
      const rightIdx = rnd(4)
      const angles = shuffle(Array.from({ length: turns }, (_, i) => i).filter(i => i > 0)).concat(0)

      container.innerHTML = `
        <div class="mg-stage">
          <div class="mg-timer-track"><div class="mg-timer-fill" style="--dur:${limitSec}s"></div></div>
          <div class="mg-shape-ref">
            <canvas id="mg-ref-canvas" width="220" height="220"></canvas>
          </div>
          <p class="mg-sub">거울 반전 없이 <strong>돌리기만</strong> 한 모양은? (${limitSec}초)</p>
          <div class="mg-pick-grid">
            ${[0, 1, 2, 3]
              .map(
                i =>
                  `<button type="button" class="mg-pick-btn" data-i="${i}" aria-label="${i + 1}번 보기"><span class="mg-keycap">${i + 1}</span><canvas width="180" height="180"></canvas></button>`,
              )
              .join('')}
          </div>
        </div>
      `
      const refCanvas = container.querySelector<HTMLCanvasElement>('#mg-ref-canvas')!
      drawPolyomino(refCanvas, shape, baseAngle, false, accent)

      const buttons = [...container.querySelectorAll<HTMLButtonElement>('.mg-pick-btn')]
      const choose = (i: number) => {
        buttons[rightIdx].classList.add('is-right')
        if (i !== rightIdx) buttons[i].classList.add('is-wrong')
        answer(i === rightIdx, i === rightIdx ? '회전 일치!' : '다른 3개는 거울로 뒤집혔어요')
      }

      buttons.forEach((btn, i) => {
        const k = i === rightIdx ? 0 : i < rightIdx ? i + 1 : i
        const canvas = btn.querySelector('canvas')!
        drawPolyomino(
          canvas,
          shape,
          baseAngle + (angles[k] * Math.PI * 2) / turns,
          i !== rightIdx,
          accent,
        )
        btn.addEventListener('click', () => choose(i))
      })

      this.onKey(e => {
        if (e.key >= '1' && e.key <= '4') {
          e.preventDefault()
          choose(Number(e.key) - 1)
        }
      })

      this.later(() => {
        buttons[rightIdx].classList.add('is-right')
        answer(false, '시간이 지났어요')
      }, limitSec * 1000)
    })
  }

  /** 4. 두정엽: 동시에 보기 (UFOV 분할주의 · 10문제) */
  private runSpeed(
    container: HTMLElement,
    level: number,
    slow: number,
    callbacks: MinigameCallbacks,
  ): void {
    const baseMs = [800, 620, 480, 370, 280, 210, 160, 120, 90, 60][level - 1] ?? 200
    const flashMs = Math.max(55, Math.round(baseMs * slow))
    const noiseCount = Math.min(7, level - 1)
    const posStyle = (i: number) => {
      const a = (i * Math.PI) / 4
      return `left:${(50 + 39 * Math.sin(a)).toFixed(1)}%;top:${(50 - 39 * Math.cos(a)).toFixed(1)}%`
    }

    this.runRounds('speed', level, 10, callbacks, (_, answer) => {
      const midShape = rnd(2) // 0: ●, 1: ■
      const starPos = rnd(8)
      const distractors = shuffle([0, 1, 2, 3, 4, 5, 6, 7].filter(i => i !== starPos)).slice(
        0,
        noiseCount,
      )

      container.innerHTML = `
        <div class="mg-stage">
          <p class="mg-sub" id="mg-ufov-prompt">가운데 십자(+)를 보며 집중하세요…</p>
          <div class="mg-ufov" id="mg-ufov">
            <span class="mg-ufov-fix" style="left:50%;top:50%">+</span>
          </div>
        </div>
      `
      const field = container.querySelector<HTMLElement>('#mg-ufov')!
      const prompt = container.querySelector<HTMLElement>('#mg-ufov-prompt')!

      this.later(() => {
        this.audio.play('tick')
        field.innerHTML = `
          <span class="mg-ufov-mid" style="left:50%;top:50%">${midShape ? '■' : '●'}</span>
          <span class="mg-ufov-star" style="${posStyle(starPos)}">★</span>
          ${distractors.map(i => `<span class="mg-ufov-dot" style="${posStyle(i)}">△</span>`).join('')}
        `
        this.later(() => {
          field.innerHTML = `
            <span class="mg-ufov-mask" style="left:50%;top:50%">▒</span>
            ${[0, 1, 2, 3, 4, 5, 6, 7].map(i => `<span class="mg-ufov-mask" style="${posStyle(i)}">▒</span>`).join('')}
          `
          this.later(() => {
            prompt.textContent = '1단계: 가운데 모양은 무엇이었나요?'
            field.innerHTML = `
              <div class="mg-ufov-midq">
                <button type="button" data-m="0" aria-label="동그라미">●</button>
                <button type="button" data-m="1" aria-label="네모">■</button>
              </div>
            `
            field.querySelectorAll<HTMLButtonElement>('[data-m]').forEach(btn => {
              btn.addEventListener('click', () => {
                const pickedMid = Number(btn.dataset.m)
                this.audio.play('ui')
                prompt.textContent = '2단계: 별(★)은 어느 방향에 있었나요?'
                field.innerHTML = [0, 1, 2, 3, 4, 5, 6, 7]
                  .map(
                    i =>
                      `<button type="button" class="mg-ufov-loc" data-l="${i}" aria-label="${COMPASS_LABELS[i]}" style="${posStyle(i)}">${i + 1}</button>`,
                  )
                  .join('')
                const locBtns = [...field.querySelectorAll<HTMLButtonElement>('.mg-ufov-loc')]
                locBtns.forEach(locBtn => {
                  locBtn.addEventListener('click', () => {
                    const pickedLoc = Number(locBtn.dataset.l)
                    locBtns[starPos].textContent = '★'
                    locBtns[starPos].classList.add('is-right')
                    if (pickedLoc !== starPos) locBtn.classList.add('is-wrong')
                    const midOk = pickedMid === midShape
                    const locOk = pickedLoc === starPos
                    const msg =
                      midOk && locOk
                        ? '가운데 모양과 별 위치 모두 정확해요!'
                        : midOk
                          ? '가운데 모양은 맞았지만 별 위치가 달라요'
                          : locOk
                            ? '별 위치는 맞았지만 가운데 모양이 달라요'
                            : '두 가지 모두 조금 달랐어요'
                    answer(midOk && locOk, msg, 950)
                  })
                })
              })
            })
          }, 210)
        }, flashMs)
      }, 780)
    })
  }

  /** 5. 후두엽: 다른 색 찾기 (10문제) */
  private runOccipital(
    container: HTMLElement,
    level: number,
    slow: number,
    callbacks: MinigameCallbacks,
  ): void {
    const n = Math.min(6, 2 + Math.ceil(level / 2))
    const diff = Math.max(3, 21 - 2 * level)
    const limitMs = Math.round(8000 * slow)

    this.runRounds('occipital', level, 10, callbacks, (_, answer) => {
      const oddIdx = rnd(n * n)
      const hue = rnd(360)
      const dir = Math.random() < 0.5 ? 1 : -1
      const baseLight = 49
      const oddLight = Math.min(82, Math.max(22, baseLight + dir * diff))

      container.innerHTML = `
        <div class="mg-stage">
          <div class="mg-timer-track"><div class="mg-timer-fill" style="--dur:${(limitMs / 1000).toFixed(2)}s"></div></div>
          <p class="mg-sub">밝기가 살짝 다른 한 칸을 찾으세요</p>
          <div class="mg-grid mg-grid-color" style="--cols:${n}">
            ${Array.from(
              { length: n * n },
              (_, i) =>
                `<button type="button" class="mg-swatch" data-i="${i}" aria-label="${i + 1}번 색 칸" style="background:hsl(${hue} 64% ${i === oddIdx ? oddLight : baseLight}%)"></button>`,
            ).join('')}
          </div>
        </div>
      `
      const cells = [...container.querySelectorAll<HTMLButtonElement>('.mg-swatch')]
      const reveal = () => cells[oddIdx].classList.add('is-odd-reveal')

      cells.forEach((btn, i) => {
        btn.addEventListener('click', () => {
          reveal()
          answer(i === oddIdx, i === oddIdx ? '날카로운 시야!' : '표시된 칸이 다른 색이었어요')
        })
      })

      this.later(() => {
        reveal()
        answer(false, '시간이 지났어요')
      }, limitMs)
    })
  }

  /** 6. 측두엽: 단어 기억하기 */
  private runTemporal(
    container: HTMLElement,
    level: number,
    slow: number,
    less: number,
    callbacks: MinigameCallbacks,
  ): void {
    const count = Math.max(3, 5 + level - less * 2)
    const pool = shuffle(WORD_BANK)
    const targets = pool.slice(0, count)
    const targetSet = new Set(targets)
    const mixed = shuffle(pool.slice(0, count * 2))
    const totalSec = Math.max(5, Math.round(count * 1.35 * slow))
    let remain = totalSec

    const openRecall = () => {
      for (const id of this.timers) {
        window.clearTimeout(id)
        window.clearInterval(id)
      }
      this.timers = []
      const picked = new Set<string>()
      callbacks.onHud({
        progressText: `선택: 0 / ${count}개`,
        progressPct: 50,
        combo: 0,
        feedbackText: `방금 본 단어 ${count}개를 골라주세요`,
        feedbackKind: 'neutral',
      })

      container.innerHTML = `
        <div class="mg-stage">
          <p class="mg-sub">방금 보았던 단어 <strong>${count}개</strong>를 선택하세요 (오답은 감점)</p>
          <div class="mg-words">
            ${mixed.map(w => `<button type="button" class="mg-word-btn" data-w="${w}" aria-pressed="false">${w}</button>`).join('')}
          </div>
          <button type="button" class="btn-solid mg-submit" id="mg-word-ok">선택 완료 (0 / ${count})</button>
        </div>
      `
      const submitBtn = container.querySelector<HTMLButtonElement>('#mg-word-ok')!
      const updatePickCount = () => {
        submitBtn.textContent = `선택 완료 (${picked.size} / ${count})`
        callbacks.onHud({
          progressText: `선택: ${picked.size} / ${count}개`,
          progressPct: 50 + Math.min(50, (picked.size / count) * 50),
          combo: 0,
          feedbackText: '',
          feedbackKind: 'neutral',
        })
      }

      container.querySelectorAll<HTMLButtonElement>('.mg-word-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          const w = btn.dataset.w!
          if (picked.has(w)) {
            picked.delete(w)
            btn.setAttribute('aria-pressed', 'false')
          } else {
            picked.add(w)
            btn.setAttribute('aria-pressed', 'true')
          }
          this.audio.play('ui')
          updatePickCount()
        })
      })

      submitBtn.addEventListener('click', () => {
        let hits = 0
        let falseAlarms = 0
        for (const w of picked) {
          if (targetSet.has(w)) hits += 1
          else falseAlarms += 1
        }
        const net = Math.max(0, hits - falseAlarms)
        const acc = net / count
        this.stop()
        callbacks.onFinish({
          gameId: 'temporal',
          level,
          good: net,
          total: count,
          accuracy01: acc,
          maxCombo: hits,
          extraNote: `맞힌 단어 ${hits}개 · 오답 ${falseAlarms}개`,
        })
      })
    }

    callbacks.onHud({
      progressText: `암기 시간 ${remain}초`,
      progressPct: 0,
      combo: 0,
      feedbackText: `단어 ${count}개를 눈으로 그려보며 외우세요`,
      feedbackKind: 'neutral',
    })

    container.innerHTML = `
      <div class="mg-stage">
        <div class="mg-timer-track"><div class="mg-timer-fill" style="--dur:${totalSec}s"></div></div>
        <p class="mg-sub">아래 <strong>${count}개 단어</strong>를 기억해 두세요 (<span id="mg-word-sec">${remain}</span>초)</p>
        <div class="mg-words">
          ${targets.map(w => `<span class="mg-word-card">${w}</span>`).join('')}
        </div>
        <button type="button" class="btn-ghost mg-skip" id="mg-word-ready">다 외웠어요 · 바로 고르기</button>
      </div>
    `
    const secEl = container.querySelector<HTMLElement>('#mg-word-sec')!
    container.querySelector('#mg-word-ready')?.addEventListener('click', () => {
      this.audio.play('ui')
      openRecall()
    })

    this.every(() => {
      remain -= 1
      secEl.textContent = String(Math.max(0, remain))
      callbacks.onHud({
        progressText: `암기 시간 ${Math.max(0, remain)}초`,
        progressPct: ((totalSec - remain) / totalSec) * 50,
        combo: 0,
        feedbackText: '',
        feedbackKind: 'neutral',
      })
      if (remain <= 0) openRecall()
    }, 1000)
  }

  /** 7. 소뇌: 타이밍 맞추기 (10회) */
  private runCerebellum(
    container: HTMLElement,
    level: number,
    slow: number,
    callbacks: MinigameCallbacks,
  ): void {
    const zonePct = Math.max(6.2, 15.5 - 0.85 * level)
    const speed = (0.42 + 0.09 * level) / slow

    this.runRounds('cerebellum', level, 10, callbacks, (_, answer) => {
      container.innerHTML = `
        <div class="mg-stage">
          <p class="mg-sub">바늘이 <strong>빛나는 구간</strong> 안에 들어오는 순간 멈추세요!</p>
          <div class="mg-timing-bar" id="mg-tbar">
            <div class="mg-timing-zone" style="left:${50 - zonePct / 2}%;width:${zonePct}%">
              <div class="mg-timing-bullseye"></div>
            </div>
            <div class="mg-timing-needle" id="mg-needle"></div>
          </div>
          <button type="button" class="btn-solid mg-stop-btn" id="mg-hit">멈춰! (Space)</button>
        </div>
      `
      const needle = container.querySelector<HTMLElement>('#mg-needle')!
      const hitBtn = container.querySelector<HTMLButtonElement>('#mg-hit')!
      const t0 = performance.now() - Math.random() * 550
      let pos = 0
      let running = true

      const tickNeedle = (now: number) => {
        if (!running || !needle.isConnected) return
        const phase = (((now - t0) / 1000) * speed) % 2
        pos = phase < 1 ? phase : 2 - phase
        needle.style.left = `${(pos * 100).toFixed(2)}%`
        this.raf(tickNeedle)
      }
      this.raf(tickNeedle)

      const fire = () => {
        if (!running) return
        running = false
        const offsetPct = Math.abs(pos - 0.5) * 100
        const ok = offsetPct <= zonePct / 2 + 0.7
        const perfect = offsetPct <= Math.max(1.4, zonePct * 0.18)
        needle.classList.add(perfect ? 'is-perfect' : ok ? 'is-ok' : 'is-err')
        const msg = perfect
          ? '정중앙 완벽한 타이밍!'
          : ok
            ? '정확하게 멈췄어요!'
            : pos < 0.5
              ? '조금 왼쪽이었어요'
              : '조금 오른쪽이었어요'
        answer(ok, msg, 760, perfect ? 'perfect' : ok ? 'good' : 'bad')
      }

      hitBtn.addEventListener('pointerdown', e => {
        e.preventDefault()
        fire()
      })
      hitBtn.addEventListener('click', fire)
      this.onKey(e => {
        if (e.code === 'Space' || e.code === 'Enter') {
          e.preventDefault()
          fire()
        }
      })
    })
  }

  /** 8. 해마: 위치 기억하기 (5문제) */
  private runHippocampus(
    container: HTMLElement,
    level: number,
    slow: number,
    less: number,
    accent: string,
    callbacks: MinigameCallbacks,
  ): void {
    const k = Math.max(2, 2 + level - less)
    const n = level < 4 ? 4 : level < 8 ? 5 : 6
    const targetCount = Math.min(n * n - 1, k)

    this.runRounds('hippocampus', level, 5, callbacks, (_, answer) => {
      const targets = new Set(
        shuffle(Array.from({ length: n * n }, (_, i) => i)).slice(0, targetCount),
      )
      let found = 0
      let inputOpen = false

      container.innerHTML = `
        <div class="mg-stage">
          <p class="mg-sub" id="mg-hippo-msg">반짝이는 ${targetCount}칸의 위치를 기억하세요…</p>
          <div class="mg-grid mg-grid-hippo" style="--cols:${n};--tile-accent:${accent}">
            ${Array.from({ length: n * n }, (_, i) => `<button type="button" class="mg-cell mg-hippo-cell" data-i="${i}" aria-label="${i + 1}번 위치"></button>`).join('')}
          </div>
        </div>
      `
      const msgEl = container.querySelector<HTMLElement>('#mg-hippo-msg')!
      const cells = [...container.querySelectorAll<HTMLButtonElement>('.mg-hippo-cell')]

      this.later(() => {
        this.audio.play('tick')
        targets.forEach(idx => cells[idx].classList.add('is-lit'))
      }, 360)

      this.later(() => {
        cells.forEach(c => c.classList.remove('is-lit'))
        inputOpen = true
        msgEl.textContent = `기억한 칸 ${targetCount}곳을 모두 누르세요 (남은 칸: ${targetCount})`
      }, 360 + (980 + targetCount * 210) * slow)

      cells.forEach((btn, idx) => {
        btn.addEventListener('click', () => {
          if (!inputOpen || btn.classList.contains('is-found')) return
          if (targets.has(idx)) {
            btn.classList.add('is-found')
            found += 1
            this.audio.play('tick')
            const left = targetCount - found
            msgEl.textContent = left > 0 ? `좋아요! 남은 칸: ${left}` : '모두 찾았어요!'
            if (found === targetCount) {
              inputOpen = false
              answer(true, '모든 위치를 완벽히 기억했어요!', 800, 'perfect')
            }
          } else {
            inputOpen = false
            btn.classList.add('is-wrong')
            targets.forEach(tIdx => cells[tIdx].classList.add('is-lit'))
            answer(false, '빛났던 칸을 다시 확인해 보세요', 1350, 'bad')
          }
        })
      })
    })
  }
}
