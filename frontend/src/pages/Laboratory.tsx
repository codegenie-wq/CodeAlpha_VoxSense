import { useEffect, useState } from 'react'
import { Activity, AudioLines, FlaskConical } from 'lucide-react'
import { errorText, fetchFeatures } from '../api'
import { integer, seconds } from '../format'
import { Chart, spectralChart, timeChart, waveChart } from '../components/Charts'
import { Transport } from '../components/Transport'
import { Busy, Empty, Failure, PageHeading, SectionHeading } from '../components/UI'
import { useStudio } from '../session'
import type { Analysis, Features } from '../types'

const features = [
  { id: 'mel', name: 'Mel spectrogram', note: 'Relative power in mel-spaced frequency bands, in dB.' },
  { id: 'mfcc', name: 'MFCC', note: 'Cepstral coefficients that summarize each frame’s spectral shape.' },
  { id: 'delta', name: 'Delta MFCC', note: 'How the spectral coefficients change across neighboring frames.' },
  { id: 'rms', name: 'RMS energy', note: 'Root-mean-square signal amplitude per frame.' },
  { id: 'pitch', name: 'Pitch', note: 'YIN estimates. Gaps mark low energy or weak periodicity. Visible estimates can still include octave errors.' },
  { id: 'spectrum', name: 'Spectral shape', note: 'Centroid is the spectral center of mass. Bandwidth describes energy spread around it.' },
] as const

export default function Laboratory() {
  const { active, history, select, go } = useStudio()
  return <>
    <PageHeading eyebrow="Signal inspection" title="Acoustic Laboratory">Inspect the waveform and the acoustic features used by the expression model.</PageHeading>
    {!active ? <section className="panel empty-section"><Empty title="No recording in the lab">Capture a recording or select a session recording to open its measured features.</Empty>
      <button className="button primary" onClick={() => go('studio')}><AudioLines size={17} /> Open Speech Studio</button>
      {!!history.length && <label>Session recording<select value="" onChange={event => select(history.find(item => item.id === event.target.value) ?? null)}>
        <option value="">Select a recording</option>{history.map(item => <option key={item.id} value={item.id ?? ''}>{item.metadata.name}</option>)}
      </select></label>}
    </section> : <Lab key={active.id} recording={active} />}
  </>
}

function Lab({ recording }: { recording: Analysis }) {
  const { theme, history, select } = useStudio()
  const [tab, setTab] = useState<typeof features[number]['id']>('mel')
  const [window, setWindow] = useState(0)
  const [data, setData] = useState<Features | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    if (!recording.id) return
    const controller = new AbortController()
    setData(null); setError('')
    fetchFeatures(recording.id, window, controller.signal).then(setData)
      .catch(err => { if (!controller.signal.aborted) setError(errorText(err)) })
    return () => controller.abort()
  }, [recording.id, window])

  const meta = recording.metadata
  const current = features.find(item => item.id === tab)!
  const option = data && (tab === 'mel' ? spectralChart(data.time, data.mel, 'Mel band', 'dB')
    : tab === 'mfcc' || tab === 'delta' ? spectralChart(data.time, data[tab], 'Coefficient', '')
    : tab === 'rms' ? timeChart(data.time, [{ name: 'RMS', data: data.rms }], 'Amplitude', 'Time (s)')
    : tab === 'pitch' ? timeChart(data.time, [{ name: 'Estimated pitch', data: data.pitch }], 'Hz', 'Time (s)')
    : timeChart(data.time, [{ name: 'Centroid', data: data.centroid }, { name: 'Bandwidth', data: data.bandwidth }], 'Hz', 'Time (s)'))
  return <>
    <section className="panel">
      <SectionHeading title="Signal under inspection" subtitle={meta.name}><FlaskConical size={19} /></SectionHeading>
      <div className="lab-inspect">
        <dl className="stats"><div><dt>Sample rate</dt><dd>{integer(meta.sample_rate)} Hz</dd></div><div><dt>Duration</dt><dd>{seconds(meta.duration)}</dd></div>
          <div><dt>Windows</dt><dd>{recording.segments.length}</dd></div><div><dt>Feature matrix</dt><dd>{data ? `${data.channels} × ${data.frames}` : '—'}</dd></div></dl>
        {history.length > 1 && <label>Recording <select value={recording.id ?? ''} onChange={event => {
          const next = history.find(item => item.id === event.target.value)
          if (next) select(next)
        }}>{history.map(item => <option value={item.id ?? ''} key={item.id}>{item.metadata.name}</option>)}</select></label>}
      </div>
      {recording.id && <Transport id={recording.id} duration={meta.duration} />}
    </section>
    <div className="split-grid">
      {([{ label: 'Original waveform', wave: recording.original }, { label: 'Preprocessed waveform', wave: recording.prepared }]).map(item => <section key={item.label} className="panel">
        <SectionHeading title={item.label} subtitle={item.wave === recording.original ? 'Original timeline · channel average' : '22,050 Hz mono · aligned to the source'} />
        {item.wave && <Chart option={waveChart(item.wave, meta.duration)} label={item.label} theme={theme} height={220} expandable />}
      </section>)}
    </div>
    <section className="panel">
      <SectionHeading title="Feature inspector" subtitle="Time starts at each window’s onset. Short windows are zero-padded to three seconds."><Activity size={19} /></SectionHeading>
      <label className="window-select">Feature window <select value={window} onChange={event => setWindow(+event.target.value)}>
        {recording.segments.map((segment, index) => <option key={segment.start} value={index}>Window {index + 1} · {seconds(segment.start)}–{seconds(segment.end)}</option>)}
      </select></label>
      <div className="tab-strip" aria-label="Acoustic features">{features.map(feature => <button key={feature.id} aria-pressed={tab === feature.id} onClick={() => setTab(feature.id)}>{feature.name}</button>)}</div>
      <h3>{current.name}</h3><p className="hint">{current.note} Hover to inspect values or drag the chart’s zoom handles.</p>
      {error ? <Failure>{error}</Failure> : option ? <Chart option={option} theme={theme} label={current.name} height={340} expandable /> : <Busy>Extracting window features</Busy>}
    </section>
  </>
}
