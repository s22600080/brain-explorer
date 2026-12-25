/**
 * Web Audio mixer with harmonic synthesized SFX and calm neural ambient pad.
 * Browsers unlock AudioContext on the first user gesture.
 */
export type Sfx =
  | 'ui'
  | 'select'
  | 'xray'
  | 'tick'
  | 'correct'
  | 'perfect'
  | 'wrong'
  | 'win'
  | 'lose'

export class Audio {
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private music: GainNode | null = null
  private sfx: GainNode | null = null
  private musicTimer = 0
  private musicOn = false
  private volMusic = 0.35
  private volSfx = 0.8
  private muted = false

  private ensureContext(): AudioContext | null {
    if (this.ctx) return this.ctx
    const AudioCtx = globalThis.AudioContext || (globalThis as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AudioCtx) return null
    try {
      this.ctx = new AudioCtx()
      this.master = this.ctx.createGain()
      this.music = this.ctx.createGain()
      this.sfx = this.ctx.createGain()
      this.music.connect(this.master)
      this.sfx.connect(this.master)
      this.master.connect(this.ctx.destination)
      this.applyGains()
      return this.ctx
    } catch {
      return null
    }
  }

  unlock(): void {
    const ctx = this.ensureContext()
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().catch(() => {})
    }
  }

  setVolumes(music: number, sfx: number, muted = false): void {
    this.volMusic = Math.min(1, Math.max(0, music))
    this.volSfx = Math.min(1, Math.max(0, sfx))
    this.muted = muted
    this.applyGains()
  }

  private applyGains(): void {
    if (!this.ctx || !this.music || !this.sfx) return
    const t = this.ctx.currentTime
    this.music.gain.setTargetAtTime(this.muted ? 0 : this.volMusic * 0.42, t, 0.06)
    this.sfx.gain.setTargetAtTime(this.muted ? 0 : this.volSfx * 0.72, t, 0.04)
  }

  private tone(
    freq: number,
    endFreq: number,
    dur: number,
    type: OscillatorType,
    vol: number,
    delay = 0,
  ): void {
    const ctx = this.ctx
    if (!ctx || !this.sfx || ctx.state !== 'running' || this.muted) return
    const t = ctx.currentTime + delay
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(Math.max(20, freq), t)
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + dur)
    gain.gain.setValueAtTime(0.0001, t)
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + 0.012)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    osc.connect(gain).connect(this.sfx)
    osc.start(t)
    osc.stop(t + dur + 0.05)
  }

  play(name: Sfx, combo = 0): void {
    this.unlock()
    if (!this.ctx || this.ctx.state !== 'running' || this.muted) return
    const scaleBoost = Math.pow(1.06, Math.min(8, Math.max(0, combo)))
    switch (name) {
      case 'ui':
        this.tone(580, 640, 0.055, 'triangle', 0.16)
        break
      case 'select':
        this.tone(440, 660, 0.11, 'sine', 0.2)
        this.tone(660, 880, 0.14, 'triangle', 0.14, 0.045)
        break
      case 'xray':
        this.tone(360, 740, 0.22, 'sine', 0.14)
        this.tone(720, 1080, 0.2, 'triangle', 0.09, 0.05)
        break
      case 'tick':
        this.tone(520, 480, 0.045, 'sine', 0.13)
        break
      case 'correct':
        this.tone(587 * scaleBoost, 784 * scaleBoost, 0.11, 'triangle', 0.24)
        this.tone(880 * scaleBoost, 1175 * scaleBoost, 0.14, 'sine', 0.18, 0.05)
        break
      case 'perfect':
        this.tone(659 * scaleBoost, 880 * scaleBoost, 0.12, 'triangle', 0.24)
        this.tone(987 * scaleBoost, 1318 * scaleBoost, 0.16, 'sine', 0.2, 0.055)
        this.tone(1318 * scaleBoost, 1568 * scaleBoost, 0.2, 'sine', 0.16, 0.11)
        break
      case 'wrong':
        this.tone(240, 155, 0.2, 'triangle', 0.2)
        break
      case 'win':
        ;[523.25, 659.25, 783.99, 1046.5].forEach((f, i) =>
          this.tone(f, f * 1.01, 0.28, 'triangle', 0.22, i * 0.095),
        )
        break
      case 'lose':
        ;[392, 349.23, 293.66].forEach((f, i) =>
          this.tone(f, f * 0.985, 0.3, 'sine', 0.18, i * 0.13),
        )
        break
    }
  }

  /** Soft meditative neural pad that stays out of the way of cognitive tasks. */
  startMusic(): void {
    const ctx = this.ensureContext()
    if (!ctx || this.musicOn) return
    this.musicOn = true
    const chords = [
      [220, 277.2, 329.6],
      [196, 246.9, 293.7],
      [174.6, 220, 261.6],
      [196, 261.6, 329.6],
    ]
    let bar = 0
    const schedule = () => {
      if (!this.musicOn || !this.ctx || !this.music) return
      if (this.ctx.state === 'running' && !this.muted && this.volMusic > 0.01) {
        const t = this.ctx.currentTime + 0.06
        const chord = chords[bar % chords.length]
        for (const f of chord) {
          for (const detune of [-5, 5]) {
            const osc = this.ctx.createOscillator()
            const gain = this.ctx.createGain()
            osc.type = 'sine'
            osc.frequency.value = f / 2
            osc.detune.value = detune
            gain.gain.setValueAtTime(0.0001, t)
            gain.gain.linearRampToValueAtTime(0.042, t + 1.4)
            gain.gain.linearRampToValueAtTime(0.0001, t + 4.4)
            osc.connect(gain).connect(this.music)
            osc.start(t)
            osc.stop(t + 4.6)
          }
        }
        bar += 1
      }
      this.musicTimer = window.setTimeout(schedule, 3800)
    }
    schedule()
  }

  stopMusic(): void {
    this.musicOn = false
    clearTimeout(this.musicTimer)
  }
}
