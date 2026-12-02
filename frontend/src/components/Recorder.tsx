import { useEffect, useRef, useState } from 'react'
import { Mic, Square, X } from 'lucide-react'
import { microphone } from '../recording'
import { playerTime } from '../format'

export function Recorder({ onFile, disabled, onError, onCapture }: { onFile: (file: File) => void; disabled: boolean; onError: (message: string) => void; onCapture: (active: boolean) => void }) {
  const capture = useRef<Awaited<ReturnType<typeof microphone>> | null>(null)
  const mounted = useRef(true)
  const last = useRef(0)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [state, setState] = useState<'idle' | 'permission' | 'live' | 'finishing'>('idle')
  const [position, setPosition] = useState(0)
  useEffect(() => { onCapture(state !== 'idle') }, [onCapture, state])

  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false; capture.current?.close() }
  }, [])

  async function stop(useTake: boolean) {
    const current = capture.current
    if (!current) return
    capture.current = null
    setState('finishing')
    try {
      if (!useTake) current.close()
      else {
        const file = await current.finish()
        if (mounted.current) onFile(file)
      }
    } catch (error) {
      if (mounted.current) onError(error instanceof Error ? error.message : 'The recording could not be saved.')
    } finally {
      if (mounted.current) setState('idle')
    }
  }

  useEffect(() => {
    if (state !== 'live') return
    const meter = capture.current?.meter
    const plot = canvas.current
    const ctx = plot?.getContext('2d')
    if (!meter || !ctx || !plot) return
    const samples = new Float32Array(meter.fftSize)
    let frame: number
    const timeout = window.setTimeout(() => void stop(true), 60_000)
    const draw = (now: number) => {
      const time = (now - last.current) / 1000
      setPosition(Math.min(60, Math.floor(time)))
      meter.getFloatTimeDomainData(samples)
      const { width, height } = plot
      ctx.clearRect(0, 0, width, height)
      ctx.strokeStyle = getComputedStyle(plot).color
      ctx.lineWidth = 2
      ctx.beginPath()
      for (let i = 0; i < samples.length; i++) {
        const x = i / (samples.length - 1) * width, y = height * (.5 - samples[i] * .47)
        if (i === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      }
      ctx.stroke()
      if (time >= 60) void stop(true)
      else frame = requestAnimationFrame(draw)
    }
    frame = requestAnimationFrame(draw)
    return () => { cancelAnimationFrame(frame); window.clearTimeout(timeout) }
    // The active microphone owns the capture until it is stopped or unmounted.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state])

  async function start() {
    onError('')
    setState('permission')
    try {
      const live = await microphone()
      if (!mounted.current) { live.close(); return }
      capture.current = live
      last.current = performance.now()
      setPosition(0)
      setState('live')
    } catch (error) {
      if (!mounted.current) return
      onError(error instanceof DOMException && ['NotAllowedError', 'NotFoundError', 'NotReadableError'].includes(error.name)
        ? 'The microphone is unavailable. Check browser permission and your input device, or upload a file.'
        : error instanceof Error ? error.message : 'Microphone capture could not start.')
      setState('idle')
    }
  }

  if (state === 'live') return <div className="recording">
    <div className="flex items-center justify-between gap-3"><strong><span className="live-dot" /> Recording</strong><time>{playerTime(position)} / 1:00</time></div>
    <canvas ref={canvas} width={680} height={102} role="img" aria-label="Live microphone waveform" />
    <div className="button-row"><button className="button primary" onClick={() => void stop(true)}><Square size={16} /> Stop and analyze</button><button className="button" onClick={() => void stop(false)}><X size={16} /> Discard take</button></div>
  </div>
  return <button className="button" onClick={() => void start()} disabled={disabled || state !== 'idle'}>
    <Mic size={17} /> {state === 'permission' ? 'Waiting for microphone' : state === 'finishing' ? 'Preparing take' : 'Record microphone'}
  </button>
}
