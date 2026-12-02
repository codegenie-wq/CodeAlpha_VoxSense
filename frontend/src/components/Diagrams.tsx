import { AudioLines, Binary, Boxes, Cable, ChartNoAxesColumnIncreasing, Layers3, Mic2, Scaling, ScanLine, Waves } from 'lucide-react'

const process = [
  [Mic2, 'Capture', 'Local audio'], [Waves, 'Preprocess', 'Mono · 22.05 kHz'],
  [ScanLine, 'Extract', '130 × 85 matrix'], [Boxes, 'Classify', 'Temporal CNN V4'],
  [ChartNoAxesColumnIncreasing, 'Present', 'Eight model scores'],
] as const
const network = [
  [Scaling, 'Input', '130 frames × 85 channels'], [Layers3, 'Conv blocks', '64, 64, then 96 channels'],
  [Cable, 'Global pooling', 'Average and max'], [Binary, 'Dense head', '96 units · softmax output'],
] as const

export function Diagram({ architecture = false }: { architecture?: boolean }) {
  return <ol className={`diagram ${architecture ? 'architecture' : ''}`}>
    {(architecture ? network : process).map(([Icon, title, detail]) => <li key={title}>
      <span className="diagram-icon"><Icon size={20} strokeWidth={1.6} /></span><strong>{title}</strong><small>{detail}</small>
    </li>)}
  </ol>
}

export function DatasetArt({ kind }: { kind: 'ravdess' | 'cremad' }) {
  return <div className={`dataset-art ${kind}`} aria-hidden="true"><AudioLines size={38} strokeWidth={1} /><i /><i /><i /></div>
}
