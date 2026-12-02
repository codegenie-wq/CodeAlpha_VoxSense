import { useEffect, useRef, useState } from 'react'
import { AudioLines, Plus, X } from 'lucide-react'
import { errorText, upload } from '../api'
import { dbfs, integer, percent, ranked, seconds } from '../format'
import { Busy, Distribution, Drop, Failure, PageHeading, SectionHeading, Wave } from '../components/UI'
import { Transport, type Seek } from '../components/Transport'
import { useStudio } from '../session'
import { labels, type Analysis } from '../types'

export default function Compare() {
  const { active, compareA, compareB: b, setCompareA: setA, setCompareB: setB } = useStudio()
  const a = compareA === undefined ? active : compareA
  return <>
    <PageHeading eyebrow="A/B workspace" title="Recording Comparison">Compare two recordings on the same acoustic and model-score scales.</PageHeading>
    <div className="split-grid"><Track side="A" result={a} setResult={setA} /><Track side="B" result={b} setResult={setB} /></div>
    {a && b && <section className="panel comparison">
      <SectionHeading title="Side-by-side comparison" subtitle="Differences reflect these recordings and CNN V4’s responses. They cannot establish changes in a person’s emotional state." />
      <dl className="stats">
        <div><dt>Same-class score change</dt><dd>{scoreDelta(a, b, ranked(a.scores)[0].label)}</dd><small>{ranked(a.scores)[0].label} · B minus A</small></div>
        <div><dt>Leading expression A</dt><dd>{ranked(a.scores)[0].label}</dd><small>{percent(ranked(a.scores)[0].value)} model score</small></div>
        <div><dt>Leading expression B</dt><dd>{ranked(b.scores)[0].label}</dd><small>{percent(ranked(b.scores)[0].value)} model score</small></div>
      </dl>
      <div className="split-grid"><div className="table-wrap"><table><thead><tr><th>Acoustic statistic</th><th>Track A</th><th>Track B</th></tr></thead>
        <tbody>{[
          ['Duration', seconds(a.metadata.duration), seconds(b.metadata.duration)],
          ['Sample rate', integer(a.metadata.sample_rate) + ' Hz', integer(b.metadata.sample_rate) + ' Hz'],
          ['RMS level', dbfs(a.metadata.rms), dbfs(b.metadata.rms)],
          ['Peak level', dbfs(a.metadata.peak), dbfs(b.metadata.peak)],
          ['Scored windows', a.segments.filter(w => w.scores).length, b.segments.filter(w => w.scores).length],
        ].map(([name, first, second]) => <tr key={name}><th scope="row">{name}</th><td>{first}</td><td>{second}</td></tr>)}</tbody>
      </table></div><div className="table-wrap"><table><thead><tr><th>Expression</th><th>A</th><th>B</th><th>B − A</th></tr></thead><tbody>
        {labels.map(label => <tr key={label}><th scope="row">{label}</th><td>{percent(a.scores.find(s => s.label === label)!.value)}</td>
          <td>{percent(b.scores.find(s => s.label === label)!.value)}</td><td>{scoreDelta(a, b, label)}</td></tr>)}
      </tbody></table></div></div>
    </section>}
  </>
}

function scoreDelta(a: Analysis, b: Analysis, label: typeof labels[number]) {
  const change = (b.scores.find(s => s.label === label)!.value - a.scores.find(s => s.label === label)!.value) * 100
  return `${change > 0.05 ? '+' : ''}${change.toFixed(1)} pp`
}

function Track({ side, result, setResult }: { side: string; result: Analysis | null; setResult: (result: Analysis | null) => void }) {
  const { history, remember } = useStudio()
  const active = useRef<AbortController | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [seek, setSeek] = useState<Seek>()
  useEffect(() => () => active.current?.abort(), [])
  async function add(file: File) {
    if (active.current) return
    const controller = new AbortController()
    active.current = controller
    setBusy(true); setError('')
    try {
      const recording = await upload(file, true, controller.signal)
      if (!controller.signal.aborted) { setSeek(undefined); setResult(recording); remember(recording) }
    } catch (err) { if (!controller.signal.aborted) setError(errorText(err)) }
    finally { active.current = null; if (!controller.signal.aborted) setBusy(false) }
  }
  return <section className="panel comparison-track">
    <SectionHeading title={`Track ${side}`} subtitle={result?.metadata.name}>
      {result ? <button className="icon-button" aria-label={`Clear track ${side}`} disabled={busy} onClick={() => { setResult(null); setSeek(undefined); setError('') }}><X size={17} /></button> : <AudioLines size={19} />}
    </SectionHeading>
    <Drop compact disabled={busy} onFiles={files => { if (files[0]) void add(files[0]) }} />
    {history.length > 0 && <label className="track-select"><Plus size={16} /><span>Use a session recording</span><select aria-label={`Session recording for track ${side}`} value={result?.id ?? ''} disabled={busy} onChange={event => {
      setSeek(undefined); setError(''); setResult(history.find(item => item.id === event.target.value) ?? null)
    }}><option value="">Choose recording</option>{history.map(item => <option key={item.id} value={item.id ?? ''}>{item.metadata.name}</option>)}</select></label>}
    {error && <Failure>{error}</Failure>}
    {busy ? <Busy>Analyzing track {side}</Busy> : result?.id && <>
      <Wave wave={result.original} duration={result.metadata.duration} cursor={seek?.start} onSeek={start => setSeek({ start })} />
      <Transport key={result.id} id={result.id} duration={result.metadata.duration} seek={seek} label={`Track ${side} player`} />
      <Distribution scores={result.scores} />
      <p className="hint">Uncalibrated model scores</p>
    </>}
  </section>
}
