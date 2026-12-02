import type { Score } from './types'

export const ranked = (scores: Score[]) => [...scores].sort((a, b) => b.value - a.value)
export const percent = (value: number, places = 1) => (value * 100).toFixed(places) + '%'
export const seconds = (value: number) => value.toFixed(2) + ' s'
export const integer = (value: number) => value.toLocaleString('en-US')
export const dbfs = (value: number) => value > 0 ? (20 * Math.log10(value)).toFixed(1) + ' dBFS' : '−∞ dBFS'
export const playerTime = (value: number) => `${Math.floor(value / 60)}:${String(Math.floor(value % 60)).padStart(2, '0')}`
