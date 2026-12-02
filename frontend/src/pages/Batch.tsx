import { useEffect, useRef, useState } from 'react'
import { CircleCheck, Download, Layers3, Play, X } from 'lucide-react'
import { AUDIO_LIMIT, BATCH_LIMIT, MAX_FILES, csv, download, errorText, upload } from '../api'
import { percent, ranked, seconds } from '../format'
import { barChart, Chart } from '../components/Charts'
import { Drop, Empty, Failure, PageHeading, SectionHeading } from '../components/UI'
import { useStudio } from '../session'
import { labels, type BatchRow, type QueueItem } from '../types'

export default function Batch() {
  const { theme, queue, setQueue } = useStudio()
  const live = useRef<AbortController | null>(null)
  const cancel = useRef(false)
  const [running, setRunning] = useState(false)
  const [error, setError] = useState('')
  const [filter, setFilter] = useState('All')
  const [sort, setSort] = useState('Queue order')
  useEffect(() => () => {
    live.current?.abort()
    setQueue(items => items.map(item => item.state === 'Processing' ? { ...item, state: 'Pending' } : item))
  }, [setQueue])

  function add(files: File[]) {
    setError('')
    const size = [...queue, ...files].reduce((sum, item) => sum + item.size, 0)
    if (queue.length + files.length > MAX_FILES || size > BATCH_LIMIT) {
      setError('Keep the queue within 12 files and 60 MiB combined.'); return
    }
    if (files.some(file => file.size > AUDIO_LIMIT)) {
      setError('Each file must be 20 MiB or smaller. Remove larger files and try again.'); return
    }
    setQueue(previous => [...previous, ...files.map((file): QueueItem => ({
      id: crypto.randomUUID(), file, name: file.name, size: file.size, state: 'Pending',
    }))])
  }
  async function run() {
    if (live.current) return
    const controller = new AbortController()
    live.current = controller; cancel.current = false; setRunning(true); setError('')
    for (const item of queue.filter(row => row.state === 'Pending')) {
      if (cancel.current || controller.signal.aborted) break
      if (!item.file) continue
      setQueue(items => items.map(row => row.id === item.id ? { ...row, state: 'Processing' } : row))
      let row: BatchRow
      try {
        const result = await upload(item.file, false, controller.signal)
        row = { name: result.metadata.name, status: 'Scored', scores: result.scores,
          duration: result.metadata.duration, windows: result.segments.filter(segment => segment.scores).length }
      } catch (err) {
        row = { name: item.name, status: 'Error', scores: [], error: errorText(err) }
      }
      if (!controller.signal.aborted) setQueue(items => items.map(record => record.id === item.id
        ? { ...record, file: undefined, state: row.status, row } : record))
    }
    live.current = null
    if (!controller.signal.aborted) setRunning(false)
  }
  const rows = queue.flatMap(item => item.row ? [item.row] : [])
  const successful = rows.filter(row => row.status === 'Scored')
  const failed = rows.length - successful.length
  const display = [...rows.filter(row => filter === 'All' || filter === row.status)]
  if (sort === 'File name') display.sort((a, b) => a.name.localeCompare(b.name))
  if (sort === 'Highest model score') display.sort((a, b) => (ranked(b.scores)[0]?.value ?? -1) - (ranked(a.scores)[0]?.value ?? -1))
  const counts = labels.map(label => successful.filter(row => ranked(row.scores)[0].label === label).length)

  return <>
    <PageHeading eyebrow="Queue & export" title="Batch Intelligence">Score multiple recordings locally and export comparable model results.</PageHeading>
    <section className="panel">
      <SectionHeading title="Recording queue" subtitle="WAV, FLAC, OGG and MP3 · 12 files · 60 MiB combined"><Layers3 size={19} /></SectionHeading>
      <Drop multiple onFiles={add} disabled={running} />
      {!queue.length ? <Empty title="Queue is empty">Choose files to begin a batch.</Empty> : <>
        <ul className="queue-list">{queue.map(item => <li key={item.id}><span>{item.name}</span><small>{(item.size / 1024).toFixed(1)} KiB</small>
          <span className={`queue-state state-${item.state.toLowerCase()}`}>{item.state}</span>
          {item.state === 'Pending' && !running && <button className="icon-button" aria-label={`Remove ${item.name}`} onClick={() => setQueue(items => items.filter(row => row.id !== item.id))}><X size={16} /></button>}</li>)}</ul>
        <div className="progress-line"><progress aria-label="Batch progress" max={queue.length} value={rows.length} /><span>{rows.length} / {queue.length} finished</span></div>
        <div className="button-row">
          <button className="button primary" disabled={running || !queue.some(item => item.state === 'Pending')} onClick={() => void run()}><Play size={16} /> Run queue</button>
          {running ? <button className="button" onClick={() => { cancel.current = true }}>Stop after current file</button>
            : <button className="button" onClick={() => { setQueue([]); setError('') }}>Clear queue</button>}
        </div>
      </>}
      {error && <Failure>{error}</Failure>}
    </section>
    {!!rows.length && <>
      <section className="panel">
        <SectionHeading title="Batch results" subtitle="All model scores are uncalibrated.">
          <button className="button primary" onClick={() => void csv(rows).then(blob => download(blob, 'voxsense-batch.csv')).catch(err => setError(errorText(err)))}><Download size={16} /> Export CSV</button>
        </SectionHeading>
        <dl className="stats"><div><dt>Files queued</dt><dd>{queue.length}</dd></div><div><dt>Scored</dt><dd>{successful.length}</dd></div><div><dt>Failed</dt><dd>{failed}</dd></div></dl>
        <div className="tools-row"><label>Status <select value={filter} onChange={event => setFilter(event.target.value)}><option>All</option><option>Scored</option><option>Error</option></select></label>
          <label>Sort by <select value={sort} onChange={event => setSort(event.target.value)}><option>Queue order</option><option>File name</option><option>Highest model score</option></select></label></div>
        <div className="table-wrap"><table><thead><tr><th>Recording</th><th>Status</th><th>Expression</th><th>Model score</th><th>Duration</th></tr></thead><tbody>
          {display.map((row, index) => {
            const leader = ranked(row.scores)[0]
            return <tr key={row.name + index}><th scope="row">{row.name}</th><td>{row.status === 'Error' ? <details><summary>Failed</summary>{row.error}</details> : <span className="result-pass"><CircleCheck size={14} /> Scored</span>}</td>
              <td>{leader?.label ?? '—'}</td><td>{leader ? percent(leader.value) : '—'}</td><td>{row.duration ? seconds(row.duration) : '—'}</td></tr>
          })}
          {!display.length && <tr><td colSpan={5}>No results match this filter.</td></tr>}
        </tbody></table></div>
      </section>
      {!!successful.length && <section className="panel"><SectionHeading title="Leading expressions" subtitle="Each successful recording contributes one count to its highest-scoring class." />
        <Chart option={barChart(labels, [{ name: 'Recordings', data: counts }], false)} label="Count of recordings by highest-scoring expression" theme={theme} /></section>}
    </>}
  </>
}
