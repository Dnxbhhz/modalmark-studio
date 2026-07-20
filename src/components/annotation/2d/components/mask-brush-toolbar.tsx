import {
  Brush,
  Check,
  Circle,
  Eraser,
  Eye,
  EyeOff,
  Minus,
  Pentagon,
  Plus,
  Square,
  X,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Slider } from '@/components/ui/slider'
import { cn } from '@/lib/utils'
import type { MaskBrushForm, MaskBrushTool } from '../hooks/use-mask-tool'

type MaskBrushToolbarProps = {
  blockedTools: Record<'eraser' | 'polygon-minus', boolean>
  brushForm: MaskBrushForm
  brushSize: number
  currentTool: MaskBrushTool
  hidden: boolean
  onCancel: () => void
  onContinue: () => void
  onFinish: () => void
  onHiddenChange: (value: boolean) => void
  onRemoveUnderlyingPixelsChange: (value: boolean) => void
  onSizeChange: (value: number) => void
  onToolChange: (tool: MaskBrushTool) => void
  onBrushFormChange: (form: MaskBrushForm) => void
  removeUnderlyingPixels: boolean
  visible: boolean
}

export function MaskBrushToolbar({
  blockedTools,
  brushForm,
  brushSize,
  currentTool,
  hidden,
  onCancel,
  onContinue,
  onFinish,
  onHiddenChange,
  onRemoveUnderlyingPixelsChange,
  onSizeChange,
  onToolChange,
  onBrushFormChange,
  removeUnderlyingPixels,
  visible,
}: MaskBrushToolbarProps) {
  if (!visible) return null

  return (
    <div
      className="absolute bottom-5 left-1/2 z-30 flex -translate-x-1/2 items-center gap-2 rounded-md border bg-popover px-2 py-2 text-popover-foreground shadow-xl"
      onMouseDown={(event) => event.stopPropagation()}
    >
      <Button size="icon" className="size-8" title="完成" onClick={onFinish}>
        <Check className="size-4" aria-hidden="true" />
      </Button>
      <Button
        size="icon"
        variant="outline"
        className="size-8"
        title="完成并继续创建下一个 mask"
        onClick={onContinue}
      >
        <Plus className="size-4" aria-hidden="true" />
      </Button>
      <Button
        size="icon"
        variant="outline"
        className="size-8"
        title="取消"
        onClick={onCancel}
      >
        <X className="size-4" aria-hidden="true" />
      </Button>

      <div className="h-6 w-px bg-border" />

      <Button
        size="icon"
        variant={currentTool === 'brush' ? 'default' : 'outline'}
        className="size-8"
        title="画笔"
        onClick={() => onToolChange('brush')}
      >
        <Brush className="size-4" aria-hidden="true" />
      </Button>
      <Button
        size="icon"
        variant={currentTool === 'eraser' ? 'default' : 'outline'}
        className="size-8"
        disabled={blockedTools.eraser}
        title="橡皮擦"
        onClick={() => onToolChange('eraser')}
      >
        <Eraser className="size-4" aria-hidden="true" />
      </Button>
      <Button
        size="icon"
        variant={currentTool === 'polygon-plus' ? 'default' : 'outline'}
        className="size-8"
        title="多边形增加"
        onClick={() => onToolChange('polygon-plus')}
      >
        <span className="relative flex size-4 items-center justify-center">
          <Pentagon className="size-4" aria-hidden="true" />
          <Plus className="absolute -right-1 -top-1 size-2.5" aria-hidden="true" />
        </span>
      </Button>
      <Button
        size="icon"
        variant={currentTool === 'polygon-minus' ? 'default' : 'outline'}
        className="size-8"
        disabled={blockedTools['polygon-minus']}
        title="多边形减少"
        onClick={() => onToolChange('polygon-minus')}
      >
        <span className="relative flex size-4 items-center justify-center">
          <Pentagon className="size-4" aria-hidden="true" />
          <Minus className="absolute -right-1 -top-1 size-2.5" aria-hidden="true" />
        </span>
      </Button>

      <div className="h-6 w-px bg-border" />

      {(currentTool === 'brush' || currentTool === 'eraser') && (
        <>
          <Button
            size="icon"
            variant={brushForm === 'circle' ? 'default' : 'outline'}
            className="size-8"
            title="圆形笔触"
            onClick={() => onBrushFormChange('circle')}
          >
            <Circle className="size-4" aria-hidden="true" />
          </Button>
          <Button
            size="icon"
            variant={brushForm === 'square' ? 'default' : 'outline'}
            className="size-8"
            title="方形笔触"
            onClick={() => onBrushFormChange('square')}
          >
            <Square className="size-4" aria-hidden="true" />
          </Button>

          <div className="flex w-44 items-center gap-2 px-1">
            <span className="w-8 text-xs tabular-nums text-muted-foreground">
              {brushSize}
            </span>
            <Slider
              min={1}
              max={80}
              step={1}
              value={[brushSize]}
              onValueChange={(value) => onSizeChange(value[0] ?? brushSize)}
            />
          </div>
        </>
      )}

      <Button
        size="icon"
        variant="outline"
        className={cn(
          'size-8',
          removeUnderlyingPixels && 'bg-primary text-primary-foreground',
        )}
        title="Remove underlying pixels"
        onClick={() =>
          onRemoveUnderlyingPixelsChange(!removeUnderlyingPixels)
        }
      >
        <span className="text-sm leading-none" aria-hidden="true">
          ↓
        </span>
      </Button>

      <Button
        size="icon"
        variant="outline"
        className={cn('size-8', hidden && 'bg-primary text-primary-foreground')}
        title={hidden ? '显示 mask 预览' : '隐藏 mask 预览'}
        onClick={() => onHiddenChange(!hidden)}
      >
        {hidden ? (
          <EyeOff className="size-4" aria-hidden="true" />
        ) : (
          <Eye className="size-4" aria-hidden="true" />
        )}
      </Button>
    </div>
  )
}
