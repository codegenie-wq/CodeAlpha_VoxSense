import { createContext, useContext, type Dispatch, type SetStateAction } from 'react'
import type { Analysis, QueueItem } from './types'

export type Theme = 'dark' | 'light'
export type Workspace = 'studio' | 'laboratory' | 'compare' | 'batch' | 'model' | 'about'
export type Session = {
  theme: Theme
  active: Analysis | null
  history: Analysis[]
  remember: (analysis: Analysis) => void
  select: (analysis: Analysis | null) => void
  clear: () => void
  go: (page: Workspace) => void
  compareA: Analysis | null | undefined
  compareB: Analysis | null
  setCompareA: (analysis: Analysis | null) => void
  setCompareB: (analysis: Analysis | null) => void
  queue: QueueItem[]
  setQueue: Dispatch<SetStateAction<QueueItem[]>>
}
export const StudioContext = createContext<Session | null>(null)
export function useStudio() {
  const session = useContext(StudioContext)
  if (!session) throw new Error('The Studio session is unavailable.')
  return session
}
