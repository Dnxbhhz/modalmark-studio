import { Rect } from 'react-konva'
import { getMaskBounds } from '../hooks/use-mask-tool'
import type { RectangleAnnotation } from '../types'

export type AnnotationOperationMode = 'merge' | 'split' | null

type AnnotationOperationOverlaysProps = {
  annotations: RectangleAnnotation[]
  mode: AnnotationOperationMode
  selectedIds: Set<string>
}

function getAnnotationBounds(annotation: RectangleAnnotation) {
  if (annotation.shapeType === 'mask') {
    const bounds = getMaskBounds(annotation.points)
    if (!bounds) return null

    return {
      height: bounds.bottom - bounds.top + 1,
      width: bounds.right - bounds.left + 1,
      x: bounds.left,
      y: bounds.top,
    }
  }

  if (annotation.shapeType === 'ellipse') {
    const [centerX, centerY, right, top] = annotation.points
    const radiusX = Math.abs(right - centerX)
    const radiusY = Math.abs(centerY - top)

    return {
      height: radiusY * 2,
      width: radiusX * 2,
      x: centerX - radiusX,
      y: centerY - radiusY,
    }
  }

  const xCoordinates = annotation.points.filter((_, index) => index % 2 === 0)
  const yCoordinates = annotation.points.filter((_, index) => index % 2 === 1)
  if (xCoordinates.length === 0 || yCoordinates.length === 0) return null

  const left = Math.min(...xCoordinates)
  const right = Math.max(...xCoordinates)
  const top = Math.min(...yCoordinates)
  const bottom = Math.max(...yCoordinates)
  const padding = annotation.shapeType === 'points' ? 8 : 0

  return {
    height: Math.max(bottom - top, 1) + padding * 2,
    width: Math.max(right - left, 1) + padding * 2,
    x: left - padding,
    y: top - padding,
  }
}

/** 用统一虚线框标识合并选择和可分割轨迹，不干扰各形状自身的编辑节点。 */
export function AnnotationOperationOverlays({
  annotations,
  mode,
  selectedIds,
}: AnnotationOperationOverlaysProps) {
  if (!mode) return null

  return annotations.map((annotation) => {
    const highlighted =
      mode === 'merge'
        ? selectedIds.has(annotation.id)
        : annotation.objectType === 'track'
    if (!highlighted) return null

    const bounds = getAnnotationBounds(annotation)
    if (!bounds) return null

    const color = mode === 'merge' ? '#00c97d' : '#ffb800'

    return (
      <Rect
        key={`${mode}-${annotation.id}`}
        {...bounds}
        dash={[8, 4]}
        fill={mode === 'merge' ? 'rgba(0, 201, 125, 0.08)' : 'transparent'}
        listening={false}
        stroke={color}
        strokeWidth={3}
      />
    )
  })
}
