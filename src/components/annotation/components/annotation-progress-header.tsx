import {
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  LoaderCircle,
  Pause,
  Play,
  Redo2,
  Save,
  SkipBack,
  SkipForward,
  Undo2,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Slider } from '@/components/ui/slider'
import type { AnnotationSaveStatus } from '@/components/annotation/hooks/use-annotation-persistence'

type AnnotationProgressHeaderProps = {
  canRedo: boolean
  canUndo: boolean
  currentFrame: number
  filename?: string
  isPlaying: boolean
  onFrameChange: (frame: number) => void
  onExport?: () => void
  onFirstFrame: () => void
  onLastFrame: () => void
  onNextFrame: () => void
  onPrevFrame: () => void
  onRedo: () => void
  onSave: () => void
  onTogglePlay: () => void
  onUndo: () => void
  redoName?: string
  saveError?: string
  saveStatus: AnnotationSaveStatus
  totalFrames: number
  undoName?: string
}

/** 2D、3D 与时序工作区共用的帧进度和历史操作头部。 */
export function AnnotationProgressHeader({
  canRedo,
  canUndo,
  currentFrame,
  filename,
  isPlaying,
  onFrameChange,
  onExport,
  onFirstFrame,
  onLastFrame,
  onNextFrame,
  onPrevFrame,
  onRedo,
  onSave,
  onTogglePlay,
  onUndo,
  redoName,
  saveError,
  saveStatus,
  totalFrames,
  undoName,
}: AnnotationProgressHeaderProps) {
  const canGoPrev = currentFrame > 1
  const canGoNext = currentFrame < totalFrames
  const canPlay = totalFrames > 1
  // Radix 在 min === max 时无法计算 Thumb 的边缘补偿。
  const sliderMax = Math.max(totalFrames, 2)

  return (
    <div className="flex shrink-0 flex-col gap-3 border-b border-primary/40 pb-3 lg:flex-row lg:items-end lg:justify-between lg:pb-4">
      <div className="min-w-0 flex-1 lg:min-w-52">
        {filename && (
          <p className="mt-1 truncate text-xs text-muted-foreground">
            {filename}
          </p>
        )}
        <div className="mt-2 flex min-w-0 items-center gap-3">
          <Slider
            aria-label="选择帧"
            aria-valuetext={`第 ${currentFrame} 帧，共 ${totalFrames} 帧`}
            className="min-w-0 flex-1 data-disabled:opacity-100 lg:max-w-72"
            disabled={!canPlay}
            max={sliderMax}
            min={1}
            step={1}
            value={[currentFrame]}
            onValueChange={([frame = currentFrame]) => onFrameChange(frame)}
          />
          <span className="shrink-0 text-xs text-muted-foreground">
            {currentFrame}/{totalFrames}
          </span>
        </div>
      </div>

      <div className="flex max-w-full shrink-0 flex-nowrap items-center gap-2 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] lg:pb-0 [&::-webkit-scrollbar]:hidden">
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="size-8"
          disabled={!canUndo}
          title={`撤销${undoName ? `：${undoName}` : ''}（Ctrl/Cmd+Z）`}
          onClick={onUndo}
        >
          <Undo2 className="size-4" aria-hidden="true" />
        </Button>
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="size-8"
          disabled={!canRedo}
          title={`重做${redoName ? `：${redoName}` : ''}（Ctrl/Cmd+Shift+Z 或 Ctrl/Cmd+Y）`}
          onClick={onRedo}
        >
          <Redo2 className="size-4" aria-hidden="true" />
        </Button>
        <Button
          type="button"
          variant={isPlaying ? 'secondary' : 'default'}
          size="sm"
          disabled={!canPlay}
          onClick={onTogglePlay}
        >
          {isPlaying ? (
            <Pause className="size-4" aria-hidden="true" />
          ) : (
            <Play className="size-4" aria-hidden="true" />
          )}
          {isPlaying ? '暂停' : '播放'}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={!canGoPrev}
          onClick={onFirstFrame}
        >
          <SkipBack className="size-4" aria-hidden="true" />
          第一帧
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={!canGoPrev}
          onClick={onPrevFrame}
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
          上一帧
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={!canGoNext}
          onClick={onNextFrame}
        >
          下一帧
          <ChevronRight className="size-4" aria-hidden="true" />
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={!canGoNext}
          onClick={onLastFrame}
        >
          最后一帧
          <SkipForward className="size-4" aria-hidden="true" />
        </Button>
        {onExport && (
          <Button type="button" variant="outline" size="sm" onClick={onExport}>
            <Download className="size-4" aria-hidden="true" />
            导出
          </Button>
        )}
        <Button
          type="button"
          size="sm"
          variant={saveStatus === 'saved' ? 'secondary' : 'default'}
          disabled={saveStatus === 'saving'}
          title={
            saveStatus === 'error' ? saveError : '保存全部标注到当前浏览器'
          }
          onClick={onSave}
        >
          {saveStatus === 'saving' ? (
            <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          ) : saveStatus === 'saved' ? (
            <Check className="size-4" aria-hidden="true" />
          ) : (
            <Save className="size-4" aria-hidden="true" />
          )}
          {saveStatus === 'saving'
            ? '保存中'
            : saveStatus === 'saved'
              ? '已保存'
              : saveStatus === 'error'
                ? '重试保存'
                : '保存'}
        </Button>
      </div>
    </div>
  )
}
