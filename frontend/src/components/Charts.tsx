import { useEffect, useRef, useState } from 'react'
import { init, use, type EChartsCoreOption } from 'echarts/core'
import { LineChart, BarChart, HeatmapChart } from 'echarts/charts'
import { DataZoomComponent, GridComponent, TooltipComponent, VisualMapComponent, LegendComponent, AriaComponent } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'
import { Maximize2, Minimize2 } from 'lucide-react'
import type { Waveform } from '../types'

use([LineChart, BarChart, HeatmapChart, DataZoomComponent, GridComponent, TooltipComponent,
  VisualMapComponent, LegendComponent, AriaComponent, CanvasRenderer])

const palette = (light: boolean) => ({
  text: light ? '#42554a' : '#abbcb1', grid: light ? '#d3ded5' : '#2e4037',
  surface: light ? '#f7faf7' : '#192820', ink: light ? '#183429' : '#e3eee6',
  colors: light ? ['#287052', '#956617', '#517a88'] : ['#a5d5b7', '#e6b876', '#84aeb8'],
})

type Point = number | null
type Series = { name: string; data: Point[] }
type Options = Record<string, unknown>
type StudioOption = EChartsCoreOption & {
  xAxis?: Options; yAxis?: Options; tooltip?: Options; legend?: Options; visualMap?: Options
  dataZoom?: Options[]
}
const markTime = (value: number) => `${value.toFixed(2)} s`

export function timeChart(x: number[], series: Series[], y: string, xLabel: string, zoom = true, percent = false): StudioOption {
  return {
    grid: { left: 57, right: 12, top: series.length > 1 ? 47 : 25, bottom: zoom ? 65 : 42 },
    tooltip: { trigger: 'axis', valueFormatter: (value: unknown) => typeof value === 'number' ? value.toFixed(4) : '—' },
    legend: series.length > 1 ? { top: 2 } : undefined,
    xAxis: { type: 'value', name: xLabel, nameLocation: 'middle', nameGap: 24, min: x[0], max: x[x.length - 1],
      splitNumber: 4, axisLabel: { formatter: xLabel === 'Time (s)' ? markTime : undefined } },
    yAxis: { type: 'value', name: y, scale: !percent, axisLabel: percent ? { formatter: (v: number) => Math.round(v * 100) + '%' } : undefined },
    dataZoom: zoom ? [{ type: 'inside', xAxisIndex: 0, zoomOnMouseWheel: 'ctrl', moveOnMouseWheel: false },
      { type: 'slider', xAxisIndex: 0, height: 12, bottom: 7, showDetail: false }] : undefined,
    series: series.map(s => ({ name: s.name, type: 'line', showSymbol: false, connectNulls: false,
      lineStyle: { width: 1.7 }, data: x.map((value, i) => [value, s.data[i]]) })),
  }
}

export function waveChart(wave: Waveform, duration: number): StudioOption {
  const times = wave.envelope.map((_, i) => wave.start + i * wave.step)
  const result = timeChart(times, [{ name: 'Upper envelope', data: wave.envelope.map(p => p[1]) },
    { name: 'Lower envelope', data: wave.envelope.map(p => p[0]) }], 'Amplitude', 'Time (s)')
  return { ...result, xAxis: { ...result.xAxis, min: 0, max: duration }, yAxis: { ...result.yAxis, min: -1, max: 1 } }
}

export function spectralChart(time: number[], matrix: number[][], yAxisName: string, unit: string): StudioOption {
  const values = matrix.flat()
  const min = Math.min(...values), max = Math.max(...values)
  return {
    grid: { left: 55, right: 16, top: 30, bottom: 57 },
    tooltip: { formatter: (item: { value: [number, number, number] }) => {
      const [x, y, value] = item.value
      return `${markTime(time[x])} · ${yAxisName} ${y + 1}<br/>${value.toFixed(2)} ${unit}`
    } },
    xAxis: { type: 'category', data: time.map(markTime), axisLabel: { interval: Math.ceil(time.length / 5) - 1 } },
    yAxis: { type: 'category', name: yAxisName, data: matrix.map((_, i) => i + 1),
      axisLabel: { interval: Math.ceil(matrix.length / 7) - 1 } },
    series: [{ type: 'heatmap', data: matrix.flatMap((row, y) => row.map((value, x) => [x, y, value])) }],
    visualMap: { min, max: max === min ? min + 1 : max, orient: 'horizontal', calculable: false,
      left: 'center', top: 1, itemHeight: 72, itemWidth: 8,
      text: [max.toFixed(0), min.toFixed(0)],
      inRange: { color: ['#1a2926', '#294941', '#547b62', '#a5c996', '#eed59d'] } },
    dataZoom: [{ type: 'inside', zoomOnMouseWheel: 'ctrl', moveOnMouseWheel: false },
      { type: 'slider', height: 12, bottom: 9, showDetail: false }],
  }
}

export function confusionChart(labels: string[], matrix: number[][]): StudioOption {
  const short = ['Neu', 'Calm', 'Happy', 'Sad', 'Angry', 'Fear', 'Disg', 'Surp']
  const maximum = Math.max(1, ...matrix.flat())
  return {
    grid: { left: 58, right: 15, top: 30, bottom: 86 },
    tooltip: { formatter: ({ value: [x, y, count] }: { value: [number, number, number] }) =>
      `Actual ${labels[y]} → Predicted ${labels[x]}<br/>${count} recordings` },
    visualMap: { min: 0, max: maximum, left: 'center', bottom: 2, orient: 'horizontal', text: [String(maximum), '0'],
      inRange: { color: ['#273936', '#567e68', '#c5e5ba'] }, itemHeight: 95, itemWidth: 8 },
    xAxis: { type: 'category', name: 'Predicted', nameLocation: 'middle', nameGap: 36, data: short,
      axisLabel: { interval: 0, rotate: 33 } },
    yAxis: { type: 'category', name: 'Actual', data: short, inverse: true },
    series: [{ type: 'heatmap', label: { show: true }, data: matrix.flatMap((row, y) =>
      row.map((count, x) => ({ value: [x, y, count], label: { color: count > maximum * .53 ? '#16281c' : '#f1f6ef' } }))) }],
  }
}

export function barChart(labels: readonly string[], series: Series[], percentAxis = true, wideLabels = false): StudioOption {
  return {
    grid: { left: wideLabels ? 119 : 75, right: 16, top: series.length > 1 ? 37 : 13, bottom: 25 },
    legend: series.length > 1 ? { top: 0 } : undefined,
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, valueFormatter: (v: unknown) =>
      percentAxis && typeof v === 'number' ? (v * 100).toFixed(2) + '%' : String(v) },
    xAxis: { type: 'value', min: 0, max: percentAxis ? 1 : undefined,
      minInterval: percentAxis ? undefined : 1, splitNumber: 4,
      axisLabel: percentAxis ? { formatter: (v: number) => (v * 100).toFixed(0) + '%' } : undefined },
    yAxis: { type: 'category', inverse: true, data: labels, axisLabel: { interval: 0 } },
    series: series.map(s => ({ type: 'bar', name: s.name, data: s.data,
      barMaxWidth: 11, itemStyle: { borderRadius: [0, 2, 2, 0] } })),
  }
}

export function Chart({ option, label, theme, height = 300, expandable = false }: { option: StudioOption; label: string; theme: string; height?: number; expandable?: boolean }) {
  const host = useRef<HTMLDivElement>(null)
  const handle = useRef<ReturnType<typeof init> | null>(null)
  const modal = useRef<HTMLDialogElement>(null)
  const [expanded, setExpanded] = useState(false)

  useEffect(() => {
    const element = host.current
    if (!element) return
    const chart = init(element, undefined, { renderer: 'canvas' })
    handle.current = chart
    const observer = new ResizeObserver(() => chart.resize())
    observer.observe(element)
    return () => { observer.disconnect(); chart.dispose(); handle.current = null }
  }, [expanded])

  useEffect(() => {
    const p = palette(theme === 'light')
    const axes = (axis?: Options) => ({
      axisLine: { lineStyle: { color: p.grid } }, splitLine: { lineStyle: { color: p.grid } },
      nameTextStyle: { color: p.text }, ...axis,
      axisLabel: { color: p.text, fontSize: 11, ...axis?.axisLabel as Options | undefined },
    })
    handle.current?.setOption({
      ...option, backgroundColor: 'transparent', color: p.colors, animation: false,
      textStyle: { color: p.text, fontFamily: 'Segoe UI, sans-serif' },
      aria: { enabled: true, label: { description: label } },
      tooltip: { backgroundColor: p.surface, borderColor: p.grid, textStyle: { color: p.ink }, ...option.tooltip },
      legend: option.legend ? { textStyle: { color: p.text }, ...option.legend } : undefined,
      visualMap: option.visualMap ? { textStyle: { color: p.text }, ...option.visualMap } : undefined,
      dataZoom: option.dataZoom?.map(zoom => zoom.type === 'slider' ? {
        ...zoom, borderColor: p.grid, backgroundColor: p.surface, fillerColor: p.colors[0] + '34',
        handleStyle: { color: p.colors[0], borderColor: p.colors[0] },
        dataBackground: { lineStyle: { color: p.colors[0] }, areaStyle: { color: p.grid } },
        selectedDataBackground: { lineStyle: { color: p.colors[0] }, areaStyle: { color: p.grid } },
      } : zoom),
      xAxis: axes(option.xAxis), yAxis: axes(option.yAxis),
    }, { notMerge: true })
  }, [option, theme, label, expanded])

  useEffect(() => {
    if (expanded && modal.current && !modal.current.open) modal.current.showModal()
  }, [expanded])

  const figure = <div ref={host} className="chart-host" style={{ height: expanded ? 'min(70vh, 680px)' : height }} role="img" aria-label={label} />
  if (expanded) return <dialog className="chart-modal" ref={modal} onClose={() => setExpanded(false)}>
    <header><h2>{label}</h2><button className="icon-button" aria-label="Exit fullscreen visualization" onClick={() => modal.current?.close()}><Minimize2 size={19} /></button></header>{figure}
  </dialog>
  return <div className="chart-shell">{expandable && <button className="icon-button chart-expand" aria-label={`Fullscreen ${label}`} onClick={() => setExpanded(true)}><Maximize2 size={16} /></button>}{figure}</div>
}
