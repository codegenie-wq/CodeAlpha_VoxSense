import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Activity, AudioLines, BookOpen, ChevronRight, Columns2, Layers3, Menu, Moon, RadioTower, Sun, Workflow, X } from 'lucide-react'
import { LazyMotion, MotionConfig, domAnimation, m } from 'framer-motion'
import { release } from './api'
import { Busy, LocalLabel } from './components/UI'
import { StudioContext, type Theme, type Workspace } from './session'
import { Speech } from './pages/Speech'
import type { Analysis, QueueItem } from './types'

const Laboratory = lazy(() => import('./pages/Laboratory'))
const Compare = lazy(() => import('./pages/Compare'))
const Batch = lazy(() => import('./pages/Batch'))
const Model = lazy(() => import('./pages/Model'))
const About = lazy(() => import('./pages/About'))
const destinations = [
  { id: 'studio', name: 'Speech Studio', icon: AudioLines },
  { id: 'laboratory', name: 'Acoustic Laboratory', icon: Activity },
  { id: 'compare', name: 'Recording Comparison', icon: Columns2 },
  { id: 'batch', name: 'Batch Intelligence', icon: Layers3 },
  { id: 'model', name: 'Model Intelligence', icon: Workflow },
  { id: 'about', name: 'Methodology & About', icon: BookOpen },
] as const
const pages = { studio: Speech, laboratory: Laboratory, compare: Compare, batch: Batch, model: Model, about: About }

function route(): Workspace {
  const part = location.hash.slice(1)
  return destinations.find(d => d.id === part)?.id ?? 'studio'
}

export function App() {
  const [page, setPage] = useState(route)
  const [theme, setTheme] = useState<Theme>(() => localStorage.getItem('vox-theme') === 'light' ? 'light' : 'dark')
  const [menu, setMenu] = useState(false)
  const [active, select] = useState<Analysis | null>(null)
  const [history, setHistory] = useState<Analysis[]>([])
  const [compareA, setCompareA] = useState<Analysis | null | undefined>(undefined)
  const [compareB, setCompareB] = useState<Analysis | null>(null)
  const [queue, setQueue] = useState<QueueItem[]>([])
  const navTrigger = useRef<HTMLButtonElement>(null)
  const current = destinations.find(item => item.id === page)!
  const Page = pages[page]

  useEffect(() => {
    const update = () => {
      setPage(route()); setMenu(false); window.scrollTo(0, 0)
      document.getElementById('main-content')?.focus({ preventScroll: true })
    }
    window.addEventListener('hashchange', update)
    return () => window.removeEventListener('hashchange', update)
  }, [])
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    localStorage.setItem('vox-theme', theme)
  }, [theme])
  useEffect(() => { document.title = `${current.name} · VoxSense` }, [current.name])
  useEffect(() => {
    if (!menu) return
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setMenu(false); navTrigger.current?.focus() }
    }
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [menu])

  const go = (target: Workspace) => { location.hash = target; setMenu(false) }
  const remember = (analysis: Analysis) => setHistory(previous =>
    [analysis, ...previous.filter(item => item.id !== analysis.id)].slice(0, 12))
  const clear = () => {
    for (const recording of history) if (recording.id) void release(recording.id).catch(() => undefined)
    select(null); setHistory([]); setCompareA(undefined); setCompareB(null); setQueue([])
  }

  return <StudioContext.Provider value={{ theme, active, select, history, remember, clear, go,
    compareA, compareB, setCompareA, setCompareB, queue, setQueue }}>
    <MotionConfig reducedMotion="user">
      <LazyMotion features={domAnimation}>
      <a className="skip" href="#main-content" onClick={event => {
        event.preventDefault(); document.getElementById('main-content')?.focus()
      }}>Skip to content</a>
      {menu && <button className="backdrop" aria-label="Close workspace navigation" onClick={() => setMenu(false)} />}
      <aside className={`rail ${menu ? 'rail-open' : ''}`} id="navigation">
        <a href="#studio" className="brand" onClick={() => setMenu(false)}>
          <img src="/mark.svg" alt="" width="42" height="42" />
          <span><strong>VoxSense</strong><small>STUDIO EDITION</small></span>
        </a>
        <nav aria-label="Workspace" className="workspace-nav">
          <p className="eyebrow">Workspace</p>
          {destinations.map(({ id, name, icon: Icon }) => <a key={id} href={'#' + id} onClick={() => setMenu(false)}
            aria-current={id === page ? 'page' : undefined}><Icon size={18} strokeWidth={1.75} /> <span>{name}</span></a>)}
        </nav>
        <div className="rail-foot"><RadioTower size={19} strokeWidth={1.65} /><div><strong>CNN V4</strong><small>Acoustic expression model</small></div></div>
      </aside>
      <div className="work-area">
        <header className="topbar">
          <div className="breadcrumb">
            <button ref={navTrigger} className="icon-button nav-toggle" aria-expanded={menu} aria-controls="navigation" aria-label={menu ? 'Close navigation' : 'Open navigation'} onClick={() => setMenu(!menu)}>{menu ? <X size={20} /> : <Menu size={20} />}</button>
            <span className="breadcrumb-parent">Workspace</span><ChevronRight className="breadcrumb-divider" size={14} /><strong>{current.name}</strong>
          </div>
          <div className="top-actions"><LocalLabel />
            <button className="icon-button theme-toggle" aria-label={theme === 'dark' ? 'Use light theme' : 'Use dark theme'} title={theme === 'dark' ? 'Use light theme' : 'Use dark theme'} onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>
              {theme === 'dark' ? <Sun size={19} /> : <Moon size={19} />}
            </button>
          </div>
        </header>
        <main className="workspace" id="main-content" tabIndex={-1}>
          <m.div key={page} initial={{ opacity: .76 }} animate={{ opacity: 1 }} transition={{ duration: .18 }}>
            <Suspense fallback={<Busy>Opening workspace</Busy>}><Page /></Suspense>
          </m.div>
          <footer className="workspace-footer"><span>VoxSense Studio</span><span>CodeAlpha · Machine Learning Internship Task 2</span></footer>
        </main>
      </div>
      </LazyMotion>
    </MotionConfig>
  </StudioContext.Provider>
}
