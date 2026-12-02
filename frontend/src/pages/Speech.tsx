import { useEffect, useRef, useState } from 'react'
import { AudioLines, CircleDot, Clock3, Download, FileAudio, FlaskConical, History, Play, RadioTower, Trash2 } from 'lucide-react'
import { download, errorText, fetchDemos, loadDemo, pdf, upload } from '../api'
import { integer, percent, ranked, seconds } from '../format'
import { Recorder } from '../components/Recorder'
import { Transport, type Seek } from '../components/Transport'
import { Busy, Distribution, Drop, Empty, Failure, Ring, SectionHeading, Wave } from '../components/UI'
import { useStudio } from '../session'
import type { Analysis, Demo } from '../types'

export function Speech() {
  const { active, select, remember, history, clear, go } = useStudio()
  const [demos, setDemos] = useState<Demo[]>([])
  const [demosError, setDemosError] = useState('')
  const [pending, setPending] = useState('')
  const [capturing, setCapturing] = useState(false)
  const [error, setError] = useState('')
  const task = useRef<AbortController | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    fetchDemos(controller.signal).then(setDemos).catch(err => {
      if (!controller.signal.aborted) setDemosError(errorText(err))
    })
    return () => { controller.abort(); task.current?.abort() }
  }, [])

  async function analyze(name: string, run: (signal: AbortSignal) => Promise<Analysis>) {
    if (task.current) return
    const controller = new AbortController()
    task.current = controller
    setError(''); setPending(name)
    try {
      const result = await run(controller.signal)
      if (!controller.signal.aborted) { select(result); remember(result) }
    } catch (err) {
      if (!controller.signal.aborted) setError(errorText(err))
    } finally {
      task.current = null
      if (!controller.signal.aborted) setPending('')
    }
  }

  const take = (file: File) => void analyze(file.name, signal => upload(file, true, signal))
  return <>
    <header className="hero">
      <img src="/resonance.svg" className="hero-wave" alt="" />
      <div className="hero-content"><p className="eyebrow"><span /> Acoustic Intelligence Studio</p>
        <h1>Beyond the <em>words.</em></h1>
        <p>Record or upload speech to explore its acoustic patterns and predicted vocal expression.</p>
      </div>
    </header>
    <div className="studio-grid">
      <section className="panel input-panel">
        <SectionHeading title="Capture audio" subtitle="Start with a microphone or an existing recording."><RadioTower size={19} /></SectionHeading>
        <Drop disabled={!!pending || capturing} onFiles={files => { if (files[0]) take(files[0]) }} />
        <div className="capture-actions"><Recorder onFile={take} disabled={!!pending} onError={setError} onCapture={setCapturing} />
          <p>Up to 60 seconds · 20 MiB</p></div>
        {error && <Failure>{error}</Failure>}
        <div className="demos">
          <div className="demo-title"><h3>Try a demo recording</h3><span>RAVDESS · Acted speech</span></div>
          {demosError ? <p className="hint">Demo library unavailable while the local service is offline.</p> : demos.length ? <div className="demo-grid">
            {demos.map(demo => <button className="demo-button" key={demo.id} disabled={!!pending || capturing} onClick={() => void analyze(demo.file, signal => loadDemo(demo.id, signal))}>
              <span className="demo-icon"><Play size={13} fill="currentColor" /></span><span>{demo.label}</span>
            </button>)}
          </div> : <p className="hint">Demos use the project’s existing RAVDESS recordings.</p>}
          <a className="license" href="https://zenodo.org/records/1188976" target="_blank" rel="noreferrer">Livingstone &amp; Russo · CC BY-NC-SA 4.0</a>
        </div>
      </section>
      <section className="panel monitor-panel" aria-busy={!!pending}>
        <SectionHeading title="Expression monitor"><span className="status"><CircleDot size={13} /> {pending ? 'Processing' : active ? 'Analysis ready' : 'Standby'}</span></SectionHeading>
        {pending ? <div className="monitor-body"><Busy>Analyzing {pending}</Busy><p className="hint">Extracting acoustic features and scoring speech windows.</p></div>
          : active ? <Monitor key={active.id} result={active} /> : <div className="monitor-body"><Empty title="Ready for a signal">Add a recording or choose a demo to see its expression scores here.</Empty></div>}
      </section>
    </div>
    {active && !pending && <Recording key={active.id} result={active} openLab={() => go('laboratory')} />}
    {!!history.length && <section className="panel history">
      <SectionHeading title="Session history" subtitle="Available in this browser tab while the local session is active.">
        <button className="button subtle danger" disabled={!!pending || capturing} onClick={clear}><Trash2 size={16} /> Clear session</button>
      </SectionHeading>
      <div className="history-list">{history.map(item => <button className="history-item" key={item.id}
        aria-pressed={item.id === active?.id} onClick={() => { if (!pending) select(item) }} disabled={!!pending}>
        <History size={16} /><span>{item.metadata.name}</span><strong>{ranked(item.scores)[0].label}</strong>
      </button>)}</div>
    </section>}
  </>
}

function Monitor({ result }: { result: Analysis }) {
  const [exporting, setExporting] = useState(false)
  const [error, setError] = useState('')
  const scores = ranked(result.scores)
  const leader = scores[0]
  async function report() {
    if (!result.id) return
    setExporting(true); setError('')
    try { download(await pdf(result.id), 'voxsense-analysis.pdf') }
    catch (err) { setError(errorText(err)) }
    finally { setExporting(false) }
  }
  return <>
    <div className="prediction"><div><p className="eyebrow">Predicted vocal expression</p><h3>{leader.label}</h3><span><Clock3 size={14} /> {seconds(result.seconds)} inference</span></div><Ring value={leader.value} /></div>
    <div className="top-scores" aria-label="Top three expressions">{scores.slice(0, 3).map(score => <div key={score.label}><span>{score.label}</span><strong>{percent(score.value)}</strong></div>)}</div>
    <p className="score-note">Scores are uncalibrated model outputs. A voice recording cannot establish a person’s emotional state.</p>
    <div className="button-row"><button className="button primary" disabled={exporting} onClick={() => void report()}><Download size={17} />{exporting ? 'Preparing report' : 'Download PDF report'}</button></div>
    {error && <Failure>{error}</Failure>}
  </>
}

function Recording({ result, openLab }: { result: Analysis; openLab: () => void }) {
  const [seek, setSeek] = useState<Seek>()
  const [selection, setSelection] = useState<number | null>(null)
  const chosen = selection === null ? undefined : result.segments[selection]
  const { metadata: meta } = result
  if (!result.id) return null
  return <>
    <div className="activity-grid">
      <section className="panel">
        <SectionHeading title="Recording" subtitle={meta.name}><FileAudio size={19} /></SectionHeading>
        <Wave wave={result.original} duration={meta.duration} cursor={seek?.start} onSeek={start => { setSelection(null); setSeek({ start }) }} />
        <Transport id={result.id} duration={meta.duration} seek={seek} segment={chosen} />
        <div className="meta-strip"><span>{meta.format}</span><span>{seconds(meta.duration)}</span><span>{integer(meta.sample_rate)} Hz</span><span>{meta.channels} ch</span><span>{(meta.bytes / 1024).toFixed(1)} KiB</span></div>
        <button className="button subtle" onClick={openLab}><FlaskConical size={16} /> Inspect acoustic features</button>
      </section>
      <section className="panel"><SectionHeading title="Expression distribution" subtitle="All eight model scores"><AudioLines size={19} /></SectionHeading>
        <Distribution scores={result.scores} />
      </section>
    </div>
    {result.segments.length > 1 && <section className="panel">
      <SectionHeading title="Segment timeline" subtitle="Select a window to inspect or play that section of audio." />
      <div className="segment-track" aria-hidden="true">{result.segments.map((segment, index) => <button key={segment.start}
        tabIndex={-1} className={`${selection === index ? 'selected' : ''} ${segment.scores ? '' : 'silent'}`}
        style={{ left: percent(segment.start / meta.duration, 5), width: percent((segment.end - segment.start) / meta.duration, 5), top: index % 2 ? 37 : 10 }}
        onClick={() => { setSelection(index); setSeek({ start: segment.start, end: segment.end }) }}>{index + 1}</button>)}</div>
      <div className="segment-actions"><label>Active window <select value={selection ?? ''} onChange={event => {
        if (!event.target.value) { setSelection(null); setSeek(undefined); return }
        const index = +event.target.value
        const segment = result.segments[index]
        setSelection(index); setSeek({ start: segment.start, end: segment.end })
      }}><option value="">Whole recording</option>{result.segments.map((segment, index) => <option key={segment.start} value={index}>Window {index + 1} · {seconds(segment.start)}–{seconds(segment.end)}</option>)}</select></label>
        {chosen && <button className="button" onClick={() => setSeek({ start: chosen.start, end: chosen.end, play: true })}><Play size={16} /> Play segment</button>}
        {chosen && <span>{chosen.scores ? `${ranked(chosen.scores)[0].label} · ${percent(ranked(chosen.scores)[0].value)} model score` : 'Skipped below the silence floor'}</span>}
      </div>
      <p className="hint">After quiet-edge trimming, three-second windows overlap at a 1.5-second stride. The clip score averages the windows above the silence floor.</p>
    </section>}
  </>
}
