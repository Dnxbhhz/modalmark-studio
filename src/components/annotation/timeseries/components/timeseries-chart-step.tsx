import * as d3 from 'd3'
import { Trash2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { createId } from '@/lib/id'
import type {
  TimeseriesAnnotation,
  TimeseriesChartPoint,
  TimeseriesFieldMapping,
  TimeseriesLabel,
} from '../types'
import {
  buildChartPoints,
  formatTimeValue,
  toComparableTime,
} from '../utils/timeseries-data'

type TimeseriesChartStepProps = {
  annotations: TimeseriesAnnotation[]
  data: unknown[]
  labels: TimeseriesLabel[]
  mapping: TimeseriesFieldMapping
  onAnnotationsChange: (annotations: TimeseriesAnnotation[]) => void
}

type ChartSeries = {
  color: string
  field: string
  key: string
  name: string
  points: TimeseriesChartPoint[]
}

type AnnotationContextMenu = {
  annotationId: string
  x: number
  y: number
}

const SERIES_COLORS = [
  '#72c4ff',
  '#ffb86c',
  '#7ee787',
  '#d2a8ff',
  '#ff7b72',
  '#56d4dd',
  '#f2cc60',
  '#7dd3fc',
]

function createSeries(
  points: TimeseriesChartPoint[],
  mapping: TimeseriesFieldMapping,
) {
  const groups = mapping.groupField
    ? [...new Set(points.map((point) => point.group))]
    : ['default']
  const result: ChartSeries[] = []
  mapping.valueFields.forEach((field) => {
    groups.forEach((group) => {
      const seriesPoints = points.filter(
        (point) =>
          point.group === group && Number.isFinite(point.values[field]),
      )
      if (seriesPoints.length === 0) return
      result.push({
        color: SERIES_COLORS[result.length % SERIES_COLORS.length]!,
        field,
        key: `${group}::${field}`,
        name: mapping.groupField ? `${group} / ${field}` : field,
        points: seriesPoints,
      })
    })
  })
  return result
}

/** D3 主图支持新建区间、移动区间、调整边界和概览窗口缩放。 */
export function TimeseriesChartStep({
  annotations,
  data,
  labels,
  mapping,
  onAnnotationsChange,
}: TimeseriesChartStepProps) {
  const chartRef = useRef<HTMLDivElement>(null)
  const [selectedLabelId, setSelectedLabelId] = useState(labels[0]?.id ?? '')
  const [overviewDomain, setOverviewDomain] = useState<
    [number, number] | null | undefined
  >(undefined)
  const [contextMenu, setContextMenu] = useState<AnnotationContextMenu | null>(
    null,
  )
  const [chartSizeVersion, setChartSizeVersion] = useState(0)
  const points = useMemo(() => buildChartPoints(data, mapping), [data, mapping])

  const effectiveSelectedLabelId = labels.some(
    (label) => label.id === selectedLabelId,
  )
    ? selectedLabelId
    : (labels[0]?.id ?? '')

  useEffect(() => {
    const container = chartRef.current
    if (!container) return
    const observer = new ResizeObserver(() =>
      setChartSizeVersion((version) => version + 1),
    )
    observer.observe(container)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (!contextMenu) return
    const closeMenu = () => setContextMenu(null)
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeMenu()
    }
    window.addEventListener('pointerdown', closeMenu)
    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('blur', closeMenu)
    window.addEventListener('resize', closeMenu)
    window.addEventListener('scroll', closeMenu, true)
    return () => {
      window.removeEventListener('pointerdown', closeMenu)
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('blur', closeMenu)
      window.removeEventListener('resize', closeMenu)
      window.removeEventListener('scroll', closeMenu, true)
    }
  }, [contextMenu])

  useEffect(() => {
    const container = chartRef.current
    if (!container || points.length === 0 || !mapping.timeField) return
    d3.select(container).selectAll('*').remove()

    const margin = { bottom: 24, left: 56, right: 20, top: 42 }
    const overviewHeight = 64
    const overviewGap = 34
    const fullWidth = Math.max(container.clientWidth, 480)
    const fullHeight = Math.max(container.clientHeight, 420)
    const width = Math.max(fullWidth - margin.left - margin.right, 1)
    const height = Math.max(
      fullHeight - margin.top - margin.bottom - overviewGap - overviewHeight,
      160,
    )
    const overviewTop = margin.top + height + overviewGap
    const fullStart = points[0]!.time
    const rawFullEnd = points.at(-1)!.time
    const fullEnd = rawFullEnd === fullStart ? fullStart + 1 : rawFullEnd
    const fullDomain: [number, number] = [fullStart, fullEnd]
    const initialDomain: [number, number] = [
      fullStart,
      fullStart + (fullEnd - fullStart) / 2,
    ]
    // 首次只展示前半段，让概览窗的可拖拽选区更容易被发现。
    const activeDomain =
      overviewDomain === undefined
        ? initialDomain
        : overviewDomain &&
            overviewDomain[0] >= fullStart &&
            overviewDomain[1] <= fullEnd &&
            overviewDomain[0] < overviewDomain[1]
          ? overviewDomain
          : fullDomain
    const visiblePoints = points.filter(
      (point) => point.time >= activeDomain[0] && point.time <= activeDomain[1],
    )
    const ySource = visiblePoints.length > 0 ? visiblePoints : points
    const visibleValues = ySource.flatMap((point) =>
      mapping.valueFields
        .map((field) => point.values[field])
        .filter((value): value is number => Number.isFinite(value)),
    )
    const allValues = points.flatMap((point) =>
      mapping.valueFields
        .map((field) => point.values[field])
        .filter((value): value is number => Number.isFinite(value)),
    )
    if (allValues.length === 0) return
    const yExtent = d3.extent(
      visibleValues.length ? visibleValues : allValues,
    ) as [number, number]
    const overviewExtent = d3.extent(allValues) as [number, number]
    const yPadding = Math.max((yExtent[1] - yExtent[0]) * 0.08, 1)
    const overviewPadding = Math.max(
      (overviewExtent[1] - overviewExtent[0]) * 0.08,
      1,
    )
    const x = d3.scaleLinear(activeDomain, [0, width])
    const overviewX = d3.scaleLinear([fullStart, fullEnd], [0, width])
    const y = d3.scaleLinear(
      [yExtent[0] - yPadding, yExtent[1] + yPadding],
      [height, 0],
    )
    const overviewY = d3.scaleLinear(
      [
        overviewExtent[0] - overviewPadding,
        overviewExtent[1] + overviewPadding,
      ],
      [overviewHeight, 0],
    )
    const svg = d3
      .select(container)
      .append('svg')
      .attr('class', 'size-full select-none')
      .attr('viewBox', `0 0 ${fullWidth} ${fullHeight}`)
    const clipId = `timeseries-clip-${createId()}`
    svg
      .append('defs')
      .append('clipPath')
      .attr('id', clipId)
      .append('rect')
      .attr('width', width)
      .attr('height', height)
    const main = svg
      .append('g')
      .attr('transform', `translate(${margin.left},${margin.top})`)
    const channelLayer = main.append('g').attr('clip-path', `url(#${clipId})`)
    const creatorLayer = main.append('g')
    const regionLayer = main.append('g')
    const overview = svg
      .append('g')
      .attr('transform', `translate(${margin.left},${overviewTop})`)
    overview
      .append('rect')
      .attr('width', width)
      .attr('height', overviewHeight)
      .attr('fill', 'transparent')
      .attr('stroke', 'var(--border)')

    const chartSeries = createSeries(points, mapping)
    chartSeries.forEach((series) => {
      const line = d3
        .line<TimeseriesChartPoint>()
        .defined((point) => Number.isFinite(point.values[series.field]))
        .x((point) => x(point.time))
        .y((point) => y(point.values[series.field]!))
      channelLayer
        .append('path')
        .datum(series.points)
        .attr('fill', 'none')
        .attr('stroke', series.color)
        .attr('stroke-width', 1.8)
        .attr('d', line)
      const overviewLine = d3
        .line<TimeseriesChartPoint>()
        .defined((point) => Number.isFinite(point.values[series.field]))
        .x((point) => overviewX(point.time))
        .y((point) => overviewY(point.values[series.field]!))
      overview
        .append('path')
        .datum(series.points)
        .attr('fill', 'none')
        .attr('stroke', series.color)
        .attr('stroke-opacity', 0.72)
        .attr('stroke-width', 1.2)
        .attr('d', overviewLine)
    })

    const legend = svg
      .append('g')
      .attr('transform', `translate(${margin.left},16)`)
    chartSeries.slice(0, 8).forEach((series, index) => {
      const item = legend
        .append('g')
        .attr(
          'transform',
          `translate(${(index % 4) * 150},${Math.floor(index / 4) * 16})`,
        )
      item
        .append('line')
        .attr('x2', 18)
        .attr('stroke', series.color)
        .attr('stroke-width', 2)
      item
        .append('text')
        .attr('x', 24)
        .attr('y', 4)
        .attr('fill', 'currentColor')
        .attr('font-size', 11)
        .text(series.name)
    })

    const formatAxisTime = (value: d3.NumberValue) =>
      formatTimeValue(Number(value))
    main
      .append('g')
      .attr('transform', `translate(0,${height})`)
      .call(
        d3
          .axisBottom(x)
          .ticks(Math.max(2, width / 120))
          .tickFormat(formatAxisTime),
      )
    main.append('g').call(d3.axisLeft(y).ticks(Math.max(2, height / 70)))
    overview
      .append('g')
      .attr('transform', `translate(0,${overviewHeight})`)
      .call(
        d3
          .axisBottom(overviewX)
          .ticks(Math.max(2, width / 180))
          .tickFormat(formatAxisTime),
      )
    svg
      .selectAll('.domain, .tick line')
      .attr('stroke', 'currentColor')
      .attr('opacity', 0.18)
    svg
      .selectAll('.tick text')
      .attr('fill', 'currentColor')
      .attr('opacity', 0.65)

    annotations.forEach((annotation) => {
      const start = toComparableTime(annotation.startTime)
      const end = toComparableTime(annotation.endTime)
      if (!Number.isFinite(start) || !Number.isFinite(end)) return
      const label = labels.find((item) => item.id === annotation.labelId)
      const color = label?.color ?? '#1677ff'
      const overviewStart = overviewX(Math.min(start, end))
      const overviewEnd = overviewX(Math.max(start, end))
      overview
        .append('rect')
        .attr('x', overviewStart)
        .attr('width', Math.max(overviewEnd - overviewStart, 1))
        .attr('height', overviewHeight)
        .attr('fill', color)
        .attr('fill-opacity', 0.18)
        .attr('stroke', color)
        .attr('pointer-events', 'none')

      const range: [number, number] = [
        Math.max(0, x(Math.min(start, end))),
        Math.min(width, x(Math.max(start, end))),
      ]
      if (range[1] < 0 || range[0] > width || range[0] >= range[1]) return
      const brush = d3
        .brushX<unknown>()
        .extent([
          [0, 0],
          [width, height],
        ])
        .on('end', (event) => {
          if (!event.sourceEvent || !event.selection) return
          const [first, second] = event.selection as [number, number]
          if (Math.abs(second - first) < 2) return
          const dateBased = points[0]?.dateBased ?? false
          const toStorage = (value: number) =>
            dateBased ? new Date(value).toISOString() : value
          onAnnotationsChange(
            annotations.map((item) =>
              item.id === annotation.id
                ? {
                    ...item,
                    endTime: toStorage(x.invert(Math.max(first, second))),
                    startTime: toStorage(x.invert(Math.min(first, second))),
                  }
                : item,
            ),
          )
        })
      const group = regionLayer.append('g').call(brush).call(brush.move, range)
      group.selectAll('.overlay').style('pointer-events', 'none')
      group
        .selectAll('.selection')
        .attr('fill', color)
        .attr('fill-opacity', 0.28)
        .attr('stroke', color)
        .style('cursor', 'move')
        .on('contextmenu', (event: MouseEvent) => {
          event.preventDefault()
          event.stopPropagation()
          setContextMenu({
            annotationId: annotation.id,
            // 右侧和底部预留菜单尺寸，避免菜单超出视口。
            x: Math.max(8, Math.min(event.clientX, window.innerWidth - 152)),
            y: Math.max(8, Math.min(event.clientY, window.innerHeight - 48)),
          })
        })
      group
        .selectAll('.handle')
        .attr('fill', color)
        .attr('fill-opacity', 0.85)
        .style('cursor', 'ew-resize')
    })

    const creatorBrush = d3
      .brushX<unknown>()
      .extent([
        [0, 0],
        [width, height],
      ])
      .on('end', (event) => {
        if (!event.selection || !effectiveSelectedLabelId) return
        const [first, second] = event.selection as [number, number]
        if (Math.abs(second - first) < 2) return
        const dateBased = points[0]?.dateBased ?? false
        const toStorage = (value: number) =>
          dateBased ? new Date(value).toISOString() : value
        onAnnotationsChange([
          ...annotations,
          {
            endTime: toStorage(x.invert(Math.max(first, second))),
            id: `annotation-${createId()}`,
            labelId: effectiveSelectedLabelId,
            startTime: toStorage(x.invert(Math.min(first, second))),
            type: 'range',
          },
        ])
        creatorBrushGroup.call(creatorBrush.move, null)
      })
    const creatorBrushGroup = creatorLayer.append('g').call(creatorBrush)
    creatorBrushGroup
      .selectAll('.selection')
      .attr(
        'fill',
        labels.find((item) => item.id === effectiveSelectedLabelId)?.color ??
          '#1677ff',
      )
      .attr('fill-opacity', 0.2)

    const overviewBrush = d3
      .brushX<unknown>()
      .extent([
        [0, 0],
        [width, overviewHeight],
      ])
      .on('end', (event) => {
        if (!event.sourceEvent) return
        if (!event.selection) {
          setOverviewDomain(null)
          return
        }
        const [first, second] = event.selection as [number, number]
        if (Math.abs(second - first) < 2) return
        setOverviewDomain([
          overviewX.invert(Math.min(first, second)),
          overviewX.invert(Math.max(first, second)),
        ])
      })
    overview
      .append('g')
      .call(overviewBrush)
      .call(overviewBrush.move, [
        overviewX(activeDomain[0]),
        overviewX(activeDomain[1]),
      ])
  }, [
    annotations,
    chartSizeVersion,
    labels,
    mapping,
    onAnnotationsChange,
    overviewDomain,
    points,
    effectiveSelectedLabelId,
  ])

  const selectedLabel = labels.find(
    (label) => label.id === effectiveSelectedLabelId,
  )
  const hasChartData = Boolean(
    mapping.timeField && mapping.valueFields.length > 0 && points.length > 0,
  )

  return (
    <div className="relative flex size-full min-h-0 flex-col gap-3 overflow-y-auto lg:overflow-hidden">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b pb-3">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2 sm:gap-3">
          <span className="text-sm text-muted-foreground">当前标签</span>
          <select
            value={effectiveSelectedLabelId}
            className="h-9 min-w-0 flex-1 rounded-md border bg-background px-3 text-sm outline-none sm:min-w-48 sm:flex-none"
            onChange={(event) => setSelectedLabelId(event.target.value)}
          >
            {labels.map((label) => (
              <option key={label.id} value={label.id}>
                {label.name || '未命名标签'}
              </option>
            ))}
          </select>
          {selectedLabel && (
            <Badge variant="outline" className="gap-2">
              <span
                className="size-2.5 rounded-sm"
                style={{ backgroundColor: selectedLabel.color }}
              />
              {selectedLabel.name || '未命名标签'}
            </Badge>
          )}
        </div>
        <p className="hidden text-xs text-muted-foreground md:block">
          拖拽主图创建区间，拖动已有区间可移动或调整边界
        </p>
      </div>

      {hasChartData ? (
        <div className="grid min-h-[40rem] flex-none grid-rows-[minmax(26rem,1fr)_minmax(12rem,auto)] gap-3 lg:min-h-0 lg:flex-1 lg:grid-cols-[minmax(0,1fr)_18rem] lg:grid-rows-1">
          <div
            ref={chartRef}
            className="min-h-[26rem] overflow-hidden rounded-md border bg-background p-2 text-foreground"
          />
          <aside className="flex min-h-48 max-h-72 flex-col rounded-md border bg-background lg:max-h-none lg:min-h-0">
            <div className="flex h-11 shrink-0 items-center justify-between border-b px-3">
              <span className="text-sm font-semibold">标注结果</span>
              <Badge variant="secondary">{annotations.length}</Badge>
            </div>
            <div className="scrollbar-thin min-h-0 flex-1 space-y-2 overflow-y-auto p-2">
              {annotations.map((annotation) => {
                const label = labels.find(
                  (item) => item.id === annotation.labelId,
                )
                return (
                  <div
                    key={annotation.id}
                    className="flex items-start justify-between gap-2 rounded-md border p-3"
                  >
                    <div className="min-w-0">
                      <Badge variant="outline" className="gap-2">
                        <span
                          className="size-2.5 rounded-sm"
                          style={{ backgroundColor: label?.color ?? '#1677ff' }}
                        />
                        {label?.name || '未命名标签'}
                      </Badge>
                      <p className="mt-2 text-xs leading-5 text-muted-foreground">
                        {formatTimeValue(annotation.startTime)}
                        <br />
                        {formatTimeValue(annotation.endTime)}
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-8 shrink-0 text-destructive"
                      onClick={() =>
                        onAnnotationsChange(
                          annotations.filter(
                            (item) => item.id !== annotation.id,
                          ),
                        )
                      }
                    >
                      <Trash2 className="size-4" aria-hidden="true" />
                    </Button>
                  </div>
                )
              })}
              {annotations.length === 0 && (
                <p className="py-10 text-center text-sm text-muted-foreground">
                  暂无标注
                </p>
              )}
            </div>
          </aside>
        </div>
      ) : (
        <div className="grid min-h-80 flex-1 place-items-center rounded-md border border-dashed text-sm text-muted-foreground">
          当前字段映射没有可绘制的数据
        </div>
      )}

      {contextMenu && (
        <div
          className="fixed z-50 w-36 overflow-hidden rounded-md border bg-popover p-1 text-sm text-popover-foreground shadow-md"
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onContextMenu={(event) => event.preventDefault()}
          onPointerDown={(event) => event.stopPropagation()}
        >
          <button
            type="button"
            className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-destructive transition hover:bg-accent"
            onClick={() => {
              onAnnotationsChange(
                annotations.filter(
                  (annotation) => annotation.id !== contextMenu.annotationId,
                ),
              )
              setContextMenu(null)
            }}
          >
            <Trash2 className="size-4" aria-hidden="true" />
            删除标注
          </button>
        </div>
      )}
    </div>
  )
}
