import { BookOpen, Fingerprint, RadioTower, ShieldCheck } from 'lucide-react'
import { DatasetArt, Diagram } from '../components/Diagrams'
import { PageHeading, SectionHeading } from '../components/UI'

const descriptors = [
  ['MFCC', 'Forty coefficients summarize spectral shape in each short audio frame.'],
  ['Delta MFCC', 'Forty additional channels describe how those coefficients change over time.'],
  ['Energy', 'Log RMS captures signal strength. An energy threshold excludes near-silent windows.'],
  ['Pitch & spectrum', 'YIN, zero-crossing rate, centroid and bandwidth characterize periodicity and spectral shape.'],
]

export default function About() {
  return <>
    <PageHeading eyebrow="Research notes" title="Methodology & About">How VoxSense turns recorded speech into interpretable acoustic features and model scores.</PageHeading>
    <section className="panel"><SectionHeading title="From audio to prediction" subtitle="Every inference step runs locally."><RadioTower size={21} /></SectionHeading><Diagram />
      <p className="hint">Audio is mixed to mono, resampled to 22,050 Hz, and trimmed at quiet edges. Three-second windows are zero-padded when needed and normalized with the saved training statistics.</p>
    </section>
    <section className="panel"><SectionHeading title="Dataset sources" subtitle="Both corpora contain acted speech." /><div className="split-grid">
      <article className="editorial-card"><DatasetArt kind="ravdess" /><h3>RAVDESS</h3><p>Acted audio-only speech used for training, validation, and the final held-out test. Speakers were kept separate between splits.</p><a href="https://zenodo.org/records/1188976" target="_blank" rel="noreferrer">Livingstone &amp; Russo (2018)</a><small>CC BY-NC-SA 4.0 · Local demos use existing files</small></article>
      <article className="editorial-card"><DatasetArt kind="cremad" /><h3>CREMA-D</h3><p>Additional acted utterances broadened the training split for CNN V4. Validation and test remained RAVDESS.</p><a href="https://github.com/CheyneyComputerScience/CREMA-D" target="_blank" rel="noreferrer">Cao et al. (2014)</a><small>Dataset information and licensing from the maintainers</small></article>
    </div></section>
    <section className="panel"><SectionHeading title="Feature engineering" subtitle="The model input contains 130 frames across 85 acoustic channels." />
      <div className="feature-notes">{descriptors.map(([name, copy]) => <article key={name}><Fingerprint size={19} /><h3>{name}</h3><p>{copy}</p></article>)}</div>
    </section>
    <section className="panel"><SectionHeading title="Training and evaluation"><BookOpen size={21} /></SectionHeading><Diagram architecture />
      <div className="split-grid methods"><div><h3>Augmentation and architecture</h3><p>Pitch shift, time stretch, and additive noise augmented RAVDESS training samples. CNN V4 combines three temporal convolution blocks, global pooling, and a dense classifier.</p></div>
        <div><h3>Speaker-independent evaluation</h3><p>RAVDESS splits hold out actor identities. Validation Macro F1 guided checkpoint selection. The final test reports accuracy and macro-averaged scores across eight classes.</p></div></div>
      <details><summary>Project development milestones</summary><p>Classical baselines established a reference. CNN V3 expanded the acoustic representation. CNN V4 added CREMA-D training data. Studio Edition introduces a local React and FastAPI interface to the same model.</p></details>
    </section>
    <section className="panel responsible"><SectionHeading title="Responsible use"><ShieldCheck size={21} /></SectionHeading>
      <p>VoxSense predicts vocal expression categories. A recording cannot establish someone’s actual emotional state. Softmax scores are uncalibrated model outputs.</p>
      <p>The evaluation used acted speech. Performance on spontaneous speech remains unknown. This is an educational demo unsuitable for clinical, surveillance, hiring, or psychological assessment.</p>
    </section>
    <section className="panel"><SectionHeading title="Technology and attribution" subtitle="CodeAlpha Machine Learning Internship Task 2" />
      <ul className="tech-list">{['React', 'TypeScript', 'Vite', 'Tailwind CSS', 'Framer Motion', 'Web Audio', 'Apache ECharts', 'FastAPI', 'TensorFlow', 'Librosa', 'ReportLab'].map(tech => <li key={tech}>{tech}</li>)}</ul></section>
  </>
}
