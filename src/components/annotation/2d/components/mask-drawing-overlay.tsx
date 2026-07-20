import type { MouseEvent as ReactMouseEvent, RefObject } from 'react'
import type {
  MaskBrushForm,
  MaskBrushTool,
} from '../hooks/use-mask-tool'
import { MaskBrushToolbar } from './mask-brush-toolbar'
import type { CanvasPoint, CanvasSize, ViewportTransform } from '../types'

type MaskDrawingOverlayProps = {
  blockedTools: Record<'eraser' | 'polygon-minus', boolean>
  brushForm: MaskBrushForm
  brushSize: number
  canvasRef: RefObject<HTMLCanvasElement | null>
  currentTool: MaskBrushTool
  hidden: boolean
  imageSize: CanvasSize
  removeUnderlyingPixels: boolean
  viewport: ViewportTransform
  visible: boolean
  onBrushFormChange: (form: MaskBrushForm) => void
  onCancel: () => void
  onContinue: () => void
  onFinish: () => void
  onHiddenChange: (value: boolean) => void
  onPointerDown: (event: ReactMouseEvent<HTMLCanvasElement>) => void
  onPointerMove: (event: ReactMouseEvent<HTMLCanvasElement>) => void
  onPointerUp: () => void
  onRemoveUnderlyingPixelsChange: (value: boolean) => void
  onSizeChange: (value: number) => void
  onToolChange: (tool: MaskBrushTool) => void
}

export function MaskDrawingOverlay({
  blockedTools,
  brushForm,
  brushSize,
  canvasRef,
  currentTool,
  hidden,
  imageSize,
  removeUnderlyingPixels,
  viewport,
  visible,
  onBrushFormChange,
  onCancel,
  onContinue,
  onFinish,
  onHiddenChange,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onRemoveUnderlyingPixelsChange,
  onSizeChange,
  onToolChange,
}: MaskDrawingOverlayProps) {
  return (
    <>
      {visible && (
        <canvas
          ref={canvasRef}
          className="absolute left-0 top-0 z-20 cursor-crosshair"
          style={{
            height: imageSize.height,
            transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.scale})`,
            transformOrigin: 'left top',
            width: imageSize.width,
          }}
          onMouseDown={onPointerDown}
          onMouseLeave={onPointerUp}
          onMouseMove={onPointerMove}
          onMouseUp={onPointerUp}
        />
      )}

      <MaskBrushToolbar
        blockedTools={blockedTools}
        brushForm={brushForm}
        brushSize={brushSize}
        currentTool={currentTool}
        hidden={hidden}
        removeUnderlyingPixels={removeUnderlyingPixels}
        visible={visible}
        onBrushFormChange={onBrushFormChange}
        onCancel={onCancel}
        onContinue={onContinue}
        onFinish={onFinish}
        onHiddenChange={onHiddenChange}
        onRemoveUnderlyingPixelsChange={onRemoveUnderlyingPixelsChange}
        onSizeChange={onSizeChange}
        onToolChange={onToolChange}
      />
    </>
  )
}

export type { CanvasPoint }
