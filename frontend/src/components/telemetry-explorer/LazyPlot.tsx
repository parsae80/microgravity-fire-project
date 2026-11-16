'use client'

import { memo } from 'react'
// Plotly is already part of the Flame in Freefall frontend stack.
// @ts-ignore: Some projects have @types/react-plotly.js, others use local declarations.
import createPlotlyComponent from 'react-plotly.js/factory'
// @ts-ignore: plotly.js-dist-min commonly ships without its own TypeScript declaration.
import Plotly from 'plotly.js-dist-min'

const Plot = createPlotlyComponent(Plotly)

export interface PlotPoint {
  customdata?: unknown
  x?: number | string
  y?: number | string
}

export interface LazyPlotProps {
  data: Array<Record<string, unknown>>
  layout: Record<string, unknown>
  onClick?: (point: PlotPoint) => void
  onHover?: (point: PlotPoint) => void
  onUnhover?: () => void
  onRelayout?: (data: Record<string, unknown>) => void
}

function LazyPlot({ data, layout, onClick, onHover, onUnhover, onRelayout }: LazyPlotProps) {
  return (
    <Plot
      data={data}
      layout={{ ...layout, autosize: true }}
      config={{ responsive: true, displaylogo: false, scrollZoom: false, modeBarButtonsToRemove: ['lasso2d', 'select2d'] }}
      style={{ width: '100%', height: '100%' }}
      useResizeHandler
      onClick={onClick ? (e: { points?: PlotPoint[] }) => { if (e.points?.[0]) onClick(e.points[0]) } : undefined}
      onHover={onHover ? (e: { points?: PlotPoint[] }) => { if (e.points?.[0]) onHover(e.points[0]) } : undefined}
      onUnhover={onUnhover}
      onRelayout={onRelayout}
    />
  )
}

export default memo(LazyPlot)
