import type Konva from 'konva'
import { useMemo, useState } from 'react'
import type { CanvasLabel, CanvasPoint, CanvasSize } from '../types'

type UsePointsToolOptions = {
  /** 当前是否启用点标注工具 */
  active: boolean
  /** 完成绘制后创建点标注 */
  createPoints: (points: number[], label: CanvasLabel) => void
  /** 当前选中的标签；无标签时不提交标注 */
  currentLabel: CanvasLabel | null
  /** 图片尺寸，用于将点限制在图片范围内 */
  imageSize: CanvasSize
  /** 标注创建成功后的回调 */
  onCreated?: () => void
  /** 将 Stage 坐标转换为图片坐标 */
  stageToImagePoint: (point: CanvasPoint) => CanvasPoint
}

/** 将点钳制到图片边界内，避免点落在有效图像外 */
function clampPoint(point: CanvasPoint, imageSize: CanvasSize): CanvasPoint {
  return {
    x: Math.min(Math.max(point.x, 0), imageSize.width),
    y: Math.min(Math.max(point.y, 0), imageSize.height),
  }
}

/** Konva 点集和 CVAT 都用扁平数组保存：[x1, y1, x2, y2, ...] */
function flattenPoints(points: CanvasPoint[]) {
  return points.flatMap((point) => [point.x, point.y])
}

/**
 * 点标注绘制工具。
 *
 * 交互流程：连续点击添加点 → 点击最后一个高亮点完成点集标注。
 */
export function usePointsTool(options: UsePointsToolOptions) {
  const [drawing, setDrawing] = useState(false)
  const [points, setPoints] = useState<CanvasPoint[]>([])

  const canFinish = points.length >= 1

  // 最后一个点在可完成时高亮，点击该点提交点集。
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

  /** 点击画布：添加一个点 */
  function handlePointerDown(event: Konva.KonvaEventObject<MouseEvent>) {
    if (!options.active || !options.currentLabel) return

    const point = getImagePoint(event)
    if (!point) return

    setDrawing(true)
    setPoints((currentPoints) => [...currentPoints, point])
  }

  /** 完成绘制：至少 1 个点且已选择标签时提交点集 */
  function finishDrawing() {
    if (!canFinish || !options.currentLabel) return

    options.createPoints(flattenPoints(points), options.currentLabel)
    options.onCreated?.()
    reset()
  }

  /** 取消当前绘制状态，用于切换工具或完成提交后清理临时点 */
  function reset() {
    setDrawing(false)
    setPoints([])
  }

  return {
    canFinish,
    drawing,
    finishDrawing,
    handlePointerDown,
    reset,
    vertexConfigs,
  }
}
