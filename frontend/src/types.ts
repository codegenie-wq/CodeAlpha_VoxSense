export const labels = ['Neutral', 'Calm', 'Happy', 'Sad', 'Angry', 'Fearful', 'Disgust', 'Surprised'] as const
export type Expression = typeof labels[number]
export type Score = { label: Expression; value: number }
export type Segment = { start: number; end: number; scores: Score[] | null }
export type Metadata = { name: string; duration: number; sample_rate: number; channels: number; format: string; bytes: number; rms: number; peak: number }
export type Waveform = { start: number; step: number; envelope: [number, number][] }
export type Analysis = { id: string | null; metadata: Metadata; scores: Score[]; segments: Segment[]; seconds: number; original: Waveform | null; prepared: Waveform | null }
export type Features = { frames: number; channels: number; time: number[]; mel: number[][]; mfcc: number[][]; delta: number[][]; rms: number[]; pitch: (number | null)[]; centroid: number[]; bandwidth: number[] }
export type Demo = { id: string; label: Expression; file: string }
export type BatchRow = { name: string; status: 'Scored' | 'Error'; scores: Score[]; duration?: number; windows?: number; error?: string }
export type QueueItem = {
  id: string; name: string; size: number; file?: File
  state: 'Pending' | 'Processing' | BatchRow['status']; row?: BatchRow
}
export type Evaluation = {
  validation_accuracy: number; validation_macro_f1: number; validation_samples: number
  test_accuracy: number; test_precision: number; test_recall: number; test_macro_f1: number; test_samples: number
  training_samples: number; test_actors: number | null; validation_actors: number | null; training_actors: number | null
  feature_channels: number; feature_frames: number; parameters: number
  labels: Expression[]; confusion_matrix: number[][]
  per_class: { label: Expression; precision: number; recall: number; f1: number; support: number }[]
  benchmarks: { name: string; accuracy: number; macro_f1: number }[]
  history: Record<'accuracy' | 'val_accuracy' | 'loss' | 'val_loss' | 'val_macro_f1', number[]>
}
