import type { AnnotationShapeType } from '../types'

export type AnnotationContextMenuState = {
  annotationId: string
  visible: boolean
  x: number
  y: number
}

export type PointContextMenuState = AnnotationContextMenuState & {
  pointIndex: number
}

type AnnotationContextMenusProps = {
  annotationMenu: AnnotationContextMenuState
  annotationShapeType?: AnnotationShapeType
  canDeletePoint: boolean
  canEditMask: boolean
  canReverseAnnotationDirection: boolean
  canSetPointAsStart: boolean
  onDeleteAnnotation: () => void
  onDeletePoint: () => void
  onEditMask: () => void
  onReverseAnnotationDirection: () => void
  onSetPointAsStart: () => void
  pointMenu: PointContextMenuState
}

function getDeleteLabel(shapeType?: AnnotationShapeType) {
  if (shapeType === 'polygon') return '删除多边形'
  if (shapeType === 'polyline') return '删除线'
  if (shapeType === 'rectangle') return '删除矩形'
  if (shapeType === 'ellipse') return '删除椭圆'
  if (shapeType === 'cuboid') return '删除立方体'
  if (shapeType === 'points') return '删除点标注'

  return '删除'
}

export function AnnotationContextMenus({
  annotationMenu,
  annotationShapeType,
  canDeletePoint,
  canEditMask,
  canReverseAnnotationDirection,
  canSetPointAsStart,
  onDeleteAnnotation,
  onDeletePoint,
  onEditMask,
  onReverseAnnotationDirection,
  onSetPointAsStart,
  pointMenu,
}: AnnotationContextMenusProps) {
  return (
    <>
      {annotationMenu.visible && (
        <div
          className="absolute z-20 w-32 overflow-hidden rounded-md border bg-popover p-1 text-sm text-popover-foreground shadow-md"
          style={{
            left: annotationMenu.x,
            top: annotationMenu.y,
          }}
          onMouseDown={(event) => event.stopPropagation()}
        >
          {canEditMask && (
            <button
              type="button"
              className="w-full rounded-sm px-2 py-1.5 text-left transition hover:bg-accent"
              onClick={onEditMask}
            >
              编辑
            </button>
          )}
          {canReverseAnnotationDirection && (
            <button
              type="button"
              className="w-full rounded-sm px-2 py-1.5 text-left transition hover:bg-accent"
              onClick={onReverseAnnotationDirection}
            >
              反转方向
            </button>
          )}
          <button
            type="button"
            className="w-full rounded-sm px-2 py-1.5 text-left text-destructive transition hover:bg-accent"
            onClick={onDeleteAnnotation}
          >
            {getDeleteLabel(annotationShapeType)}
          </button>
        </div>
      )}

      {pointMenu.visible && (
        <div
          className="absolute z-20 w-32 overflow-hidden rounded-md border bg-popover p-1 text-sm text-popover-foreground shadow-md"
          style={{
            left: pointMenu.x,
            top: pointMenu.y,
          }}
          onMouseDown={(event) => event.stopPropagation()}
        >
          <button
            type="button"
            className="w-full rounded-sm px-2 py-1.5 text-left transition hover:bg-accent disabled:pointer-events-none disabled:opacity-50"
            disabled={!canSetPointAsStart}
            onClick={onSetPointAsStart}
          >
            设为起点
          </button>
          <button
            type="button"
            className="w-full rounded-sm px-2 py-1.5 text-left text-destructive transition hover:bg-accent disabled:pointer-events-none disabled:opacity-50"
            disabled={!canDeletePoint}
            onClick={onDeletePoint}
          >
            删除点
          </button>
        </div>
      )}
    </>
  )
}
