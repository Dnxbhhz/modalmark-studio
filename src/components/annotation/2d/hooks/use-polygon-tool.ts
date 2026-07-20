import type Konva from 'konva'
import { useMemo, useState } from 'react'
import type {
  CanvasLabel,
  CanvasPoint,
  CanvasSize,
  RectangleAnnotation,
} from '../types'

type UsePolygonToolOptions = {
  /** 当前是否启用多边形工具 */
  active: boolean
  /** 完成绘制后创建多边形标注 */
  createPolygon: (points: number[], label: CanvasLabel) => void
  /** 当前选中的标签；无标签时不提交标注 */
  currentLabel: CanvasLabel | null
  /** 图片尺寸，用于将点限制在图片范围内 */
  imageSize: CanvasSize
  /** 标注创建成功后的回调 */
  onCreated?: () => void
  /** 将 Stage 坐标转换为图片坐标 */
  stageToImagePoint: (point: CanvasPoint) => CanvasPoint
}

const minPolygonPoints = 3

/** 将点钳制到图片边界内，避免多边形顶点落在有效图像外 */
function clampPoint(point: CanvasPoint, imageSize: CanvasSize): CanvasPoint {
  return {
    x: Math.min(Math.max(point.x, 0), imageSize.width),
    y: Math.min(Math.max(point.y, 0), imageSize.height),
  }
}

/** Konva Line 使用扁平数组：[x1, y1, x2, y2, ...] */
function flattenPoints(points: CanvasPoint[]) {
  return points.flatMap((point) => [point.x, point.y])
}

/** 将扁平 points 平移指定偏移量，用于固化拖拽后的多边形位置 */
export function translateFlatPoints(points: number[], offset: CanvasPoint) {
  return points.map((value, index) =>
    index % 2 === 0 ? value + offset.x : value + offset.y,
  )
}

/** 获取多边形第一个顶点位置，用来放置标签文本 */
export function getFirstPolygonPoint(points: number[]) {
  return {
    x: points[0] ?? 0,
    y: points[1] ?? 0,
  }
}

/** 将点限制在图片范围内，顶点编辑和绘制时都使用同一套边界规则 */
export function clampImagePoint(point: CanvasPoint, imageSize: CanvasSize) {
  return clampPoint(point, imageSize)
}

/** 根据顶点索引生成编辑控制点；第一个点会高亮为方向起点 */
export function getPolygonVertexConfig(
  annotation: RectangleAnnotation,
  pointIndex: number,
) {
  const isStartPoint = pointIndex === 0

  return {
    draggable: !annotation.lock,
    fill: isStartPoint ? '#00c97d' : '#fff',
    name: 'polygon-vertex',
    radius: isStartPoint ? 9 : 6,
    shadowBlur: isStartPoint ? 14 : 8,
    shadowColor: isStartPoint ? '#00c97d' : '#1677ff',
    stroke: isStartPoint ? '#fff' : '#1677ff',
    strokeWidth: isStartPoint ? 3 : 2,
    x: annotation.points[pointIndex * 2] ?? 0,
    y: annotation.points[pointIndex * 2 + 1] ?? 0,
  }
}

/** 用前两个顶点推导标注方向，在选中多边形时显示一段绿色方向箭头 */
export function getDirectionArrowConfig(annotation: RectangleAnnotation) {
  const startX = annotation.points[0] ?? 0
  const startY = annotation.points[1] ?? 0
  const endX = annotation.points[2] ?? startX
  const endY = annotation.points[3] ?? startY
  const dx = endX - startX
  const dy = endY - startY
  const length = Math.hypot(dx, dy)

  if (length < 1) return null

  const unitX = dx / length
  const unitY = dy / length
  const midX = startX + dx / 2
  const midY = startY + dy / 2
  const arrowLength = Math.min(36, Math.max(18, length * 0.45))

  return {
    fill: '#00c97d',
    listening: false,
    pointerLength: 10,
    pointerWidth: 10,
    points: [
      midX - (unitX * arrowLength) / 2,
      midY - (unitY * arrowLength) / 2,
      midX + (unitX * arrowLength) / 2,
      midY + (unitY * arrowLength) / 2,
    ],
    stroke: '#00c97d',
    strokeWidth: 3,
  }
}

/** 起点标识跟随第一个顶点，帮助用户理解方向箭头的语义 */
export function getStartPointLabelConfig(annotation: RectangleAnnotation) {
  return {
    align: 'center',
    fill: '#fff',
    fontStyle: 'bold',
    height: 18,
    listening: false,
    text: '起',
    verticalAlign: 'middle',
    width: 18,
    x: (annotation.points[0] ?? 0) - 9,
    y: (annotation.points[1] ?? 0) - 9,
  }
}

/** 替换指定顶点，顶点索引按 [x, y] 成对映射到扁平 points 数组 */
export function replacePolygonPoint(
  points: number[],
  pointIndex: number,
  point: CanvasPoint,
) {
  const nextPoints = [...points]
  nextPoints[pointIndex * 2] = point.x
  nextPoints[pointIndex * 2 + 1] = point.y

  return nextPoints
}

/** 将扁平 points 拆成二维点对，便于做起点旋转、反转等序列操作 */
function getPointPairs(points: number[]) {
  const pairs: number[][] = []

  for (let index = 0; index < points.length - 1; index += 2) {
    pairs.push([points[index] ?? 0, points[index + 1] ?? 0])
  }

  return pairs
}

/** 将二维点对重新压平成 Konva Line 使用的 points 数组 */
function flattenPointPairs(points: number[][]) {
  return points.flatMap((point) => [point[0] ?? 0, point[1] ?? 0])
}

/** 多边形至少需要 3 个顶点，所以只有超过 3 个点时才允许删除顶点 */
export function canDeletePolygonPoint(annotation: RectangleAnnotation) {
  return (
    (annotation.shapeType === 'polygon' && annotation.points.length > 6) ||
    (annotation.shapeType === 'polyline' && annotation.points.length > 4) ||
    (annotation.shapeType === 'points' && annotation.points.length > 2)
  )
}

/** 把右键选中的顶点旋转到第一个位置，用于重新定义方向起点 */
export function setPolygonStartPoint(points: number[], pointIndex: number) {
  return [
    ...points.slice(pointIndex * 2),
    ...points.slice(0, pointIndex * 2),
  ]
}

/** 反转多边形方向时保留起点不变，只反转起点之后的顶点顺序 */
export function reversePolygonDirection(points: number[]) {
  const pairs = getPointPairs(points)
  const [startPoint, ...restPoints] = pairs

  return flattenPointPairs([
    startPoint ?? [0, 0],
    ...restPoints.reverse(),
  ])
}

/** 线标注没有闭合起点语义，反转方向时直接反转所有顶点顺序 */
export function reversePolylineDirection(points: number[]) {
  return flattenPointPairs(getPointPairs(points).reverse())
}

/** 点集标注没有连线，但点序仍可反转，用于调整方向语义 */
export function reversePointsDirection(points: number[]) {
  return reversePolylineDirection(points)
}

/** 删除指定顶点；调用前应先用 canDeletePolygonPoint 做最小点数校验 */
export function deletePolygonPoint(points: number[], pointIndex: number) {
  return [
    ...points.slice(0, pointIndex * 2),
    ...points.slice(pointIndex * 2 + 2),
  ]
}

/** 将已有点集标注中的单个点转换为 Konva Circle 配置 */
export function annotationToPointConfig(
  annotation: RectangleAnnotation,
  pointIndex: number,
  selected = false,
) {
  return {
    fill: selected ? '#1677ff' : annotation.label.color,
    name: 'annotation-point',
    radius: selected ? 7 : 5,
    shadowBlur: selected ? 10 : 0,
    shadowColor: '#1677ff',
    stroke: '#fff',
    strokeWidth: 2,
    x: annotation.points[pointIndex * 2] ?? 0,
    y: annotation.points[pointIndex * 2 + 1] ?? 0,
  }
}

/** 将已有多边形标注转换为 Konva Line 配置 */
export function annotationToPolygonConfig(
  annotation: RectangleAnnotation,
  selected = false,
) {
  const closed = annotation.shapeType === 'polygon'

  return {
    closed,
    fill: closed && selected ? 'rgba(22, 119, 255, 0.18)' : 'transparent',
    name:
      annotation.shapeType === 'polyline'
        ? 'annotation-polyline'
        : 'annotation-polygon',
    points: annotation.points,
    stroke: selected ? '#1677ff' : annotation.label.color,
    strokeWidth: 4,
  }
}

/**
 * 多边形绘制工具。
 *
 * 交互流程：连续点击添加顶点 → 移动鼠标预览下一条边 → 点击最后一个高亮点完成闭合。
 */
export function usePolygonTool(options: UsePolygonToolOptions) {
  const [drawing, setDrawing] = useState(false)
  const [points, setPoints] = useState<CanvasPoint[]>([])
  const [currentPoint, setCurrentPoint] = useState<CanvasPoint | null>(null)

  const canFinish = points.length >= minPolygonPoints

  // 预览线会带上当前鼠标位置；达到 3 个点后闭合预览，帮助用户判断最终区域。
  const previewLineConfig = useMemo(() => {
    if (points.length === 0) return {}

    const color = options.currentLabel?.color ?? '#1677ff'
    const previewPoints = currentPoint ? [...points, currentPoint] : points

    return {
      closed: canFinish,
      dash: [6, 4],
      fill: canFinish ? `${color}33` : 'transparent',
      listening: false,
      points: flattenPoints(previewPoints),
      stroke: color,
      strokeWidth: 4,
    }
  }, [canFinish, currentPoint, options.currentLabel?.color, points])

  // 最后一个顶点在可完成时高亮，参考项目里点击该点即提交多边形。
  const vertexConfigs = useMemo(
    () =>
      points.map((point, index) => {
        const isFinishPoint = canFinish && index === points.length - 1

        return {
          fill: isFinishPoint ? '#00c97d' : '#fff',
          radius: isFinishPoint ? 8 : 5,
          shadowBlur: isFinishPoint ? 10 : 0,
          shadowColor: '#00c97d',
          stroke: isFinishPoint
            ? '#fff'
            : options.currentLabel?.color ?? '#1677ff',
          strokeWidth: 2,
          x: point.x,
          y: point.y,
        }
      }),
    [canFinish, options.currentLabel?.color, points],
  )

  function getImagePoint(
    event: Konva.KonvaEventObject<MouseEvent>,
  ): CanvasPoint | null {
    const stage = event.target.getStage()
    const pointer = stage?.getPointerPosition()
    if (!pointer) return null

    // Konva 指针坐标是 Stage 坐标，标注数据保存为图片原始坐标。
    return clampPoint(options.stageToImagePoint(pointer), options.imageSize)
  }

  /** 点击画布：添加一个多边形顶点 */
  function handlePointerDown(event: Konva.KonvaEventObject<MouseEvent>) {
    if (!options.active || !options.currentLabel) return

    const point = getImagePoint(event)
    if (!point) return

    setDrawing(true)
    setPoints((currentPoints) => [...currentPoints, point])
    setCurrentPoint(point)
  }

  /** 移动鼠标：更新从最后一个顶点到鼠标位置的预览边 */
  function handlePointerMove(event: Konva.KonvaEventObject<MouseEvent>) {
    if (!drawing || !options.active) return

    const point = getImagePoint(event)
    if (point) {
      setCurrentPoint(point)
    }
  }

  /** 完成绘制：至少 3 个点且已选择标签时提交闭合多边形 */
  function finishDrawing() {
    if (!canFinish || !options.currentLabel) return

    options.createPolygon(flattenPoints(points), options.currentLabel)
    options.onCreated?.()
    reset()
  }

  /** 取消当前绘制状态，用于切换工具或完成提交后清理临时点 */
  function reset() {
    setDrawing(false)
    setPoints([])
    setCurrentPoint(null)
  }

  return {
    canFinish,
    drawing,
    finishDrawing,
    handlePointerDown,
    handlePointerMove,
    previewLineConfig,
    reset,
    vertexConfigs,
  }
}
