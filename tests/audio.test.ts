import { describe, expect, it, vi, afterEach } from 'vitest'
import { AudioEngine, defaultLevels, readLevels } from '../src/audio/sfx'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('scene audio', () => {
  it('recovers malformed settings, preserves zero and bounds each channel', () => {
    expect(readLevels('{')).toEqual(defaultLevels)
    expect(readLevels('null')).toEqual(defaultLevels)
    expect(readLevels('{"music":0,"effects":120,"ambience":-1}')).toEqual({ music: 0, effects: 100, ambience: 0 })
    expect(readLevels('{"music":"75","effects":26.5}')).toEqual({ ...defaultLevels, effects: 27 })
  })

  it('keeps one music timer and independent gains through scene and visibility changes', () => {
    vi.useFakeTimers()
    vi.stubGlobal('window', globalThis)
    const starts = vi.fn()
    const noise = vi.fn()
    const voices = vi.fn()
    const gains: { value: number; setTargetAtTime: ReturnType<typeof vi.fn> }[] = []
    const param = () => ({ value: 0, setTargetAtTime: vi.fn(), setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() })
    const node = () => ({ connect: vi.fn(), disconnect: vi.fn(), start: starts, stop: vi.fn(), frequency: param() })
    let state = 'suspended'
    const resume = vi.fn().mockRejectedValueOnce(new Error('gesture required')).mockResolvedValue(undefined)
    vi.stubGlobal('AudioContext', class {
      currentTime = 0
      sampleRate = 100
      get state() { return state }
      resume = resume
      createGain() {
        const gain = param()
        gains.push(gain)
        return { ...node(), gain }
      }
      createBuffer() { return { getChannelData: () => new Float32Array(100) } }
      createBufferSource() { noise(); return node() }
      createOscillator() { voices(); return node() }
      createBiquadFilter = node
    })
    const audio = new AudioEngine()
    audio.setLevels({ music: 20, ambience: 0, effects: 85 })
    audio.unlock()
    expect(resume).toHaveBeenCalledTimes(1)
    audio.unlock()
    expect(resume).toHaveBeenCalledTimes(2)
    state = 'interrupted'
    audio.setHidden(true)
    audio.unlock()
    expect(resume).toHaveBeenCalledTimes(2)
    audio.setHidden(false)
    expect(resume).toHaveBeenCalledTimes(3)
    state = 'running'
    expect(gains.slice(1, 4).map(g => g.value)).toEqual([0.2, 0.85, 0])
    starts.mockClear()
    audio.play('click')
    expect(starts.mock.calls).toEqual([[0], [.009], [0]])
    starts.mockClear()
    audio.setMuted(true)
    audio.play('click')
    audio.setMuted(false)
    audio.setHidden(true)
    audio.play('click')
    audio.setHidden(false)
    expect(starts).not.toHaveBeenCalled()
    audio.play('hit', 156)
    expect(starts.mock.calls).toEqual([[.156], [.156]])
    starts.mockClear()
    audio.play('equip', 85)
    expect(starts.mock.calls.map(([at]) => at)).toEqual([.185, .085, .185])
    audio.setHidden(true)
    expect(gains[0].setTargetAtTime).toHaveBeenLastCalledWith(0, 0, 0.02)
    audio.setMuted(true)
    audio.setHidden(false)
    expect(gains[0].setTargetAtTime).toHaveBeenLastCalledWith(0, 0, 0.02)
    audio.setMuted(false)
    audio.setLevels(defaultLevels)
    expect(gains[3].setTargetAtTime).toHaveBeenLastCalledWith(0.45, 0, 0.018)
    // With music off, a mine boss still has air, a rumble and three water echoes.
    audio.setLevels({ music: 0, effects: 0, ambience: 45 })
    noise.mockClear()
    voices.mockClear()
    audio.music('boss', 'mine')
    expect(noise).toHaveBeenCalledTimes(2)
    expect(voices).toHaveBeenCalledTimes(3)
    audio.music('boss', 'forest')
    expect(noise).toHaveBeenCalledTimes(4)
    expect(voices).toHaveBeenCalledTimes(3)
    audio.setLevels({ music: 0, effects: 0, ambience: 0 })
    audio.music('village')
    expect(noise).toHaveBeenCalledTimes(4)
    audio.setLevels(defaultLevels)
    for (const mode of ['village','forest','mine','boss','title','off'] as const) {
      audio.music(mode)
      audio.music(mode)
      vi.advanceTimersByTime(10000)
      expect(vi.getTimerCount()).toBe(mode === 'off' ? 0 : 1)
    }
  })
})

it('reuses boss audio across phases and ignores interrupted victory callbacks', async () => {
  vi.useFakeTimers()
  vi.stubGlobal('window', globalThis)
  const fetchTrack = vi.fn(async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(4) }))
  vi.stubGlobal('fetch', fetchTrack)
  const source = () => ({ context: { currentTime: 0 }, connect: vi.fn(), disconnect: vi.fn(), start: vi.fn(), stop: vi.fn(),
    loop: false, loopStart: 0, onended: () => {} })
  const tracks: ReturnType<typeof source>[] = []
  vi.stubGlobal('AudioContext', class {
    currentTime = 0
    sampleRate = 100
    state = 'running'
    createGain() { return { ...source(), gain: { value: 0, setTargetAtTime: vi.fn() } } }
    createBuffer() { return { getChannelData: () => new Float32Array(100) } }
    createBufferSource() { const s = source(); tracks.push(s); return s }
    async decodeAudioData() { return { duration: 120, length:1200, sampleRate:10, numberOfChannels:1, getChannelData: () => new Float32Array(1200) } }
  })
  const audio = new AudioEngine()
  audio.setLevels({ ...defaultLevels, ambience: 0 })
  audio.music('boss','forest','forest_boss')
  audio.unlock()
  await vi.advanceTimersByTimeAsync(1)
  for (const phase of [1,1,2]) audio.music('boss','forest','forest_boss',phase)
  expect(fetchTrack).toHaveBeenCalledTimes(1)
  expect(tracks.map(s => s.loopStart)).toEqual([3,63,93])
  expect(tracks.map(s => s.start.mock.calls[0][1])).toEqual([0,60,90])
  expect(tracks.every(s => s.loop)).toBe(true)
  const resume = vi.fn()
  audio.music('forest','forest','victory',0,resume)
  await vi.advanceTimersByTimeAsync(1)
  expect(tracks[3].loop).toBe(false)
  audio.music('mine','mine','defeat',0,resume)
  tracks[3].onended()
  expect(resume).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(1)
  tracks[4].onended()
  expect(resume).toHaveBeenCalledTimes(1)
})
