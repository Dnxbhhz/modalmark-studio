import type Konva from 'konva'
import { useMemo, useState } from 'react'
import type {
  CanvasLabel,
  CanvasPoint,
  CanvasSize,
  RectangleAnnotation,
} from '../types'

type UseCuboidToolOptions = {
  active: boolean
  createCuboid: (points: RectangleAnnotation['points'], label: CanvasLabel) => void
  currentLabel: CanvasLabel | null
  imageSize: CanvasSize
  onCreated?: () => void
  stageToImagePoint: (point: CanvasPoint) => CanvasPoint
}

type CuboidPoint = CanvasPoint
export type CuboidFaceName = 'dorsal' | 'front' | 'left' | 'right'

export const cuboidEdgeIndices: Array<[number, number]> = [
  [0, 1],
  [2, 3],
  [6, 7],
  [4, 5],
  [0, 2],
  [0, 6],
  [2, 4],
  [6, 4],
  [1, 3],
  [1, 7],
  [3, 5],
  [7, 5],
]

const cuboidFaceIndices: Record<CuboidFaceName | 'bot' | 'top', number[]> = {
  bot: [1, 3, 5, 7],
  dorsal: [4, 5, 7, 6],
  front: [0, 1, 3, 2],
  left: [6, 7, 1, 0],
  right: [2, 3, 5, 4],
  top: [0, 2, 4, 6],
}

const minCuboidSize = 3
const minCuboidEdgeLength = 3

function normalizeRect(
  start: CanvasPoint,
  end: CanvasPoint,
): [number, number, number, number] {
  return [
    Math.min(start.x, end.x),
    Math.min(start.y, end.y),
    Math.max(start.x, end.x),
    Math.max(start.y, end.y),
  ]
}

function clampPoint(point: CanvasPoint, imageSize: CanvasSize): CanvasPoint {
  return {
    x: Math.min(Math.max(point.x, 0), imageSize.width),
    y: Math.min(Math.max(point.y, 0), imageSize.height),
  }
}

function toRectConfig(points: [number, number, number, number]) {
  const [xtl, ytl, xbr, ybr] = points

  return {
    height: ybr - ytl,
    width: xbr - xtl,
    x: xtl,
    y: ytl,
  }
}

function sortPointsClockwise(points: CuboidPoint[]) {
  const pointsByY = [...points].sort((a, b) => a.y - b.y)
  const cy =
    ((pointsByY[0]?.y ?? 0) + (pointsByY[pointsByY.length - 1]?.y ?? 0)) / 2
  const pointsByX = [...points].sort((a, b) => b.x - a.x)
  const cx =
    ((pointsByX[0]?.x ?? 0) + (pointsByX[pointsByX.length - 1]?.x ?? 0)) / 2

  let startAngle: number | undefined

  return points
    .map((point) => {
      let angle = Math.atan2(point.y - cy, point.x - cx)
      if (startAngle === undefined) {
        startAngle = angle
      } else if (angle < startAngle) {
        angle += Math.PI * 2
      }

      return { ...point, angle }
    })
    .sort((a, b) => (a.angle ?? 0) - (b.angle ?? 0))
    .reverse()
}

function rotateLeft<T>(items: T[], times: number) {
  if (items.length === 0) return items

  const offset = times % items.length
  return [...items.slice(offset), ...items.slice(0, offset)]
}

function setupCuboidPoints(points: CuboidPoint[]) {
  const first = points[0] ?? { x: 0, y: 0 }
  const second = points[1] ?? first
  const third = points[2] ?? second
  const fourth = points[3] ?? third
  const height =
    Math.abs(first.x - second.x) < Math.abs(second.x - third.x)
      ? Math.abs(second.y - first.y)
      : Math.abs(second.y - third.y)
  const left = first.x < third.x ? first : third
  const right = first.x < third.x ? third : first
  const left2 =
    left.y < right.y
      ? { x: left.x, y: left.y + height }
      : { x: left.x, y: left.y - height }
  const right2 =
    left.y < right.y
      ? { x: right.x, y: right.y - height }
      : { x: right.x, y: right.y + height }
  const vec = {
    x: fourth.x - third.x,
    y: fourth.y - third.y,
  }
  const p1 = left.y < left2.y ? { ...left } : left2
  const p2 = left.y < left2.y ? left2 : { ...left }
  const p3 = right.y < right2.y ? { ...right } : right2
  const p4 = right.y < right2.y ? right2 : { ...right }
  const p5 = { x: p3.x + vec.x, y: p3.y + vec.y + 0.1 }
  const p6 = { x: p4.x + vec.x, y: p4.y + vec.y - 0.1 }
  const p7 = { x: p1.x + vec.x, y: p1.y + vec.y + 0.1 }
  const p8 = { x: p2.x + vec.x, y: p2.y + vec.y - 0.1 }

  p1.y += 0.1
  return [p1, p2, p3, p4, p5, p6, p7, p8]
}

export function cuboidFrom4Points(flattenedPoints: number[]) {
  const points: CuboidPoint[] = Array.from({ length: 4 }, (_, index) => {
    const offset = index * 2

    return {
      x: flattenedPoints[offset] ?? 0,
      y: flattenedPoints[offset + 1] ?? 0,
    }
  })
  const unsortedPlanePoints = points.slice(0, 3)
  const vector = {
    x: (points[2]?.x ?? 0) - (points[1]?.x ?? 0),
    y: (points[2]?.y ?? 0) - (points[1]?.y ?? 0),
  }

  unsortedPlanePoints.push({
    x: (points[0]?.x ?? 0) + vector.x,
    y: (points[0]?.y ?? 0) + vector.y,
  })

  const sortedPlanePoints = sortPointsClockwise(unsortedPlanePoints)
  let leftIndex = 0
  for (let index = 0; index < 4; index += 1) {
    leftIndex =
      (sortedPlanePoints[index]?.x ?? 0) <
      (sortedPlanePoints[leftIndex]?.x ?? 0)
        ? index
        : leftIndex
  }

  const planePoints = rotateLeft(sortedPlanePoints, leftIndex)
  const vec = {
    x: (points[3]?.x ?? 0) - (points[2]?.x ?? 0),
    y: (points[3]?.y ?? 0) - (points[2]?.y ?? 0),
  }
  const angle = Math.atan2(vec.y, vec.x)
  let cuboidPoints: CuboidPoint[]

  // 参考项目会根据第四点方向判断透视朝向，这里保持同样的 8 点排列。
  if (Math.abs(angle) < Math.PI / 2 - 0.1 || Math.abs(angle) > Math.PI / 2 + 0.1) {
    cuboidPoints = setupCuboidPoints(points)
  } else {
    const plane1 = {
      p1: planePoints[0] ?? { x: 0, y: 0 },
      p2: planePoints[1] ?? { x: 0, y: 0 },
      p3: planePoints[2] ?? { x: 0, y: 0 },
      p4: planePoints[3] ?? { x: 0, y: 0 },
    }
    const plane2 = {
      p1: { x: plane1.p1.x + vec.x, y: plane1.p1.y + vec.y },
      p2: { x: plane1.p2.x + vec.x, y: plane1.p2.y + vec.y },
      p3: { x: plane1.p3.x + vec.x, y: plane1.p3.y + vec.y },
      p4: { x: plane1.p4.x + vec.x, y: plane1.p4.y + vec.y },
    }

    cuboidPoints =
      angle > 0
        ? [
            plane1.p1,
            plane2.p1,
            plane1.p2,
            plane2.p2,
            plane1.p3,
            plane2.p3,
            plane1.p4,
            plane2.p4,
          ]
        : [
            plane2.p1,
            plane1.p1,
            plane2.p2,
            plane1.p2,
            plane2.p3,
            plane1.p3,
            plane2.p4,
            plane1.p4,
          ]
    cuboidPoints[0] = { ...cuboidPoints[0]!, y: cuboidPoints[0]!.y + 0.1 }
    cuboidPoints[4] = { ...cuboidPoints[4]!, y: cuboidPoints[4]!.y + 0.1 }
  }

  return cuboidPoints.flatMap((point) => [point.x, point.y])
}

export function cuboidFromRectangle(points: [number, number, number, number]) {
  const [xtl, ytl, xbr, ybr] = points
  const depth = {
    x: (xbr - xtl) * 0.1,
    y: (ybr - ytl) * 0.1,
  }

  return cuboidFrom4Points([
    xtl,
    ybr,
    xbr,
    ybr,
    xbr,
    ytl,
    xbr + depth.x,
    ytl - depth.y,
  ])
}

function getCuboidPoint(points: number[], index: number): [number, number] {
  const offset = index * 2
  return [points[offset] ?? 0, points[offset + 1] ?? 0]
}

function flattenPoints(points: Array<[number, number]>) {
  return points.flatMap(([x, y]) => [x, y])
}

export function getCuboidBounds(points: number[]) {
  const xs: number[] = []
  const ys: number[] = []

  for (let index = 0; index < points.length - 1; index += 2) {
    xs.push(points[index] ?? 0)
    ys.push(points[index + 1] ?? 0)
  }

  return {
    height: Math.max(...ys) - Math.min(...ys),
    width: Math.max(...xs) - Math.min(...xs),
    x: Math.min(...xs),
    y: Math.min(...ys),
  }
}

export function translateCuboidPoints(points: number[], offset: CanvasPoint) {
  return points.map((value, index) =>
    index % 2 === 0 ? value + offset.x : value + offset.y,
  )
}

export function updateCuboidByFaceDrag(
  points: number[],
  face: CuboidFaceName,
  offset: CanvasPoint,
) {
  if (face === 'front') {
    return translateCuboidPoints(points, offset)
  }

  const nextPoints = [...points]
  let dx = offset.x
  const dy = offset.y
  const movingFaceIndices = cuboidFaceIndices[face]

  if (face === 'left') {
    const rightFaceMinX = Math.min(
      ...cuboidFaceIndices.right.map(
        (pointIndex) => points[pointIndex * 2] ?? 0,
      ),
    )
    const nextLeftFaceMaxX = Math.max(
      ...movingFaceIndices.map(
        (pointIndex) => (points[pointIndex * 2] ?? 0) + dx,
      ),
    )

    // 和参考项目一样保留最小边距，防止左面拖过右面后立方体被瞬间拉长或翻面。
    if (nextLeftFaceMaxX > rightFaceMinX - minCuboidEdgeLength) {
      dx -= nextLeftFaceMaxX - (rightFaceMinX - minCuboidEdgeLength)
    }
  }

  if (face === 'right') {
    const leftFaceMaxX = Math.max(
      ...cuboidFaceIndices.left.map(
        (pointIndex) => points[pointIndex * 2] ?? 0,
      ),
    )
    const nextRightFaceMinX = Math.min(
      ...movingFaceIndices.map(
        (pointIndex) => (points[pointIndex * 2] ?? 0) + dx,
      ),
    )

    // 右面同样不能跨过左面，保持立方体左右关系稳定。
    if (nextRightFaceMinX < leftFaceMaxX + minCuboidEdgeLength) {
      dx += leftFaceMaxX + minCuboidEdgeLength - nextRightFaceMinX
    }
  }

  // 参考项目按面拖拽更新同一组 8 点；面内点同步移动，边线由 points 统一重绘。
  for (const pointIndex of movingFaceIndices) {
    nextPoints[pointIndex * 2] = (nextPoints[pointIndex * 2] ?? 0) + dx
    nextPoints[pointIndex * 2 + 1] = (nextPoints[pointIndex * 2 + 1] ?? 0) + dy
  }

  return nextPoints
}

export function replaceCuboidPoint(
  points: number[],
  pointIndex: number,
  point: CanvasPoint,
) {
  const nextPoints = [...points]
  nextPoints[pointIndex * 2] = point.x
  nextPoints[pointIndex * 2 + 1] = point.y
  return nextPoints
}

export function annotationToCuboidEdgeConfigs(
  annotation: RectangleAnnotation,
  selected = false,
) {
  const stroke = selected ? '#1677ff' : annotation.label.color

  return cuboidEdgeIndices.map(([startIndex, endIndex]) => ({
    listening: false,
    points: flattenPoints([
      getCuboidPoint(annotation.points, startIndex),
      getCuboidPoint(annotation.points, endIndex),
    ]),
    stroke,
    strokeWidth: selected ? 4 : 3,
  }))
}

export function annotationToCuboidFaceEdgeConfigs(
  annotation: RectangleAnnotation,
  selected = false,
) {
  const stroke = selected ? '#1677ff' : annotation.label.color

  return (['top', 'bot'] as const).map((face) => ({
    closed: true,
    listening: false,
    points: flattenPoints(
      cuboidFaceIndices[face].map((pointIndex) =>
        getCuboidPoint(annotation.points, pointIndex),
      ),
    ),
    stroke,
    strokeWidth: selected ? 2 : 1,
  }))
}

export function annotationToCuboidFaceConfigs(
  annotation: RectangleAnnotation,
  selected = false,
) {
  return (['front', 'left', 'dorsal', 'right'] as const).map((face) => ({
    config: {
      closed: true,
      draggable: selected && !annotation.lock,
      fill: selected ? 'rgba(22, 119, 255, 0.08)' : 'rgba(0, 0, 0, 0)',
      name: 'annotation-cuboid-face',
      points: flattenPoints(
        cuboidFaceIndices[face].map((pointIndex) =>
          getCuboidPoint(annotation.points, pointIndex),
        ),
      ),
      stroke: 'rgba(0, 0, 0, 0)',
      strokeWidth: 1,
    },
    face,
  }))
}

export function getCuboidControlPointConfig(
  annotation: RectangleAnnotation,
  pointIndex: number,
) {
  const [x, y] = getCuboidPoint(annotation.points, pointIndex)

  return {
    draggable: !annotation.lock,
    fill: '#fff',
    name: 'cuboid-control-point',
    radius: 6,
    shadowBlur: 8,
    shadowColor: '#1677ff',
    stroke: '#1677ff',
    strokeWidth: 2,
    x,
    y,
  }
}

export function useCuboidTool(options: UseCuboidToolOptions) {
  const [drawing, setDrawing] = useState(false)
  const [startPoint, setStartPoint] = useState<CanvasPoint | null>(null)
  const [currentPoint, setCurrentPoint] = useState<CanvasPoint | null>(null)

  const previewPoints = useMemo(() => {
    if (!startPoint || !currentPoint) return null

    return normalizeRect(startPoint, currentPoint)
  }, [currentPoint, startPoint])

  const previewRectConfig = useMemo(() => {
    if (!previewPoints) return {}

    return {
      ...toRectConfig(previewPoints),
      dash: [6, 4],
      fill: 'rgba(22, 119, 255, 0.08)',
      listening: false,
      stroke: options.currentLabel?.color ?? '#1677ff',
      strokeWidth: 4,
    }
  }, [options.currentLabel?.color, previewPoints])

  function getImagePoint(
    event: Konva.KonvaEventObject<MouseEvent>,
  ): CanvasPoint | null {
    const stage = event.target.getStage()
    const pointer = stage?.getPointerPosition()
    if (!pointer) return null

    return clampPoint(options.stageToImagePoint(pointer), options.imageSize)
  }

  function handlePointerDown(event: Konva.KonvaEventObject<MouseEvent>) {
    if (!options.active) return

    const point = getImagePoint(event)
    if (!point) return

    setDrawing(true)
    setStartPoint(point)
    setCurrentPoint(point)
  }

  function handlePointerMove(event: Konva.KonvaEventObject<MouseEvent>) {
    if (!drawing || !options.active) return

    const point = getImagePoint(event)
    if (point) setCurrentPoint(point)
  }

  function handlePointerUp() {
    if (!drawing || !previewPoints) return

    const [xtl, ytl, xbr, ybr] = previewPoints
    if (
      xbr - xtl >= minCuboidSize &&
      ybr - ytl >= minCuboidSize &&
      options.currentLabel
    ) {
      options.createCuboid(cuboidFromRectangle(previewPoints), options.currentLabel)
      options.onCreated?.()
    }

    setDrawing(false)
    setStartPoint(null)
    setCurrentPoint(null)
  }

  return {
    drawing,
    handlePointerDown,
    handlePointerMove,
    handlePointerUp,
    previewRectConfig,
  }
}
