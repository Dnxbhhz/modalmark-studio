import type Konva from 'konva'
import { Arrow, Circle, Group, Line, Text } from 'react-konva'
import {
  annotationToPolygonConfig,
  clampImagePoint,
  getDirectionArrowConfig,
  getFirstPolygonPoint,
  getPolygonVertexConfig,
  getStartPointLabelConfig,
  replacePolygonPoint,
  translateFlatPoints,
} from '../hooks/use-polygon-tool'
import type {
  CanvasPoint,
  CanvasSize,
  CanvasTool,
  RectangleAnnotation,
} from '../types'

type KonvaPointerEvent = Konva.KonvaEventObject<PointerEvent>

type PolygonAnnotationNodeProps = {
  activeTool: CanvasTool
  annotation: RectangleAnnotation
  dragOffset: CanvasPoint
  selected: boolean
  onAnnotationContextMenu: (
    annotation: RectangleAnnotation,
    event: KonvaPointerEvent,
  ) => void
  onDragOffsetChange: (annotationId: string, offset: CanvasPoint) => void
  onDragOffsetReset: () => void
  onSelect: (annotationId: string) => void
  onUpdate: (annotation: RectangleAnnotation) => void
}

/** 多边形和线主体渲染：整形拖拽只记录临时偏移，松手后统一写回顶点坐标。 */
export function PolygonAnnotationNode({
  activeTool,
  annotation,
  dragOffset,
  selected,
  onAnnotationContextMenu,
  onDragOffsetChange,
  onDragOffsetReset,
  onSelect,
  onUpdate,
}: PolygonAnnotationNodeProps) {
  const firstPoint = getFirstPolygonPoint(annotation.points)
  const polygonConfig = annotationToPolygonConfig(annotation, selected)

  return (
    <Group>
      <Line
        {...polygonConfig}
        draggable={activeTool === 'cursor' && selected && !annotation.lock}
        x={dragOffset.x}
        y={dragOffset.y}
        onClick={(event) => {
          event.cancelBubble = true
          onSelect(annotation.id)
        }}
        onContextMenu={(event) => onAnnotationContextMenu(annotation, event)}
        onDragMove={(event) => {
          const line = event.target

          onDragOffsetChange(annotation.id, {
            x: line.x(),
            y: line.y(),
          })
        }}
        onDragEnd={(event) => {
          const line = event.target
          const offset = {
            x: line.x(),
            y: line.y(),
          }

          onUpdate({
            ...annotation,
            points: translateFlatPoints(annotation.points, offset),
          })
          line.position({ x: 0, y: 0 })
          onDragOffsetReset()
        }}
        onTap={(event) => {
          event.cancelBubble = true
          onSelect(annotation.id)
        }}
      />
      <Text
        fill={annotation.label.color}
        fontSize={14}
        fontStyle="bold"
        listening={false}
        text={annotation.label.name}
        x={firstPoint.x + dragOffset.x}
        y={firstPoint.y + dragOffset.y - 22}
      />
    </Group>
  )
}

type PolygonEditControlsProps = {
  annotation: RectangleAnnotation
  dragOffset: CanvasPoint
  imageSize: CanvasSize
  onPointContextMenu: (
    annotation: RectangleAnnotation,
    pointIndex: number,
    event: KonvaPointerEvent,
  ) => void
  onUpdate: (annotation: RectangleAnnotation) => void
}

/** 选中后的顶点编辑层，点标注复用顶点拖拽，多边形/线额外展示方向和起点。 */
export function PolygonEditControls({
  annotation,
  dragOffset,
  imageSize,
  onPointContextMenu,
  onUpdate,
}: PolygonEditControlsProps) {
  const shouldShowDirection =
    annotation.shapeType === 'polygon' || annotation.shapeType === 'polyline'
  const directionArrowConfig = shouldShowDirection
    ? getDirectionArrowConfig(annotation)
    : null
  const startLabelConfig = shouldShowDirection
    ? getStartPointLabelConfig(annotation)
    : null

  return (
    <Group x={dragOffset.x} y={dragOffset.y}>
      {directionArrowConfig && <Arrow {...directionArrowConfig} />}
      {startLabelConfig && <Text {...startLabelConfig} />}
      {Array.from({ length: Math.floor(annotation.points.length / 2) }).map(
        (_, pointIndex) => (
          <Circle
            key={`${annotation.id}-${pointIndex}`}
            {...getPolygonVertexConfig(annotation, pointIndex)}
            onDragMove={(event) => {
              event.cancelBubble = true
              const node = event.target
              const point = clampImagePoint(
                {
                  x: node.x(),
                  y: node.y(),
                },
                imageSize,
              )

              node.position(point)
              onUpdate({
                ...annotation,
                points: replacePolygonPoint(annotation.points, pointIndex, point),
              })
            }}
            onMouseDown={(event) => {
              event.cancelBubble = true
            }}
            onContextMenu={(event) =>
              onPointContextMenu(annotation, pointIndex, event)
            }
          />
        ),
      )}
    </Group>
  )
}
