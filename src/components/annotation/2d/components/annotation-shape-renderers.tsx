import type Konva from 'konva'
import type { Ref } from 'react'
import { Circle, Ellipse, Group, Rect, Text } from 'react-konva'
import {
  ellipseNodeToPoints,
  type EllipseGeometry,
} from '../hooks/use-ellipse-tool'
import {
  annotationToPointConfig,
  getFirstPolygonPoint,
} from '../hooks/use-polygon-tool'
import type {
  CanvasSize,
  CanvasTool,
  RectangleAnnotation,
  ViewportTransform,
} from '../types'

type KonvaPointerEvent = Konva.KonvaEventObject<PointerEvent>

/** 获取随矩形/椭圆旋转的标签位置，使其保持在上边缘外侧 */
function getRotatedLabelPosition(rotation: number) {
  const gap = 22
  const radians = (rotation * Math.PI) / 180

  return {
    x: gap * Math.sin(radians),
    y: -gap * Math.cos(radians),
  }
}

type PointsAnnotationNodeProps = {
  annotation: RectangleAnnotation
  selected: boolean
  onAnnotationContextMenu: (
    annotation: RectangleAnnotation,
    event: KonvaPointerEvent,
  ) => void
  onPointContextMenu: (
    annotation: RectangleAnnotation,
    pointIndex: number,
    event: KonvaPointerEvent,
  ) => void
  onSelect: (annotationId: string) => void
}

export function PointsAnnotationNode({
  annotation,
  selected,
  onAnnotationContextMenu,
  onPointContextMenu,
  onSelect,
}: PointsAnnotationNodeProps) {
  const firstPoint = getFirstPolygonPoint(annotation.points)

  return (
    <Group>
      {Array.from({ length: Math.floor(annotation.points.length / 2) }).map(
        (_, pointIndex) => (
          <Circle
            key={`${annotation.id}-point-${pointIndex}`}
            {...annotationToPointConfig(annotation, pointIndex, selected)}
            onClick={(event) => {
              event.cancelBubble = true
              onSelect(annotation.id)
            }}
            onContextMenu={(event) =>
              onPointContextMenu(annotation, pointIndex, event)
            }
          />
        ),
      )}
      <Text
        fill={annotation.label.color}
        fontSize={14}
        fontStyle="bold"
        listening={false}
        text={annotation.label.name}
        x={firstPoint.x}
        y={firstPoint.y - 22}
        onContextMenu={(event) => onAnnotationContextMenu(annotation, event)}
      />
    </Group>
  )
}

type EllipseAnnotationNodeProps = {
  activeTool: CanvasTool
  annotation: RectangleAnnotation
  /** 必须包含 Konva Ellipse 所需的 radiusX/radiusY，不能用松散 Record */
  ellipseConfig: EllipseGeometry & {
    fill: string
    name: string
    rotation: number
    stroke: string
    strokeWidth: number
  }
  ellipseGeometry: EllipseGeometry
  imageSize: CanvasSize
  selected: boolean
  selectedEllipseRef?: Ref<Konva.Ellipse>
  viewport: ViewportTransform
  onAnnotationContextMenu: (
    annotation: RectangleAnnotation,
    event: KonvaPointerEvent,
  ) => void
  onSelect: (annotationId: string) => void
  onUpdate: (annotation: RectangleAnnotation) => void
}

export function EllipseAnnotationNode({
  activeTool,
  annotation,
  ellipseConfig,
  ellipseGeometry,
  imageSize,
  selected,
  selectedEllipseRef,
  viewport,
  onAnnotationContextMenu,
  onSelect,
  onUpdate,
}: EllipseAnnotationNodeProps) {
  const labelPosition = getRotatedLabelPosition(annotation.rotation)

  return (
    <Group>
      <Ellipse
        {...ellipseConfig}
        ref={selected ? selectedEllipseRef : undefined}
        dragBoundFunc={(pos) => {
          // Konva 传入绝对坐标，图片边界必须应用当前视口变换后才能比较。
          const minX = viewport.x + ellipseGeometry.radiusX * viewport.scale
          const maxX =
            viewport.x +
            Math.max(imageSize.width - ellipseGeometry.radiusX, 0) *
              viewport.scale
          const minY = viewport.y + ellipseGeometry.radiusY * viewport.scale
          const maxY =
            viewport.y +
            Math.max(imageSize.height - ellipseGeometry.radiusY, 0) *
              viewport.scale

          return {
            x: Math.min(Math.max(pos.x, minX), maxX),
            y: Math.min(Math.max(pos.y, minY), maxY),
          }
        }}
        draggable={activeTool === 'cursor' && selected && !annotation.lock}
        onClick={(event) => {
          event.cancelBubble = true
          onSelect(annotation.id)
        }}
        onContextMenu={(event) => onAnnotationContextMenu(annotation, event)}
        onDragEnd={(event) => {
          const ellipse = event.target as Konva.Ellipse
          onUpdate({
            ...annotation,
            points: ellipseNodeToPoints(ellipse),
          })
        }}
        onTap={(event) => {
          event.cancelBubble = true
          onSelect(annotation.id)
        }}
        onTransformEnd={(event) => {
          const ellipse = event.target as Konva.Ellipse

          onUpdate({
            ...annotation,
            points: ellipseNodeToPoints(ellipse),
            rotation: ellipse.rotation(),
          })

          ellipse.scale({ x: 1, y: 1 })
        }}
      />
      <Text
        fill={annotation.label.color}
        fontSize={14}
        fontStyle="bold"
        listening={false}
        rotation={annotation.rotation}
        text={annotation.label.name}
        x={ellipseGeometry.x + labelPosition.x}
        y={ellipseGeometry.y - ellipseGeometry.radiusY + labelPosition.y}
      />
    </Group>
  )
}

type RectangleAnnotationNodeProps = {
  activeTool: CanvasTool
  annotation: RectangleAnnotation
  height: number
  imageSize: CanvasSize
  rectConfig: Record<string, unknown>
  selected: boolean
  selectedRectRef?: Ref<Konva.Rect>
  selectedTextRef?: Ref<Konva.Text>
  width: number
  onAnnotationContextMenu: (
    annotation: RectangleAnnotation,
    event: KonvaPointerEvent,
  ) => void
  onSelect: (annotationId: string) => void
  onUpdate: (annotation: RectangleAnnotation) => void
}

export function RectangleAnnotationNode({
  activeTool,
  annotation,
  height,
  imageSize,
  rectConfig,
  selected,
  selectedRectRef,
  selectedTextRef,
  width,
  onAnnotationContextMenu,
  onSelect,
  onUpdate,
}: RectangleAnnotationNodeProps) {
  const [xtl, ytl] = annotation.points
  const labelPosition = getRotatedLabelPosition(annotation.rotation)

  return (
    <Group
      dragBoundFunc={(pos) => ({
        x: Math.min(Math.max(pos.x, 0), Math.max(imageSize.width - width, 0)),
        y: Math.min(Math.max(pos.y, 0), Math.max(imageSize.height - height, 0)),
      })}
      draggable={activeTool === 'cursor' && selected && !annotation.lock}
      name="annotation-rect"
      x={xtl}
      y={ytl}
      onClick={(event) => {
        event.cancelBubble = true
        onSelect(annotation.id)
      }}
      onContextMenu={(event) => onAnnotationContextMenu(annotation, event)}
      onDragEnd={(event) => {
        const group = event.target
        onUpdate({
          ...annotation,
          points: [
            group.x(),
            group.y(),
            group.x() + width,
            group.y() + height,
          ],
        })
      }}
      onTap={(event) => {
        event.cancelBubble = true
        onSelect(annotation.id)
      }}
    >
      <Rect
        {...rectConfig}
        ref={selected ? selectedRectRef : undefined}
        height={height}
        rotation={annotation.rotation}
        width={width}
        x={0}
        y={0}
        onTransform={(event) => {
          const rect = event.target
          const text = (selectedTextRef as { current?: Konva.Text | null })
            ?.current
          const nextLabelPosition = getRotatedLabelPosition(rect.rotation())

          text?.position({
            x: rect.x() + nextLabelPosition.x,
            y: rect.y() + nextLabelPosition.y,
          })
          text?.rotation(rect.rotation())
        }}
        onTransformEnd={(event) => {
          const rect = event.target
          const group = rect.getParent()
          if (!group) return

          const nextWidth = Math.max(rect.width() * rect.scaleX(), 3)
          const nextHeight = Math.max(rect.height() * rect.scaleY(), 3)
          const nextX = group.x() + rect.x()
          const nextY = group.y() + rect.y()

          group.position({ x: nextX, y: nextY })
          rect.position({ x: 0, y: 0 })
          rect.scale({ x: 1, y: 1 })
          rect.size({ width: nextWidth, height: nextHeight })

          onUpdate({
            ...annotation,
            points: [nextX, nextY, nextX + nextWidth, nextY + nextHeight],
            rotation: rect.rotation(),
          })
        }}
      />
      <Text
        ref={selected ? selectedTextRef : undefined}
        fill={annotation.label.color}
        fontSize={14}
        fontStyle="bold"
        listening={false}
        rotation={annotation.rotation}
        text={annotation.label.name}
        x={labelPosition.x}
        y={labelPosition.y}
      />
    </Group>
  )
}
