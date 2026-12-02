import { useEffect, useState } from 'react'
import { BrainCircuit } from 'lucide-react'
import { errorText, fetchEvaluation } from '../api'
import { integer, percent } from '../format'
import { barChart, Chart, confusionChart, timeChart } from '../components/Charts'
import { Diagram } from '../components/Diagrams'
import { Busy, Failure, PageHeading, SectionHeading } from '../components/UI'
import { useStudio } from '../session'
import type { Evaluation } from '../types'

export default function Model() {
  const { theme } = useStudio()
  const [data, setData] = useState<Evaluation | null>(null)
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  const [history, setHistory] = useState('Macro F1')
  useEffect(() => {
    const controller = new AbortController()
    setError('')
    fetchEvaluation(controller.signal).then(setData).catch(err => { if (!controller.signal.aborted) setError(errorText(err)) })
    return () => controller.abort()
  }, [revision])
  const h = data?.history
  return <>
    <PageHeading eyebrow="Evaluation report" title="Model Intelligence">Explore performance on acted speech, from validation benchmarks to held-out results.</PageHeading>
    {error ? <section className="panel"><Failure>{error}</Failure><button className="button primary" onClick={() => setRevision(revision + 1)}>Retry evaluation</button></section>
      : !data || !h ? <section className="panel"><Busy>Reading local evaluation artifacts</Busy></section>
      : <>
        <section className="panel metrics-panel">
          <SectionHeading title="Held-out test" subtitle={`${data.test_samples} acted RAVDESS recordings · ${data.test_actors ?? 'Unknown number of'} held-out actors`}><BrainCircuit size={22} /></SectionHeading>
          <dl className="stats metrics">{[['Accuracy', percent(data.test_accuracy, 2)], ['Macro precision', percent(data.test_precision, 2)],
            ['Macro recall', percent(data.test_recall, 2)], ['Macro F1', data.test_macro_f1.toFixed(4)]].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
          <div className="split-grid evaluation-summary"><article><h3>Validation</h3><p><strong>{percent(data.validation_accuracy, 2)}</strong> accuracy · <strong>{data.validation_macro_f1.toFixed(4)}</strong> Macro F1</p><small>{data.validation_samples} recordings · used for checkpoint selection</small></article>
            <article><h3>Held-out test</h3><p><strong>{percent(data.test_accuracy, 2)}</strong> accuracy · <strong>{data.test_macro_f1.toFixed(4)}</strong> Macro F1</p><small>{data.test_samples} recordings · final evaluation</small></article></div>
        </section>
        <div className="split-grid">
          <section className="panel"><SectionHeading title="Confusion matrix" subtitle="Held-out counts. Rows are actual classes and columns are predictions." />
            <Chart option={confusionChart(data.labels, data.confusion_matrix)} label="Held-out confusion matrix" theme={theme} height={350} expandable />
            <details><summary>View exact confusion counts</summary><div className="table-wrap"><table><thead><tr><th>Actual / predicted</th>{data.labels.map(label => <th key={label}>{label}</th>)}</tr></thead>
              <tbody>{data.confusion_matrix.map((row, index) => <tr key={data.labels[index]}><th scope="row">{data.labels[index]}</th>{row.map((value, col) => <td key={data.labels[col]}>{value}</td>)}</tr>)}</tbody></table></div></details>
          </section>
          <section className="panel"><SectionHeading title="Per-class performance" subtitle="Each metric on the same 0–100% scale." />
            <Chart option={barChart(data.labels, [
              { name: 'Precision', data: data.per_class.map(row => row.precision) },
              { name: 'Recall', data: data.per_class.map(row => row.recall) },
              { name: 'F1', data: data.per_class.map(row => row.f1) },
            ])} label="Precision, recall and F1 by expression" theme={theme} height={350} expandable />
            <details><summary>View exact scores and support</summary><div className="table-wrap"><table><thead><tr>{['Expression', 'Precision', 'Recall', 'F1', 'Support'].map(label => <th key={label}>{label}</th>)}</tr></thead><tbody>
              {data.per_class.map(row => <tr key={row.label}><th scope="row">{row.label}</th><td>{percent(row.precision, 2)}</td><td>{percent(row.recall, 2)}</td><td>{row.f1.toFixed(4)}</td><td>{row.support}</td></tr>)}
            </tbody></table></div></details>
          </section>
        </div>
        <div className="split-grid">
          <section className="panel"><SectionHeading title="Model evolution" subtitle="Saved validation benchmarks across baselines and CNN versions." />
            <Chart option={barChart(data.benchmarks.map(row => row.name), [{ name: 'Accuracy', data: data.benchmarks.map(row => row.accuracy) },
              { name: 'Macro F1', data: data.benchmarks.map(row => row.macro_f1) }], true, true)} label="Validation metrics by model" theme={theme} height={310} expandable />
            <details><summary>View validation benchmarks</summary><div className="table-wrap"><table><thead><tr><th>Model</th><th>Accuracy</th><th>Macro F1</th></tr></thead><tbody>{data.benchmarks.map(row => <tr key={row.name}><th scope="row">{row.name}</th><td>{percent(row.accuracy, 2)}</td><td>{row.macro_f1.toFixed(4)}</td></tr>)}</tbody></table></div></details>
            <div className="notice"><div><strong>Why V4 was selected</strong><p>V4 had the highest validation Macro F1 among the saved benchmarks ({data.validation_macro_f1.toFixed(4)}). Validation Macro F1 weighted every expression class equally and also guided checkpoint selection.</p></div></div>
          </section>
          <section className="panel"><SectionHeading title="Training history" subtitle="Values from training_history_v4.npz." />
            <div className="tab-strip">{['Macro F1', 'Accuracy', 'Loss'].map(item => <button key={item} aria-pressed={history === item} onClick={() => setHistory(item)}>{item}</button>)}</div>
            <Chart option={timeChart(h.val_macro_f1.map((_, i) => i + 1), history === 'Macro F1'
              ? [{ name: 'Validation Macro F1', data: h.val_macro_f1 }]
              : history === 'Accuracy' ? [{ name: 'Training', data: h.accuracy }, { name: 'Validation', data: h.val_accuracy }]
              : [{ name: 'Training', data: h.loss }, { name: 'Validation', data: h.val_loss }],
            history, 'Epoch', true, history === 'Accuracy')} label={history === 'Macro F1' ? 'Validation Macro F1' : `${history} by epoch`} theme={theme} height={300} expandable />
          </section>
        </div>
        <section className="panel"><SectionHeading title="CNN V4 architecture" subtitle="A temporal Conv1D network followed by an eight-class softmax." /><Diagram architecture />
          <dl className="stats">{[['Training examples', integer(data.training_samples)], ['Training actors', data.training_actors ?? 'Unavailable'],
            ['Feature channels', data.feature_channels], ['Parameters', integer(data.parameters)]].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
        </section>
        <div className="notice warning"><div><strong>Evaluation scope</strong><p>These results describe acted speech and a small held-out group. Performance on spontaneous speech is unknown.</p></div></div>
      </>}
  </>
}
