import {
  Box,
  Brush,
  Check,
  Circle,
  Combine,
  MousePointer2,
  Pentagon,
  CirclePile,
  RotateCcw,
  Slash,
  Split,
  Square,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import type { CanvasLabel, CanvasTool, DrawingObjectType } from '../types'

type CanvasToolbarProps = {
  activeTool: CanvasTool
  drawingObjectType: DrawingObjectType
  labels: CanvasLabel[]
  mergeMode: boolean
  mergeSelectionCount: number
  selectedLabel: CanvasLabel
  onDrawingObjectTypeChange: (objectType: DrawingObjectType) => void
  onMergeAction: () => void
  onResetViewport: () => void
  onSelectLabel: (label: CanvasLabel) => void
  onSplitModeToggle: () => void
  onToolChange: (tool: CanvasTool) => void
  splitMode: boolean
}

export function CanvasToolbar({
  activeTool,
  drawingObjectType,
  labels,
  mergeMode,
  mergeSelectionCount,
  selectedLabel,
  onDrawingObjectTypeChange,
  onMergeAction,
  onResetViewport,
  onSelectLabel,
  onSplitModeToggle,
  onToolChange,
  splitMode,
}: CanvasToolbarProps) {
  const [labelSearch, setLabelSearch] = useState('')
  const [labelPopoverOpen, setLabelPopoverOpen] = useState(false)
  const [labelTool, setLabelTool] = useState<CanvasTool>('rectangle')
  const filteredLabels = useMemo(() => {
    const keyword = labelSearch.trim().toLowerCase()

    if (!keyword) return labels

    return labels.filter((label) => label.name.toLowerCase().includes(keyword))
  }, [labelSearch, labels])
  const labelContent = (
    <div className="space-y-3">
      <div>
        <p className="text-sm font-medium">
          {labelTool === 'ellipse'
            ? '椭圆标签'
            : labelTool === 'mask'
              ? '笔刷标签'
              : labelTool === 'cuboid'
                ? '立方体标签'
                : labelTool === 'polygon'
                  ? '多边形标签'
                  : labelTool === 'polyline'
                    ? '线标签'
                    : labelTool === 'points'
                      ? '点标签'
                      : '矩形标签'}
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          选择后会自动进入
          {labelTool === 'ellipse'
            ? '椭圆'
            : labelTool === 'mask'
              ? '笔刷'
              : labelTool === 'cuboid'
                ? '立方体'
                : labelTool === 'polygon'
                  ? '多边形'
                  : labelTool === 'polyline'
                    ? '线'
                    : labelTool === 'points'
                      ? '点'
                      : '矩形'}
          绘制模式
        </p>
      </div>
      <div className="grid grid-cols-2 rounded-md border bg-muted p-1">
        {(['shape', 'track'] as const).map((objectType) => (
          <button
            key={objectType}
            type="button"
            className={cn(
              'rounded-sm px-2 py-1.5 text-sm transition',
              drawingObjectType === objectType
                ? 'bg-background text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground',
            )}
            onClick={() => onDrawingObjectTypeChange(objectType)}
          >
            {objectType === 'shape' ? '形状' : '轨迹'}
          </button>
        ))}
      </div>
      <input
        value={labelSearch}
        className="h-9 w-full rounded-md border bg-background px-3 text-sm outline-none transition placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
        placeholder="搜索标签"
        onChange={(event) => setLabelSearch(event.target.value)}
      />
      <div className="scrollbar-thin max-h-64 space-y-2 overflow-y-auto pr-1">
        {filteredLabels.map((label) => {
          const selected = label.id === selectedLabel.id

          return (
            <button
              key={label.id}
              type="button"
              className={cn(
                'flex w-full items-center justify-between rounded-md border bg-background px-3 py-2 text-left text-sm transition hover:bg-accent',
                selected && 'border-primary bg-primary/10',
              )}
              onClick={() => {
                onSelectLabel(label)
                onToolChange(labelTool)
                setLabelPopoverOpen(false)
              }}
            >
              <span className="flex min-w-0 items-center gap-2">
                <span
                  className="size-3 rounded-sm"
                  style={{ backgroundColor: label.color }}
                />
                <span className="truncate">{label.name}</span>
              </span>
              {selected && (
                <span className="rounded-md bg-secondary px-2 py-0.5 text-xs font-medium text-secondary-foreground">
                  当前
                </span>
              )}
            </button>
          )
        })}
        {filteredLabels.length === 0 && (
          <div className="rounded-md border border-dashed bg-background p-3 text-center text-sm text-muted-foreground">
            没有匹配的标签
          </div>
        )}
      </div>
    </div>
  )

  return (
    <aside className="flex min-h-0 justify-start overflow-x-auto rounded-lg border border-primary/40 p-2 [-ms-overflow-style:none] [scrollbar-width:none] lg:justify-center lg:overflow-hidden [&::-webkit-scrollbar]:hidden">
      <div className="flex flex-row items-center gap-2 lg:h-full lg:flex-col">
        <Button
          type="button"
          variant={activeTool === 'cursor' ? 'default' : 'outline'}
          size="icon"
          className="size-9"
          title="移动"
          onClick={() => onToolChange('cursor')}
        >
          <MousePointer2 className="size-4" aria-hidden="true" />
        </Button>

        <Button
          type="button"
          variant="outline"
          size="icon"
          className="size-9"
          title="重置图片位置"
          onClick={onResetViewport}
        >
          <RotateCcw className="size-4" aria-hidden="true" />
        </Button>

        <div className="mx-1 h-8 w-px shrink-0 bg-border lg:my-1 lg:h-px lg:w-7" />

        <Popover
          open={labelPopoverOpen && labelTool === 'rectangle'}
          onOpenChange={(open) => {
            setLabelTool('rectangle')
            setLabelPopoverOpen(open)
          }}
        >
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant={activeTool === 'rectangle' ? 'default' : 'outline'}
              size="icon"
              className="size-9"
              title="绘制矩形"
              onClick={() => {
                setLabelTool('rectangle')
                onToolChange('rectangle')
              }}
            >
              <Square className="size-4" aria-hidden="true" />
            </Button>
          </PopoverTrigger>
          <PopoverContent side="right" align="start" className="w-64">
            {labelContent}
          </PopoverContent>
        </Popover>

        <Popover
          open={labelPopoverOpen && labelTool === 'cuboid'}
          onOpenChange={(open) => {
            setLabelTool('cuboid')
            setLabelPopoverOpen(open)
          }}
        >
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant={activeTool === 'cuboid' ? 'default' : 'outline'}
              size="icon"
              className="size-9"
              title="绘制立方体"
              onClick={() => {
                setLabelTool('cuboid')
                onToolChange('cuboid')
              }}
            >
              <Box className="size-4" aria-hidden="true" />
            </Button>
          </PopoverTrigger>
          <PopoverContent side="right" align="start" className="w-64">
            {labelContent}
          </PopoverContent>
        </Popover>

        <Popover
          open={labelPopoverOpen && labelTool === 'ellipse'}
          onOpenChange={(open) => {
            setLabelTool('ellipse')
            setLabelPopoverOpen(open)
          }}
        >
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant={activeTool === 'ellipse' ? 'default' : 'outline'}
              size="icon"
              className="size-9"
              title="绘制椭圆"
              onClick={() => {
                setLabelTool('ellipse')
                onToolChange('ellipse')
              }}
            >
              <Circle className="size-4" aria-hidden="true" />
            </Button>
          </PopoverTrigger>
          <PopoverContent side="right" align="start" className="w-64">
            {labelContent}
          </PopoverContent>
        </Popover>

        <Popover
          open={labelPopoverOpen && labelTool === 'mask'}
          onOpenChange={(open) => {
            setLabelTool('mask')
            setLabelPopoverOpen(open)
          }}
        >
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant={activeTool === 'mask' ? 'default' : 'outline'}
              size="icon"
              className="size-9"
              title="绘制笔刷 mask"
              onClick={() => {
                setLabelTool('mask')
                onToolChange('mask')
              }}
            >
              <Brush className="size-4" aria-hidden="true" />
            </Button>
          </PopoverTrigger>
          <PopoverContent side="right" align="start" className="w-64">
            {labelContent}
          </PopoverContent>
        </Popover>

        <Popover
          open={labelPopoverOpen && labelTool === 'polygon'}
          onOpenChange={(open) => {
            setLabelTool('polygon')
            setLabelPopoverOpen(open)
          }}
        >
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant={activeTool === 'polygon' ? 'default' : 'outline'}
              size="icon"
              className="size-9"
              title="绘制多边形"
              onClick={() => {
                setLabelTool('polygon')
                onToolChange('polygon')
              }}
            >
              <Pentagon className="size-4" aria-hidden="true" />
            </Button>
          </PopoverTrigger>
          <PopoverContent side="right" align="start" className="w-64">
            {labelContent}
          </PopoverContent>
        </Popover>

        <Popover
          open={labelPopoverOpen && labelTool === 'polyline'}
          onOpenChange={(open) => {
            setLabelTool('polyline')
            setLabelPopoverOpen(open)
          }}
        >
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant={activeTool === 'polyline' ? 'default' : 'outline'}
              size="icon"
              className="size-9"
              title="绘制线"
              onClick={() => {
                setLabelTool('polyline')
                onToolChange('polyline')
              }}
            >
              <Slash className="size-4" aria-hidden="true" />
            </Button>
          </PopoverTrigger>
          <PopoverContent side="right" align="start" className="w-64">
            {labelContent}
          </PopoverContent>
        </Popover>

        <Popover
          open={labelPopoverOpen && labelTool === 'points'}
          onOpenChange={(open) => {
            setLabelTool('points')
            setLabelPopoverOpen(open)
          }}
        >
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant={activeTool === 'points' ? 'default' : 'outline'}
              size="icon"
              className="size-9"
              title="绘制点"
              onClick={() => {
                setLabelTool('points')
                onToolChange('points')
              }}
            >
              <CirclePile className="size-4" aria-hidden="true" />
            </Button>
          </PopoverTrigger>
          <PopoverContent side="right" align="start" className="w-64">
            {labelContent}
          </PopoverContent>
        </Popover>

        <div className="mx-1 h-8 w-px shrink-0 bg-border lg:my-1 lg:h-px lg:w-7" />

        <Button
          type="button"
          variant={mergeMode ? 'default' : 'outline'}
          size="icon"
          className="size-9"
          title={
            mergeMode
              ? `完成合并（已选择 ${mergeSelectionCount} 个）`
              : '开始合并形状或轨迹'
          }
          onClick={onMergeAction}
        >
          {mergeMode ? (
            <Check className="size-4" aria-hidden="true" />
          ) : (
            <Combine className="size-4" aria-hidden="true" />
          )}
        </Button>

        <Button
          type="button"
          variant={splitMode ? 'default' : 'outline'}
          size="icon"
          className="size-9"
          title={splitMode ? '退出分割轨迹' : '开始分割轨迹'}
          onClick={onSplitModeToggle}
        >
          <Split className="size-4" aria-hidden="true" />
        </Button>
      </div>
    </aside>
  )
}
