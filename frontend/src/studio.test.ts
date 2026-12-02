import { afterEach, describe, expect, it, vi } from 'vitest'
import { AUDIO_LIMIT, fetchFeatures, upload } from './api'
import { percent, playerTime, ranked } from './format'
import { encodeWav } from './recording'
import { labels } from './types'

afterEach(() => vi.unstubAllGlobals())

describe('Studio recording', () => {
  it('encodes mono PCM WAV and clips samples to the legal signal range', () => {
    const data = encodeWav([Float32Array.of(-2, 0), Float32Array.of(2)], 48000)
    const bytes = new Uint8Array(data)
    const view = new DataView(data)
    expect(new TextDecoder().decode(bytes.slice(0, 4))).toBe('RIFF')
    expect(new TextDecoder().decode(bytes.slice(8, 12))).toBe('WAVE')
    expect(view.getUint16(22, true)).toBe(1)
    expect(view.getUint32(24, true)).toBe(48000)
    expect(view.getUint32(40, true)).toBe(6)
    expect(view.getInt16(44, true)).toBe(-32768)
    expect(view.getInt16(48, true)).toBe(32767)
  })

  it('caps recorded PCM at sixty seconds', () => {
    const data = encodeWav([new Float32Array(100)], 1)
    expect(new DataView(data).getUint32(40, true)).toBe(120)
  })
})

describe('Studio API client', () => {
  it('rejects unsupported or oversized audio before contacting the API', async () => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    await expect(upload(new File([], 'track.aac'))).rejects.toThrow('Choose a WAV')
    await expect(upload(new File([new Uint8Array(AUDIO_LIMIT + 1)], 'track.wav'))).rejects.toThrow('20 MiB')
    expect(fetch).not.toHaveBeenCalled()
  })

  it('sends audio only to the local API and preserves file name and batch retention', async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json({ id: null }))
    vi.stubGlobal('fetch', fetch)
    const sample = new File(['RIFF'], 'take & two.wav')
    await upload(sample, false)
    const [url, config] = fetch.mock.calls[0]
    expect(url).toBe('/api/analysis?filename=take+%26+two.wav&keep=false')
    expect(config.body).toBe(sample)
    expect(config.headers['Content-Type']).toBe('application/octet-stream')
  })

  it('shows the API error for an expired recording', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ detail: 'Recording expired.' }, { status: 404 })))
    await expect(fetchFeatures('sample', 0)).rejects.toThrow('Recording expired.')
  })
})

it('ranks all eight labels without mutating the class order and formats scores consistently', () => {
  const scores = labels.map((label, index) => ({ label, value: index / 28 }))
  expect(ranked(scores).map(score => score.label)).toEqual([...labels].reverse())
  expect(scores.map(score => score.label)).toEqual([...labels])
  expect(percent(.5875, 2)).toBe('58.75%')
  expect(playerTime(61)).toBe('1:01')
})
