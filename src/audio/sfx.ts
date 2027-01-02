import { blendLoop, captureTail } from './loop'
// Web Audio mixes streamed-in scores, synthesised effects and fallback patterns.
export type Sfx =
  | 'click'
  | 'hit'
  | 'crit'
  | 'hurt'
  | 'miss'
  | 'die'
  | 'pickup'
  | 'coin'
  | 'chest'
  | 'levelup'
  | 'stairs'
  | 'craft'
  | 'block'
  | 'socket'
  | 'learn'
  | 'fire'
  | 'lightning'
  | 'slash'
  | 'pierce'
  | 'thorns'
  | 'heal'
  | 'door'
  | 'death'
  | 'clear'
  | 'equip'
  | 'hammer'
  | 'leafStep'
  | 'stoneStep'
  | 'camp'
  | 'passage'
  | 'warn'

export type MusicMode = 'off' | 'title' | 'village' | 'forest' | 'mine' | 'boss'
export const defaultLevels = { music: 65, effects: 90, ambience: 45 }
export type Channel = keyof typeof defaultLevels

export function readLevels(raw: string | null): typeof defaultLevels {
  const levels = { ...defaultLevels }
  try {
    const saved = JSON.parse(raw ?? '{}')
    for (const key of Object.keys(levels) as Channel[]) {
      if (Number.isFinite(saved?.[key])) levels[key] = Math.round(Math.max(0, Math.min(100, saved[key])))
    }
  } catch { /* Leave malformed settings at the defaults. */ }
  return levels
}

interface ToneSpec {
  freq: number
  to?: number
  type?: OscillatorType
  dur?: number
  vol?: number
  delay?: number
}

interface NoiseSpec {
  dur: number
  vol: number
  filter: number
  filterTo?: number
  attack?: number
  delay?: number
}

type Recipe = { tones?: ToneSpec[]; noise?: NoiseSpec[] }

const RECIPES: Record<Sfx, Recipe> = {
  click: {
    noise: [{ dur: .024, vol: .085, filter: 2600, filterTo: 950 }],
    tones: [
      { freq: 820, to: 610, type: 'triangle', dur: .055, vol: .16 },
      { freq: 1230, type: 'sine', dur: .085, vol: .045, delay: .009 },
    ],
  },
  hit: { noise: [{ dur: 0.07, vol: 0.32, filter: 1800 }], tones: [{ freq: 150, to: 70, type: 'square', dur: 0.08, vol: 0.2 }] },
  crit: {
    noise: [{ dur: 0.12, vol: 0.45, filter: 2600 }],
    tones: [
      { freq: 220, to: 80, type: 'sawtooth', dur: 0.14, vol: 0.22 },
      { freq: 880, type: 'triangle', dur: 0.07, vol: 0.16, delay: 0.02 },
    ],
  },
  hurt: {
    noise: [{ dur: 0.08, vol: 0.22, filter: 900 }],
    tones: [{ freq: 130, to: 60, type: 'sawtooth', dur: 0.16, vol: 0.3 }],
  },
  miss: { noise: [{ dur: 0.09, vol: 0.16, filter: 4200, filterTo: 1600 }] },
  die: {
    noise: [{ dur: 0.15, vol: 0.25, filter: 1200 }],
    tones: [{ freq: 300, to: 60, type: 'square', dur: 0.25, vol: 0.18 }],
  },
  pickup: { tones: [{ freq: 660, type: 'sine', dur: 0.06, vol: 0.18 }, { freq: 990, type: 'sine', dur: 0.09, vol: 0.18, delay: 0.06 }] },
  coin: { tones: [{ freq: 1320, type: 'square', dur: 0.05, vol: 0.09 }, { freq: 1760, type: 'square', dur: 0.1, vol: 0.09, delay: 0.05 }] },
  chest: { tones: [392, 523, 659, 784].map((freq, i) => ({ freq, type: 'triangle' as const, dur: 0.12, vol: 0.16, delay: i * 0.07 })) },
  levelup: { tones: [523, 659, 784, 1047].map((freq, i) => ({ freq, type: 'triangle' as const, dur: 0.14, vol: 0.2, delay: i * 0.08 })) },
  stairs: {
    noise: [{ dur: 0.16, vol: 0.14, filter: 600 }],
    tones: [{ freq: 220, to: 110, type: 'triangle', dur: 0.22, vol: 0.18 }],
  },
  craft: {
    tones: [
      { freq: 1200, type: 'triangle', dur: 0.05, vol: 0.24 },
      { freq: 1800, type: 'triangle', dur: 0.04, vol: 0.16, delay: 0.03 },
      { freq: 900, type: 'triangle', dur: 0.14, vol: 0.2, delay: 0.13 },
    ],
  },
  block: {
    noise: [{ dur: 0.085, vol: 0.18, filter: 2300 }],
    tones: [
      { freq: 355, to: 280, type: 'triangle', dur: 0.12, vol: 0.16 },
      { freq: 1370, type: 'sine', dur: 0.18, vol: 0.055 },
    ],
  },
  socket: { tones: [{ freq: 700, type: 'square', dur: 0.03, vol: 0.1 }, { freq: 1050, type: 'square', dur: 0.05, vol: 0.1, delay: 0.04 }] },
  learn: { tones: [784, 988, 1175, 1568].map((freq, i) => ({ freq, type: 'sine' as const, dur: 0.16, vol: 0.16, delay: i * 0.07 })) },
  fire: {
    noise: [{ dur: 0.38, vol: 0.42, filter: 2400, filterTo: 300 }],
    tones: [{ freq: 90, to: 40, type: 'sine', dur: 0.32, vol: 0.4 }],
  },
  lightning: {
    noise: [{ dur: 0.18, vol: 0.45, filter: 5200, filterTo: 2400 }],
    tones: [{ freq: 1800, to: 300, type: 'sawtooth', dur: 0.12, vol: 0.16 }],
  },
  slash: { noise: [{ dur: 0.12, vol: 0.32, filter: 2600, filterTo: 600 }] },
  pierce: {
    noise: [{ dur: 0.08, vol: 0.22, filter: 4800 }],
    tones: [{ freq: 900, to: 180, type: 'square', dur: 0.1, vol: 0.14 }],
  },
  thorns: {
    noise: [{ dur: 0.22, vol: 0.2, filter: 800 }],
    tones: [{ freq: 200, to: 330, type: 'triangle', dur: 0.18, vol: 0.18 }],
  },
  heal: { tones: [{ freq: 440, to: 880, type: 'sine', dur: 0.3, vol: 0.16 }] },
  hammer: {
    noise: [{ dur:.09, vol:.2, filter:3900, filterTo:420 }],
    tones: [{ freq:174, to:86, dur:.12, vol:.19 }, { freq:1280, to:1200, dur:.24, vol:.063 }],
  },
  equip: {
    noise: [{ dur:.11, vol:.1, filter:1600, filterTo:470 }, { delay:.1, dur:.08, vol:.13, filter:3100, filterTo:920 }],
    tones: [{ freq:840, to:1140, delay:.1, dur:.16, vol:.06 }],
  },
  leafStep: {
    noise: [{ dur: .17, vol: .105, filter: 1250, filterTo: 190 },
      { dur: .095, vol: .04, filter: 3100, filterTo: 800, delay: .042 }],
  },
  stoneStep: {
    noise: [{ dur: .1, vol: .14, filter: 1950, filterTo: 320 },
      { dur: .13, vol: .04, filter: 1100, filterTo: 270, delay: .09 }],
    tones: [{ freq: 157, to: 66, type: 'sine', dur: .09, vol: .13 }],
  },
  camp: {
    noise: [{ dur: .85, vol: .13, filter: 980, filterTo: 180, attack: .12 },
      ...[.09, .23, .29, .56].map(delay => ({ delay, dur: .065, vol: .08, filter: 3400, filterTo: 590 }))],
  },
  passage: {
    noise: [{ dur: .72, vol: .14, filter: 1150, filterTo: 110, attack: .22 }],
  },
  door: {
    noise: [{ dur: .7, vol: .32, filter: 380, filterTo: 70 }, { delay: .4, dur: .5, vol: .23, filter: 840, filterTo: 90 }],
    tones: [{ freq: 70, to: 40, type: 'sine', dur: 0.36, vol: 0.55 }],
  },
  death: {
    tones: [440, 415, 392, 330].map((freq, i) => ({ freq, type: 'sawtooth' as const, dur: 0.3, vol: 0.14, delay: i * 0.18 })),
    noise: [{ dur: 0.6, vol: 0.12, filter: 400 }],
  },
  clear: { tones: [523, 659, 784, 1047, 1319].map((freq, i) => ({ freq, type: 'triangle' as const, dur: 0.18, vol: 0.18, delay: i * 0.09 })) },
  warn: { tones: [{ freq: 110, type: 'square', dur: 0.12, vol: 0.22 }, { freq: 110, type: 'square', dur: 0.12, vol: 0.22, delay: 0.16 }] },
}

// Sixteen-step loops of semitone offsets from the base note; null is a rest.
interface Pattern {
  bpm: number
  base: number
  lead: (number | null)[]
  leadType: OscillatorType
  leadVol: number
  leadDur: number
  bass: (number | null)[]
  bassType: OscillatorType
  bassVol: number
}

const PATTERNS: Record<Exclude<MusicMode, 'off'>, Pattern> = {
  title: {
    bpm: 52, base: 293.66,
    lead: [0, null, 7, null, null, 10, 14, null, 12, null, null, 5, 7, null, null, null],
    leadType: 'sine', leadVol: 0.13, leadDur: 3.8,
    bass: [-12, null, null, null, null, null, -17, null, -14, null, null, null, -19, null, null, null],
    bassType: 'triangle', bassVol: 0.09,
  },
  mine: {
    bpm: 66, base: 196,
    lead: [null, 7, null, null, 8, null, 3, null, null, null, 0, null, 7, null, -2, null],
    leadType: 'sine', leadVol: 0.105, leadDur: 2.2,
    bass: [-12, null, null, -12, null, null, -9, null, -17, null, null, null, -14, null, null, null],
    bassType: 'triangle', bassVol: 0.14,
  },
  village: {
    bpm: 76,
    base: 261.63,
    lead: [0, 4, 7, null, 9, 7, 4, null, 12, 9, 7, null, 4, 2, 0, null],
    leadType: 'triangle',
    leadVol: 0.09,
    leadDur: 0.9,
    bass: [-24, null, null, null, -24, null, null, null, -17, null, null, null, -19, null, null, null],
    bassType: 'sine',
    bassVol: 0.16,
  },
  forest: {
    bpm: 58,
    base: 220,
    lead: [0, null, null, 3, null, null, 7, null, null, null, 5, null, null, 3, null, null],
    leadType: 'triangle',
    leadVol: 0.07,
    leadDur: 1.4,
    bass: [-24, null, null, null, null, null, null, null, -24, null, null, null, -26, null, null, null],
    bassType: 'sine',
    bassVol: 0.18,
  },
  boss: {
    bpm: 138,
    base: 220,
    lead: [12, null, null, 12, null, 13, null, null, 12, null, null, 12, null, 15, 13, null],
    leadType: 'square',
    leadVol: 0.035,
    leadDur: 0.5,
    bass: [-24, -24, -24, -24, -23, -23, -24, -24, -24, -24, -24, -24, -22, -22, -23, -23],
    bassType: 'sawtooth',
    bassVol: 0.1,
  },
}

const semitone = (base: number, offset: number): number => base * Math.pow(2, offset / 12)

export class AudioEngine {
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private levels = { ...defaultLevels }
  private buses: Record<Channel, GainNode> | null = null
  private musicBus: GainNode | null = null
  private ambience: GainNode | null = null
  private hidden = false
  private noiseBuffer: AudioBuffer | null = null
  private timer: number | null = null
  private step = 0
  private track: string = 'title'
  private phase = 0
  private ended?: () => void
  private originalTail?: Float32Array[]
  private startedAt = 0
  private envelope?: GainNode
  private player?: AudioBufferSourceNode
  private loading?: AbortController
  private terrain: 'forest' | 'mine' = 'forest'
  private nextWind = 0
  private nextDetail = 0
  private nextRumble = 0
  private mode: MusicMode = 'title'
  private muted = false

  private resume(ctx: AudioContext): void {
    // Safari also reports "interrupted" after screen lock or another audio session.
    if (this.hidden || this.muted || ctx.state === 'running' || ctx.state === 'closed') return
    void ctx.resume().catch(() => { /* A fresh user gesture can retry. */ })
  }

  // Call synchronously from a user gesture, including the first touchend.
  unlock(): void {
    if (this.hidden || this.muted) return
    if (this.ctx && this.ctx.state !== 'closed') {
      this.resume(this.ctx)
      return
    }
    if (this.timer !== null) window.clearInterval(this.timer)
    this.timer = null
    this.nextWind = this.nextDetail = this.nextRumble = 0
    try {
      const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession
      if (session) session.type = 'playback'
    } catch { /* Unsupported or restricted by the browser. */ }
    try {
      const Context = window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!Context) return
      const ctx = new Context()
      this.ctx = ctx
      this.resume(ctx)
      this.master = ctx.createGain()
      this.master.gain.value = this.muted || this.hidden ? 0 : 0.6
      this.master.connect(ctx.destination)
      const bus = (channel: Channel) => {
        const gain = ctx.createGain()
        gain.gain.value = this.levels[channel] / 100
        gain.connect(this.master!)
        return gain
      }
      this.buses = { music: bus('music'), effects: bus('effects'), ambience: bus('ambience') }
      const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
      const data = buffer.getChannelData(0)
      let seed = 22222
      for (let i = 0; i < data.length; i++) {
        seed = (seed * 1103515245 + 12345) & 0x7fffffff
        data[i] = ((seed >>> 16) / 32768) * 2 - 1
      }
      this.noiseBuffer = buffer
      if (this.mode !== 'off') this.schedule()
    } catch {
      this.ctx = null
    }
  }

  setLevels(levels: typeof defaultLevels): void {
    this.levels = { ...levels }
    if (!this.buses || !this.ctx) return
    for (const key of Object.keys(levels) as Channel[]) {
      this.buses[key].gain.setTargetAtTime(levels[key] / 100, this.ctx.currentTime, 0.018)
    }
  }

  setHidden(hidden: boolean): void {
    this.hidden = hidden
    this.setMuted(this.muted)
    if (!hidden && this.ctx) this.resume(this.ctx)
  }

  isMuted(): boolean {
    return this.muted
  }

  setMuted(muted: boolean): void {
    this.muted = muted
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(muted || this.hidden ? 0 : 0.6, this.ctx.currentTime, 0.02)
  }

  play(name: Sfx, delayMs = 0): void {
    const ctx = this.ctx
    const master = this.buses?.effects
    if (!ctx || !master || this.muted || this.hidden) return
    const recipe = RECIPES[name]
    const delay = delayMs / 1000
    for (const tone of recipe.tones ?? []) this.tone(ctx, master, { ...tone, delay: delay + (tone.delay ?? 0) })
    for (const noise of recipe.noise ?? []) this.burst(ctx, master, { ...noise, delay: delay + (noise.delay ?? 0) })
  }

  music(mode: MusicMode, terrain: 'forest' | 'mine' = 'forest', track: string = mode, phase = 0, ended?: () => void): void {
    if (track === this.track && mode === this.mode && (mode !== 'boss' || this.terrain === terrain)) {
      if (phase > this.phase) {
        this.phase = phase
        const buffer = this.player?.buffer
        if (buffer && this.ctx && this.musicBus) {
          const loop = this.player!.loopStart
          const elapsed = this.ctx.currentTime - this.startedAt
          const position = elapsed < buffer.duration ? elapsed :
            loop + (elapsed - buffer.duration) % (buffer.duration - loop)
          // Keep a naturally reached climax, but rebuild its matching loop seam.
          const offset = Math.max(position, this.phaseOffset(buffer))
          this.startScore(this.ctx, this.musicBus, buffer, offset > buffer.duration - 3 ? this.phaseOffset(buffer) : offset)
        }
      }
      return
    }
    this.phase = phase
    this.ended = ended
    this.originalTail = undefined
    this.track = track
    this.loading?.abort()
    this.loading = undefined
    if (this.player) this.player.stop(this.player.context.currentTime + .85)
    this.player = undefined
    this.terrain = terrain
    this.nextWind = this.nextDetail = this.nextRumble = 0
    this.mode = mode
    this.step = 0
    if (this.timer !== null) {
      window.clearInterval(this.timer)
      this.timer = null
    }
    // Only the outgoing scene fades. The effects bus stays live through transitions.
    for (const bus of [this.musicBus, this.ambience]) {
      if (!bus || !this.ctx) continue
      bus.gain.setTargetAtTime(0, this.ctx.currentTime, 0.13)
      window.setTimeout(() => bus.disconnect(), 850)
    }
    this.musicBus = this.ambience = null
    if (mode !== 'off') this.schedule()
  }

  private phaseOffset(buffer: AudioBuffer) {
    return buffer.duration * [0, .5, .75][this.phase]
  }

  private startScore(ctx: AudioContext, bus: GainNode, buffer: AudioBuffer, offset = this.phaseOffset(buffer)) {
    const now = ctx.currentTime
    if (this.player) {
      this.envelope?.gain.setTargetAtTime(0, now, .09)
      this.player.stop(now + .55)
    }
    const source = ctx.createBufferSource()
    source.loop = !this.ended
    if (source.loop) {
      this.originalTail ??= captureTail(buffer)
      source.loopStart = blendLoop(buffer, this.originalTail, this.phaseOffset(buffer))
    }
    source.buffer = buffer
    const fade = this.envelope = ctx.createGain()
    fade.gain.value = 0
    fade.gain.setTargetAtTime(.65, now, this.ended ? .04 : .18)
    source.connect(fade)
    fade.connect(bus)
    source.onended = () => {
      source.disconnect()
      fade.disconnect()
      if (this.player !== source) return
      this.player = undefined
      this.ended?.()
    }
    this.startedAt = now - offset
    source.start(now, offset)
    this.player = source
  }

  private async playTrack(ctx: AudioContext, bus: GainNode) {
    if (!ctx.decodeAudioData) return
    const request = this.loading = new AbortController()
    const timeout = window.setTimeout(() => request.abort(), this.ended ? 3500 : 15000)
    try {
      const url = import.meta.env.BASE_URL + 'music/score/' + this.track + '.m4a?v=2'
      const response = await fetch(url, { signal: request.signal })
      if (!response.ok) return
      const buffer = await ctx.decodeAudioData(await response.arrayBuffer())
      if (request.signal.aborted || bus !== this.musicBus) return
      this.originalTail = undefined
      this.startScore(ctx, bus, buffer)
    } catch { /* The procedural score covers network or codec failure. */ }
    finally {
      window.clearTimeout(timeout)
      if (this.loading === request) {
        this.loading = undefined
        if (!this.player) this.ended?.()
      }
    }
  }

  private schedule(): void {
    if (!this.ctx || !this.buses || this.mode === 'off') return
    const ctx = this.ctx
    const fadeIn = (out: GainNode) => {
      const bus = ctx.createGain()
      bus.gain.value = 0
      bus.gain.setTargetAtTime(1, ctx.currentTime, 0.22)
      bus.connect(out)
      return bus
    }
    this.musicBus = fadeIn(this.buses.music)
    this.player = undefined
    void this.playTrack(ctx, this.musicBus)
    this.ambience = fadeIn(this.buses.ambience)
    const pattern = PATTERNS[this.mode]
    this.stepOnce(pattern)
    this.timer = window.setInterval(() => this.stepOnce(pattern), 15000 / pattern.bpm)
  }

  // Poll the audio clock on the existing scheduler. Weather need not follow the score.
  private environment(ctx: AudioContext): void {
    const bus = this.ambience
    if (!bus || !this.levels.ambience) return
    const now = ctx.currentTime
    const boss = this.mode === 'boss'
    const place = boss ? this.terrain : this.mode
    const mine = place === 'mine'
    const village = place === 'village'
    if (now >= this.nextWind) {
      this.nextWind = now + .62 + Math.random() * .24
      const cutoff = mine ? 210 : village ? 470 : place === 'title' ? 330 : 780
      this.burst(ctx, bus, {
        dur: 1.85, attack: .55, vol: mine ? .105 : .061,
        filter: cutoff * (.8 + Math.random() * .45), filterTo: cutoff * .48,
      })
    }
    if (boss && now >= this.nextRumble) {
      this.nextRumble = now + 3.5 + Math.random() * 2
      this.burst(ctx, bus, { dur: 2.4, attack: .34, vol: .21, filter: 148, filterTo: 45 })
    }
    if (now < this.nextDetail) return
    this.nextDetail = now + (village ? .55 : 3) + Math.random() * (village ? 1.6 : 4)
    if (village) {
      for (const delay of [0, .045 + Math.random() * .16])
        this.burst(ctx, bus, { delay, dur: .075, vol: .048, filter: 2900, filterTo: 490 })
    } else if (mine) {
      const pitch = 490 + Math.random() * 240
      for (const delay of [0, .21, .43])
        this.voice(bus, pitch, 'sine', .18, .049 / (1 + delay * 13), now + delay + .6, pitch * 1.7)
    } else if (place === 'forest' && !boss) {
      const pitch = 1610 + Math.random() * 390
      this.voice(bus, pitch, 'sine', .12, .021, now + .8, pitch * 1.28)
      this.voice(bus, pitch * 1.14, 'sine', .15, .014, now + .97, pitch * .88)
    }
  }

  private stepOnce(pattern: Pattern): void {
    const ctx = this.ctx
    const bus = this.musicBus
    if (!ctx || !bus || this.muted || this.hidden || ctx.state !== 'running') return
    this.environment(ctx)
    const i = this.step % 16
    this.step++
    if (this.loading || this.player || !this.levels.music) return
    const stepDur = 60 / pattern.bpm / 4
    const at = ctx.currentTime + 0.04
    const lead = pattern.lead[i]
    if (lead !== null) {
      this.voice(bus, semitone(pattern.base, lead), pattern.leadType, pattern.leadDur * stepDur, pattern.leadVol, at)
    }
    const bass = pattern.bass[i]
    if (bass !== null) {
      this.voice(bus, semitone(pattern.base, bass), pattern.bassType, stepDur * 1.7, pattern.bassVol, at)
    }
  }

  private tone(ctx: AudioContext, out: AudioNode, spec: ToneSpec): void {
    const start = ctx.currentTime + (spec.delay ?? 0)
    this.voice(out, spec.freq, spec.type ?? 'sine', spec.dur ?? 0.1, spec.vol ?? 0.2, start, spec.to)
  }

  private voice(out: AudioNode, freq: number, type: OscillatorType, dur: number, vol: number, at: number, to?: number): void {
    const ctx = this.ctx
    if (!ctx) return
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(freq, at)
    if (to) osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), at + dur)
    gain.gain.setValueAtTime(0.0001, at)
    gain.gain.exponentialRampToValueAtTime(vol, at + 0.008)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + dur)
    osc.connect(gain)
    gain.connect(out)
    osc.start(at)
    osc.stop(at + dur + 0.02)
  }

  private burst(ctx: AudioContext, out: AudioNode, spec: NoiseSpec): void {
    if (!this.noiseBuffer) return
    const at = ctx.currentTime + (spec.delay ?? 0)
    const source = ctx.createBufferSource()
    source.buffer = this.noiseBuffer
    source.loop = spec.dur > this.noiseBuffer.duration
    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.setValueAtTime(spec.filter, at)
    if (spec.filterTo) filter.frequency.exponentialRampToValueAtTime(Math.max(40, spec.filterTo), at + spec.dur)
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(spec.attack ? .0001 : spec.vol, at)
    if (spec.attack) gain.gain.linearRampToValueAtTime(spec.vol, at + spec.attack)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + spec.dur)
    source.connect(filter)
    filter.connect(gain)
    gain.connect(out)
    source.start(at)
    source.stop(at + spec.dur + 0.02)
  }
}
