import type Konva from 'konva'
import { useMemo } from 'react'
import { Image as KonvaImage } from 'react-konva'
import { maskPointsToCanvas } from '../hooks/use-mask-tool'
import type { RectangleAnnotation } from '../types'

type MaskAnnotationImageProps = {
  annotation: RectangleAnnotation
  onContextMenu: (event: Konva.KonvaEventObject<PointerEvent>) => void
  onSelect: () => void
}

export function MaskAnnotationImage({
  annotation,
  onContextMenu,
  onSelect,
}: MaskAnnotationImageProps) {
  const maskCanvas = useMemo(
    () => maskPointsToCanvas(annotation.points, annotation.label.color),
    [annotation.label.color, annotation.points],
  )

  if (!maskCanvas) return null

  return (
    <KonvaImage
      height={maskCanvas.canvas.height}
      image={maskCanvas.canvas}
      name="annotation-mask"
      width={maskCanvas.canvas.width}
      x={maskCanvas.bounds.left}
      y={maskCanvas.bounds.top}
      onClick={(event) => {
        event.cancelBubble = true
        onSelect()
      }}
      onContextMenu={onContextMenu}
      onTap={(event) => {
        event.cancelBubble = true
        onSelect()
      }}
    />
  )
}
