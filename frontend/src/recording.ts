export function encodeWav(chunks: Float32Array[], rate: number) {
  const samples = Math.min(rate * 60, chunks.reduce((count, chunk) => count + chunk.length, 0))
  const buffer = new ArrayBuffer(44 + samples * 2)
  const view = new DataView(buffer)
  const text = (offset: number, value: string) => [...value].forEach((c, i) => view.setUint8(offset + i, c.charCodeAt(0)))
  text(0, 'RIFF'); view.setUint32(4, buffer.byteLength - 8, true); text(8, 'WAVE')
  text(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true)
  view.setUint16(22, 1, true); view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true)
  view.setUint16(32, 2, true); view.setUint16(34, 16, true); text(36, 'data')
  view.setUint32(40, samples * 2, true)
  let index = 0
  for (const chunk of chunks) {
    for (const sample of chunk) {
      if (index === samples) return buffer
      const clipped = Math.max(-1, Math.min(1, sample))
      view.setInt16(44 + index++ * 2, clipped * (clipped < 0 ? 32768 : 32767), true)
    }
  }
  return buffer
}

export async function microphone() {
  if (!navigator.mediaDevices?.getUserMedia || !window.AudioWorkletNode)
    throw new Error('Microphone recording needs a secure localhost page and a browser with Web Audio support.')
  const stream = await navigator.mediaDevices.getUserMedia({ audio: {
    channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false,
  } })
  let context: AudioContext | undefined
  const chunks: Float32Array[] = []
  const close = () => {
    stream.getTracks().forEach(track => track.stop())
    if (context && context.state !== 'closed') void context.close()
  }
  try {
    context = new AudioContext()
    await context.audioWorklet.addModule('/recorder.js')
    const source = context.createMediaStreamSource(stream)
    const meter = context.createAnalyser()
    meter.fftSize = 1024
    const recorder = new AudioWorkletNode(context, 'studio-recorder', {
      channelCount: 1, channelCountMode: 'explicit',
    })
    const mute = context.createGain()
    mute.gain.value = 0
    source.connect(meter)
    meter.connect(recorder).connect(mute).connect(context.destination)
    const rate = context.sampleRate
    let done: (() => void) | undefined
    recorder.port.onmessage = event => {
      if (event.data instanceof Float32Array) chunks.push(event.data)
      else done?.()
    }
    await context.resume()
    return {
      meter, close,
      finish: async () => {
        await new Promise<void>(resolve => {
          const deadline = window.setTimeout(resolve, 400)
          done = () => { window.clearTimeout(deadline); resolve() }
          recorder.port.postMessage('stop')
        })
        close()
        if (!chunks.length) throw new Error('The microphone did not produce audio. Try recording again.')
        return new File([encodeWav(chunks, rate)], 'Studio recording.wav', { type: 'audio/wav' })
      },
    }
  } catch (error) {
    close()
    throw error
  }
}
