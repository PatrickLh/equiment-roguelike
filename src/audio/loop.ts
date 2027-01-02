// Keep the unmodified tail for subsequent boss phases. Each new Web Audio
// source acquires its own snapshot of the buffer when it starts.
export function captureTail(buffer: AudioBuffer) {
  const frames = Math.min(buffer.sampleRate * 3, Math.floor(buffer.length / 8))
  return Array.from({ length: buffer.numberOfChannels }, (_, channel) =>
    buffer.getChannelData(channel).slice(-frames))
}

// First pass starts at the actual intro. The tail plays the first three
// seconds of the next pass, so the wrap continues just after those samples.
export function blendLoop(buffer: AudioBuffer, original: Float32Array[], offset: number) {
  const start = Math.round(offset * buffer.sampleRate)
  const frames = original[0].length
  for (let channel = 0; channel < original.length; channel++) {
    const data = buffer.getChannelData(channel)
    const tail = original[channel]
    for (let i = 0; i < frames; i++) {
      const angle = i / (frames - 1) * Math.PI / 2
      data[data.length - frames + i] = tail[i] * Math.cos(angle) + data[start + i] * Math.sin(angle)
    }
  }
  return (start + frames) / buffer.sampleRate
}
