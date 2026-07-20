import {
  Box,
  Check,
  Combine,
  Eraser,
  Move3d,
  Paintbrush,
  Split,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import type { TaskLabel } from '@/data/tasks'
import type { ThreeDObjectType, ThreeDTool } from '../types'

type ThreeDToolbarProps = {
  activeTool: ThreeDTool
  canEraseSegmentation: boolean
  drawingObjectType: ThreeDObjectType
  labels: TaskLabel[]
  mergeMode: boolean
  mergeSelectionCount: number
  onDrawingObjectTypeChange: (objectType: ThreeDObjectType) => void
  onMergeAction: () => void
  selectedLabel: TaskLabel
  onSelectLabel: (label: TaskLabel) => void
  onSplitModeToggle: () => void
  onToolChange: (tool: ThreeDTool) => void
  splitMode: boolean
}

export function ThreeDToolbar({
  activeTool,
  canEraseSegmentation,
  drawingObjectType,
  labels,
  mergeMode,
  mergeSelectionCount,
  onDrawingObjectTypeChange,
  onMergeAction,
  selectedLabel,
  onSelectLabel,
  onSplitModeToggle,
  onToolChange,
  splitMode,
}: ThreeDToolbarProps) {
  const [open, setOpen] = useState(false)
  const [segmentationOpen, setSegmentationOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [segmentationSearch, setSegmentationSearch] = useState('')
  const filteredLabels = useMemo(() => {
    const keyword = search.trim().toLowerCase()
    return keyword
      ? labels.filter((label) => label.name.toLowerCase().includes(keyword))
      : labels
  }, [labels, search])
  const filteredSegmentationLabels = useMemo(() => {
    const keyword = segmentationSearch.trim().toLowerCase()
    return keyword
      ? labels.filter((label) => label.name.toLowerCase().includes(keyword))
      : labels
  }, [labels, segmentationSearch])

  return (
    <aside className="flex min-h-0 flex-row items-center justify-center rounded-lg border border-primary/40 bg-card p-2 lg:flex-col lg:justify-start lg:gap-2">
      <Button
        type="button"
        variant={activeTool === 'move' ? 'default' : 'outline'}
        size="icon"
        className="size-9"
        aria-label="移动视图"
        title="移动视图"
        onClick={() => onToolChange('move')}
      >
        <Move3d className="size-4" aria-hidden="true" />
      </Button>

      <div className="hidden h-px w-7 bg-border lg:block" />

      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant={activeTool === 'cuboid' ? 'default' : 'outline'}
            size="icon"
            className="size-9"
            aria-label="绘制立方体"
            title="绘制立方体"
            onClick={() => onToolChange('cuboid')}
          >
            <Box className="size-4" aria-hidden="true" />
          </Button>
        </PopoverTrigger>
        <PopoverContent side="right" align="start" className="w-64">
          <div className="space-y-3">
            <div>
              <p className="text-sm font-medium">立方体标签</p>
              <p className="mt-1 text-xs text-muted-foreground">
                选择标签后在点云中单击创建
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
              value={search}
              className="h-9 w-full rounded-md border bg-background px-3 text-sm outline-none transition placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
              placeholder="搜索标签"
              onChange={(event) => setSearch(event.target.value)}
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
                      onToolChange('cuboid')
                      setOpen(false)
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
                      <Check
                        className="size-4 text-primary"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                )
              })}
            </div>
          </div>
        </PopoverContent>
      </Popover>

      <Popover open={segmentationOpen} onOpenChange={setSegmentationOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant={activeTool === 'pointcloud' ? 'default' : 'outline'}
            size="icon"
            className="size-9"
            aria-label="分割点云"
            title="分割点云"
          >
            <Paintbrush className="size-4" aria-hidden="true" />
          </Button>
        </PopoverTrigger>
        <PopoverContent side="right" align="start" className="w-64">
          <div className="space-y-3">
            <div>
              <p className="text-sm font-medium">点云分割标签</p>
              <p className="mt-1 text-xs text-muted-foreground">
                逐点绘制套索，点击起点闭合
              </p>
            </div>
            <input
              value={segmentationSearch}
              className="h-9 w-full rounded-md border bg-background px-3 text-sm outline-none transition placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
              placeholder="搜索标签"
              onChange={(event) => setSegmentationSearch(event.target.value)}
            />
            <div className="scrollbar-thin max-h-64 space-y-2 overflow-y-auto pr-1">
              {filteredSegmentationLabels.map((label) => (
                <button
                  key={label.id}
                  type="button"
                  className={cn(
                    'flex w-full items-center justify-between rounded-md border bg-background px-3 py-2 text-left text-sm transition hover:bg-accent',
                    label.id === selectedLabel.id &&
                      'border-primary bg-primary/10',
                  )}
                  onClick={() => {
                    onSelectLabel(label)
                    onToolChange('pointcloud')
                    setSegmentationOpen(false)
                  }}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <span
                      className="size-3 rounded-sm"
                      style={{ backgroundColor: label.color }}
                    />
                    <span className="truncate">{label.name}</span>
                  </span>
                  {label.id === selectedLabel.id && (
                    <Check className="size-4 text-primary" aria-hidden="true" />
                  )}
                </button>
              ))}
            </div>
          </div>
        </PopoverContent>
      </Popover>

      <Button
        type="button"
        variant={activeTool === 'eraser' ? 'default' : 'outline'}
        size="icon"
        className="size-9"
        disabled={!canEraseSegmentation}
        title={
          canEraseSegmentation
            ? '擦除当前点云分割'
            : '请先选择一个点云分割对象'
        }
        onClick={() =>
          onToolChange(activeTool === 'eraser' ? 'move' : 'eraser')
        }
      >
        <Eraser className="size-4" aria-hidden="true" />
      </Button>

      <div className="hidden h-px w-7 bg-border lg:block" />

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
    </aside>
  )
}
