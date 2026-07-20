import type Konva from 'konva'
import { useMemo, useState } from 'react'
import type {
  CanvasLabel,
  CanvasPoint,
  CanvasSize,
  RectangleAnnotation,
} from '../types'

/** 矩形绘制工具的配置项 */
type UseRectangleToolOptions = {
  /** 当前是否启用矩形工具 */
  active: boolean
  /** 完成绘制后创建矩形标注 */
  createRectangle: (
    points: RectangleAnnotation['points'],
    label: CanvasLabel,
  ) => void
  /** 当前选中的标签；无标签时不提交标注 */
  currentLabel: CanvasLabel | null
  /** 图片尺寸，用于将点限制在图片范围内 */
  imageSize: CanvasSize
  /** 标注创建成功后的回调 */
  onCreated?: () => void
  /** 将 Stage 坐标转换为图片坐标 */
  stageToImagePoint: (point: CanvasPoint) => CanvasPoint
}

/** 可提交的最小矩形边长（图片坐标） */
const minRectSize = 3

/**
 * 将任意对角点规范化为 [左上 x, 左上 y, 右下 x, 右下 y]
 * 保证无论拖拽方向如何，points 顺序始终一致
 */
function normalizeRect(
  start: CanvasPoint,
  end: CanvasPoint,
): RectangleAnnotation['points'] {
  return [
    Math.min(start.x, end.x),
    Math.min(start.y, end.y),
    Math.max(start.x, end.x),
    Math.max(start.y, end.y),
  ]
}

/** 将点钳制到图片边界内，避免画出画布范围 */
function clampPoint(point: CanvasPoint, imageSize: CanvasSize): CanvasPoint {
  return {
    x: Math.min(Math.max(point.x, 0), imageSize.width),
    y: Math.min(Math.max(point.y, 0), imageSize.height),
  }
}

/** 将 [xtl, ytl, xbr, ybr] 转为 Konva Rect 可用的 x/y/width/height */
function toRectConfig(points: RectangleAnnotation['points']) {
  const [xtl, ytl, xbr, ybr] = points

  return {
    height: ybr - ytl,
    width: xbr - xtl,
    x: xtl,
    y: ytl,
  }
}

/**
 * 矩形标注绘制工具。
 *
 * 交互流程：按下确定起点 → 移动更新对角点预览 → 抬起提交（尺寸足够且已选标签时）。
 * 返回预览样式、指针事件处理函数，以及已有标注转 Konva 配置的方法。
 */
export function useRectangleTool(options: UseRectangleToolOptions) {
  const [drawing, setDrawing] = useState(false)
  const [startPoint, setStartPoint] = useState<CanvasPoint | null>(null)
  const [currentPoint, setCurrentPoint] = useState<CanvasPoint | null>(null)

  // 拖拽过程中的预览矩形 points（规范化后）
  const previewPoints = useMemo(() => {
    if (!startPoint || !currentPoint) return null

    return normalizeRect(startPoint, currentPoint)
  }, [currentPoint, startPoint])

  // 预览矩形的 Konva 样式：虚线描边，不参与事件命中
  const previewRectConfig = useMemo(() => {
    if (!previewPoints) return {}

    return {
      ...toRectConfig(previewPoints),
      dash: [6, 4],
      listening: false,
      stroke: options.currentLabel?.color ?? '#1677ff',
      strokeWidth: 4,
    }
  }, [options.currentLabel?.color, previewPoints])

  /** 从指针事件读取并转换为图片坐标（已钳制） */
  function getImagePoint(
    event: Konva.KonvaEventObject<MouseEvent>,
  ): CanvasPoint | null {
    const stage = event.target.getStage()
    const pointer = stage?.getPointerPosition()
    if (!pointer) return null

    return clampPoint(options.stageToImagePoint(pointer), options.imageSize)
  }

  /** 按下：开始绘制，记录起点 */
  function handlePointerDown(event: Konva.KonvaEventObject<MouseEvent>) {
    if (!options.active) return

    const point = getImagePoint(event)
    if (!point) return

    setDrawing(true)
    setStartPoint(point)
    setCurrentPoint(point)
  }

  /** 移动：更新当前对角点，刷新预览 */
  function handlePointerMove(event: Konva.KonvaEventObject<MouseEvent>) {
    if (!drawing || !options.active) return

    const point = getImagePoint(event)
    if (point) {
      setCurrentPoint(point)
    }
  }

  /**
   * 抬起：尺寸达到最小值且已选标签时创建标注，然后重置绘制状态。
   * 过小的拖拽视为误触，不提交。
   */
  function handlePointerUp() {
    if (!drawing || !previewPoints) return

    const [xtl, ytl, xbr, ybr] = previewPoints
    if (
      xbr - xtl >= minRectSize &&
      ybr - ytl >= minRectSize &&
      options.currentLabel
    ) {
      options.createRectangle(previewPoints, options.currentLabel)
      options.onCreated?.()
    }

    setDrawing(false)
    setStartPoint(null)
    setCurrentPoint(null)
  }

  /**
   * 将已有矩形标注转为 Konva Rect 配置。
   * 拖拽由外层 Group 负责，Rect 本身不单独 draggable。
   */
  function annotationToRectConfig(
    annotation: RectangleAnnotation,
    selected = false,
  ) {
    return {
      ...toRectConfig(annotation.points),
      fill: selected ? 'rgba(22, 119, 255, 0.18)' : 'transparent',
      name: 'annotation-rect',
      rotation: annotation.rotation,
      stroke: selected ? '#1677ff' : annotation.label.color,
      strokeWidth: 4,
    }
  }

  /** 平移矩形 points，并钳制到图片范围内 */
  function translateRectPoints(
    points: RectangleAnnotation['points'],
    offset: CanvasPoint,
  ): RectangleAnnotation['points'] {
    const [xtl, ytl, xbr, ybr] = points
    const width = xbr - xtl
    const height = ybr - ytl
    const nextXtl = Math.min(
      Math.max(xtl + offset.x, 0),
      Math.max(options.imageSize.width - width, 0),
    )
    const nextYtl = Math.min(
      Math.max(ytl + offset.y, 0),
      Math.max(options.imageSize.height - height, 0),
    )

    return [nextXtl, nextYtl, nextXtl + width, nextYtl + height]
  }

  return {
    annotationToRectConfig,
    drawing,
    handlePointerDown,
    handlePointerMove,
    handlePointerUp,
    previewRectConfig,
    translateRectPoints,
  }
}
