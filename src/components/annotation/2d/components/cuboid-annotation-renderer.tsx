import type Konva from 'konva'
import { Circle, Group, Line, Text } from 'react-konva'
import {
  annotationToCuboidEdgeConfigs,
  annotationToCuboidFaceConfigs,
  annotationToCuboidFaceEdgeConfigs,
  type CuboidFaceName,
  getCuboidControlPointConfig,
} from '../hooks/use-cuboid-tool'
import { getFirstPolygonPoint } from '../hooks/use-polygon-tool'
import type { RectangleAnnotation } from '../types'

type KonvaMouseEvent = Konva.KonvaEventObject<MouseEvent>
type KonvaPointerEvent = Konva.KonvaEventObject<PointerEvent>

type CuboidAnnotationNodeProps = {
  annotation: RectangleAnnotation
  selected: boolean
  onAnnotationContextMenu: (
    annotation: RectangleAnnotation,
    event: KonvaPointerEvent,
  ) => void
  onControlDragMove: (
    annotation: RectangleAnnotation,
    pointIndex: number,
    event: KonvaMouseEvent,
  ) => void
  onDragEnd: (event: KonvaMouseEvent) => void
  onDragStart: (
    annotation: RectangleAnnotation,
    event: KonvaMouseEvent,
  ) => void
  onFaceDragMove: (
    annotation: RectangleAnnotation,
    face: CuboidFaceName,
    event: KonvaMouseEvent,
  ) => void
  onSelect: (annotationId: string) => void
}

/** 立方体主体渲染：面负责拖拽，边只展示，选中时才展示八个控制点。 */
export function CuboidAnnotationNode({
  annotation,
  selected,
  onAnnotationContextMenu,
  onControlDragMove,
  onDragEnd,
  onDragStart,
  onFaceDragMove,
  onSelect,
}: CuboidAnnotationNodeProps) {
  const firstPoint = getFirstPolygonPoint(annotation.points)

  return (
    <Group
      name="annotation-cuboid"
      onClick={(event) => {
        event.cancelBubble = true
        onSelect(annotation.id)
      }}
      onTap={(event) => {
        event.cancelBubble = true
        onSelect(annotation.id)
      }}
    >
      {annotationToCuboidFaceConfigs(annotation, selected).map(
        ({ config, face }, index) => (
          <Line
            key={`${annotation.id}-face-${index}`}
            {...config}
            onContextMenu={(event) =>
              onAnnotationContextMenu(annotation, event)
            }
            onDragEnd={(event) => {
              onFaceDragMove(annotation, face, event)
              onDragEnd(event)
            }}
            onDragMove={(event) => onFaceDragMove(annotation, face, event)}
            onDragStart={(event) => onDragStart(annotation, event)}
          />
        ),
      )}
      {annotationToCuboidEdgeConfigs(annotation, selected).map(
        (config, index) => (
          <Line key={`${annotation.id}-edge-${index}`} {...config} />
        ),
      )}
      {annotationToCuboidFaceEdgeConfigs(annotation, selected).map(
        (config, index) => (
          <Line key={`${annotation.id}-face-edge-${index}`} {...config} />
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
      />
      {selected &&
        Array.from({ length: 8 }).map((_, pointIndex) => (
          <Circle
            key={`${annotation.id}-cuboid-control-${pointIndex}`}
            {...getCuboidControlPointConfig(annotation, pointIndex)}
            onDragEnd={(event) => onDragEnd(event)}
            onDragMove={(event) =>
              onControlDragMove(annotation, pointIndex, event)
            }
            onMouseDown={(event) => {
              event.cancelBubble = true
            }}
            onDragStart={(event) => onDragStart(annotation, event)}
          />
        ))}
    </Group>
  )
}
