import { AlertCircle, AudioLines, LoaderCircle, Upload } from 'lucide-react'
import { useId, useState, type ReactNode } from 'react'
import { AUDIO_TYPES } from '../api'
import { percent, ranked } from '../format'
import type { Score, Waveform } from '../types'

export function PageHeading({ eyebrow, title, children }: { eyebrow: string; title: string; children: ReactNode }) {
  return <header className="page-heading"><div><p className="eyebrow">{eyebrow}</p><h1>{title}</h1><p>{children}</p></div><img src="/field-notes.svg" alt="" /></header>
}

export function SectionHeading({ title, subtitle, children }: { title: string; subtitle?: string; children?: ReactNode }) {
  return <div className="section-heading"><div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>{children}</div>
}

export function Empty({ title, children }: { title: string; children: ReactNode }) {
  return <div className="empty"><img src="/monitor.svg" alt="" /><h3>{title}</h3><p>{children}</p></div>
}

export function Failure({ children }: { children: ReactNode }) {
  return <div className="notice error" role="alert"><AlertCircle size={18} /><div>{children}</div></div>
}

export function Busy({ children }: { children: ReactNode }) {
  return <div className="busy" role="status"><LoaderCircle size={20} aria-hidden />{children}</div>
}

export function Drop({ onFiles, multiple = false, disabled = false, compact = false }: { onFiles: (files: File[]) => void; multiple?: boolean; disabled?: boolean; compact?: boolean }) {
  const [over, setOver] = useState(false)
  return <label className={`dropzone ${over ? 'drag-over' : ''} ${compact ? 'compact-drop' : ''}`}
    onDragOver={e => { e.preventDefault(); if (!disabled) setOver(true) }} onDragLeave={() => setOver(false)}
    onDrop={e => {
      e.preventDefault(); setOver(false)
      if (!disabled) onFiles(Array.from(e.dataTransfer.files).slice(0, multiple ? undefined : 1))
    }}>
    <input aria-label={multiple ? 'Upload audio files' : 'Upload audio'} type="file" multiple={multiple} disabled={disabled} accept={AUDIO_TYPES}
      onChange={e => { onFiles(Array.from(e.currentTarget.files ?? [])); e.currentTarget.value = '' }} />
    <span className="drop-icon"><Upload size={21} strokeWidth={1.65} /></span>
    <span><strong>{multiple ? 'Drop recordings here' : 'Drop an audio file here'}</strong><small>WAV, FLAC, OGG, MP3</small></span>
    <span className="drop-action">{multiple ? 'Browse files' : 'Browse file'}</span>
  </label>
}

export function Ring({ value }: { value: number }) {
  const radius = 50
  const length = 2 * Math.PI * radius
  return <div className="score-ring">
    <svg viewBox="0 0 120 120" aria-hidden="true">
      <circle className="ring-track" cx="60" cy="60" r={radius} />
      <circle className="ring-fill" cx="60" cy="60" r={radius} strokeDasharray={`${length * value} ${length}`} transform="rotate(-90 60 60)" />
    </svg>
    <span><strong>{percent(value)}</strong><small>Model score</small></span>
  </div>
}

export function Distribution({ scores }: { scores: Score[] }) {
  return <ul className="distribution" aria-label="Eight ranked expression scores">{ranked(scores).map(({ label, value }, index) =>
    <li key={label}><span>{label}</span><span className="bar-track" aria-hidden="true"><i className={index === 0 ? 'leading' : ''} style={{ width: percent(value, 5) }} /></span><strong>{percent(value)}</strong></li>)}</ul>
}

export function Wave({ wave, duration, onSeek, cursor }: { wave: Waveform | null; duration: number; onSeek?: (seconds: number) => void; cursor?: number }) {
  const lining = useId()
  if (!wave) return null
  const path = wave.envelope.map(([low, high], i) => {
    const x = (wave.start + i * wave.step) / duration * 1000
    return `M${x.toFixed(1)} ${(66 - high * 61).toFixed(1)}V${(66 - low * 61).toFixed(1)}`
  }).join('')
  return <div className={'wave' + (onSeek ? ' wave-seek' : '')}>
    <svg viewBox="0 0 1000 132" preserveAspectRatio="none" role="img" aria-label="Measured audio waveform"
      onClick={onSeek ? event => {
        const box = event.currentTarget.getBoundingClientRect()
        onSeek(Math.max(0, Math.min(duration, (event.clientX - box.left) / box.width * duration)))
      } : undefined}>
      <defs><pattern id={lining} width="100" height="33" patternUnits="userSpaceOnUse"><path d="M0 0 H100 M0 0 V33" fill="none" stroke="var(--line)" strokeWidth="1" /></pattern></defs>
      <rect width="1000" height="132" fill={`url(#${lining})`} /><path d="M0 66h1000" stroke="var(--line)" />
      <path d={path} stroke="var(--accent)" opacity=".87" strokeWidth="1.1" />
      {cursor !== undefined && <path d={`M${cursor / duration * 1000} 0v132`} stroke="var(--amber)" strokeWidth="2" />}
    </svg>
    <div><span>0.00 s</span><span>{(duration / 2).toFixed(2)} s</span><span>{duration.toFixed(2)} s</span></div>
  </div>
}

export function LocalLabel() { return <span className="local-label"><AudioLines size={14} /> Local processing</span> }
