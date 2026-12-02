import type { Analysis, BatchRow, Demo, Evaluation, Features } from './types'

export const AUDIO_LIMIT = 20 * 1024 ** 2
export const BATCH_LIMIT = 60 * 1024 ** 2
export const MAX_FILES = 12
export const AUDIO_TYPES = '.wav,.flac,.ogg,.mp3'

async function request(path: string, config?: RequestInit) {
  let response: Response
  try { response = await fetch('/api' + path, config) }
  catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new Error('The local Studio service could not be reached. Check that VoxSense is running.')
  }
  if (!response.ok) {
    const body = await response.json().catch(() => null)
    throw new Error(typeof body?.detail === 'string' ? body.detail : `The Studio service returned an error (${response.status}).`)
  }
  return response
}

export const fetchDemos = (signal?: AbortSignal): Promise<Demo[]> => request('/demos', { signal }).then(r => r.json())
export const loadDemo = (id: string, signal?: AbortSignal): Promise<Analysis> => request('/demos/' + id, { method: 'POST', signal }).then(r => r.json())
export const fetchEvaluation = (signal?: AbortSignal): Promise<Evaluation> => request('/model', { signal }).then(r => r.json())
export const fetchFeatures = (id: string, index: number, signal?: AbortSignal): Promise<Features> => request(`/analysis/${id}/features?window=${index}`, { signal }).then(r => r.json())
export const release = (id: string) => request('/analysis/' + id, { method: 'DELETE' })
export const audioUrl = (id: string) => `/api/analysis/${id}/audio`
export const pdf = (id: string) => request(`/analysis/${id}/report`).then(r => r.blob())
export const csv = (rows: BatchRow[]) => request('/batch/export', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(rows) }).then(r => r.blob())
export const errorText = (error: unknown) => error instanceof Error ? error.message : 'The operation could not be completed.'

export function upload(file: File, keep = true, signal?: AbortSignal): Promise<Analysis> {
  if (file.size > AUDIO_LIMIT) return Promise.reject(new Error('Audio files can be at most 20 MiB.'))
  if (!/\.(wav|flac|ogg|mp3)$/i.test(file.name)) return Promise.reject(new Error('Choose a WAV, FLAC, OGG, or MP3 file.'))
  const query = new URLSearchParams({ filename: file.name, keep: String(keep) })
  return request('/analysis?' + query, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: file, signal }).then(r => r.json())
}

export function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
