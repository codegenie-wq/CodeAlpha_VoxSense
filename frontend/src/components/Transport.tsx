import { useEffect, useRef, useState } from 'react'
import { Pause, Play, Volume2 } from 'lucide-react'
import { audioUrl } from '../api'
import { playerTime } from '../format'
import type { Segment } from '../types'

export type Seek = { start: number; end?: number; play?: boolean }

export function Transport({ id, duration, seek, segment, label }: { id: string; duration: number; seek?: Seek; segment?: Segment; label?: string }) {
  const audio = useRef<HTMLAudioElement>(null)
  const targetEnd = useRef<number | undefined>(undefined)
  const [time, setTime] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [volume, setVolume] = useState(1)
  const [error, setError] = useState('')

  useEffect(() => {
    const player = audio.current
    if (!player) return
    player.playbackRate = speed
    player.volume = volume
  }, [speed, volume, id])

  useEffect(() => {
    if (!seek || !audio.current) return
    const player = audio.current
    const apply = () => {
      player.currentTime = seek.start
      targetEnd.current = seek.end
      setTime(seek.start)
      if (seek.play) void player.play().catch(() => setError('Playback could not start. Use the play button to try again.'))
    }
    if (player.readyState) apply()
    else {
      player.addEventListener('loadedmetadata', apply, { once: true })
      return () => player.removeEventListener('loadedmetadata', apply)
    }
  }, [seek, id])

  async function toggle() {
    const player = audio.current
    if (!player) return
    setError('')
    if (!player.paused) { player.pause(); return }
    if (segment && (player.currentTime < segment.start || player.currentTime >= segment.end)) player.currentTime = segment.start
    targetEnd.current = segment?.end
    try { await player.play() }
    catch { setError('Playback is unavailable. Analyze the recording again if this session expired.') }
  }

  return <div className="transport" role="group" aria-label={label ?? 'Audio player'}>
    <audio ref={audio} src={audioUrl(id)} preload="metadata"
      onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
      onEnded={() => setPlaying(false)}
      onError={() => setError('The audio could not be loaded. This session recording may have expired.')}
      onTimeUpdate={event => {
        const player = event.currentTarget
        if (targetEnd.current !== undefined && player.currentTime >= targetEnd.current) {
          player.pause(); player.currentTime = targetEnd.current; targetEnd.current = undefined
        }
        setTime(player.currentTime)
      }} />
    <button className="icon-button transport-play" aria-label={playing ? 'Pause audio' : 'Play audio'} onClick={() => void toggle()}>
      {playing ? <Pause size={18} /> : <Play size={18} />}
    </button>
    <span className="timecode">{playerTime(time)}</span>
    <input className="seek" aria-label="Seek audio" type="range" min={0} max={duration} step=".01" value={time} onChange={event => {
      const position = +event.target.value
      if (audio.current) audio.current.currentTime = position
      targetEnd.current = undefined
      setTime(position)
    }} />
    <span className="timecode">{playerTime(duration)}</span>
    <select aria-label="Playback speed" value={speed} onChange={event => setSpeed(+event.target.value)}>
      {[.5, .75, 1, 1.25, 1.5, 2].map(rate => <option key={rate} value={rate}>{rate}×</option>)}
    </select>
    <label className="volume"><Volume2 size={16} /><input aria-label="Volume" type="range" min={0} max={1} step=".01" value={volume} onChange={event => setVolume(+event.target.value)} /></label>
    {error && <p role="alert">{error}</p>}
  </div>
}
