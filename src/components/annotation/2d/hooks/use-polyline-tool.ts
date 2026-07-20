import type Konva from 'konva'
import { useMemo, useState } from 'react'
import type { CanvasLabel, CanvasPoint, CanvasSize } from '../types'

type UsePolylineToolOptions = {
  /** 当前是否启用线标注工具 */
  active: boolean
  /** 完成绘制后创建线标注 */
  createPolyline: (points: number[], label: CanvasLabel) => void
  /** 当前选中的标签；无标签时不提交标注 */
  currentLabel: CanvasLabel | null
  /** 图片尺寸，用于将点限制在图片范围内 */
  imageSize: CanvasSize
  /** 标注创建成功后的回调 */
  onCreated?: () => void
  /** 将 Stage 坐标转换为图片坐标 */
  stageToImagePoint: (point: CanvasPoint) => CanvasPoint
}

const minPolylinePoints = 2

/** 将点钳制到图片边界内，避免线段顶点落在有效图像外 */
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

/**
 * 线标注绘制工具。
 *
 * 交互流程：连续点击添加顶点 → 移动鼠标预览下一段线 → 点击最后一个高亮点完成。
 */
export function usePolylineTool(options: UsePolylineToolOptions) {
  const [drawing, setDrawing] = useState(false)
  const [points, setPoints] = useState<CanvasPoint[]>([])
  const [currentPoint, setCurrentPoint] = useState<CanvasPoint | null>(null)

  const canFinish = points.length >= minPolylinePoints

  // 线标注不闭合，预览只显示当前折线加鼠标所在的下一段。
  const previewLineConfig = useMemo(() => {
    if (points.length === 0) return {}

    const previewPoints = currentPoint ? [...points, currentPoint] : points

    return {
      closed: false,
      dash: [6, 4],
      listening: false,
      points: flattenPoints(previewPoints),
      stroke: options.currentLabel?.color ?? '#1677ff',
      strokeWidth: 4,
    }
  }, [currentPoint, options.currentLabel?.color, points])

  // 最后一个点在可完成时高亮，点击该点提交线标注。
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

  /** 点击画布：添加一个线段顶点 */
  function handlePointerDown(event: Konva.KonvaEventObject<MouseEvent>) {
    if (!options.active || !options.currentLabel) return

    const point = getImagePoint(event)
    if (!point) return

    setDrawing(true)
    setPoints((currentPoints) => [...currentPoints, point])
    setCurrentPoint(point)
  }

  /** 移动鼠标：更新最后一个顶点到鼠标位置的预览线段 */
  function handlePointerMove(event: Konva.KonvaEventObject<MouseEvent>) {
    if (!drawing || !options.active) return

    const point = getImagePoint(event)
    if (point) {
      setCurrentPoint(point)
    }
  }

  /** 完成绘制：至少 2 个点且已选择标签时提交线标注 */
  function finishDrawing() {
    if (!canFinish || !options.currentLabel) return

    options.createPolyline(flattenPoints(points), options.currentLabel)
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
