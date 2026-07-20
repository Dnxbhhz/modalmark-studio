import type Konva from 'konva'
import { useMemo, useState } from 'react'
import type {
  CanvasLabel,
  CanvasPoint,
  CanvasSize,
  RectangleAnnotation,
} from '../types'

type UseEllipseToolOptions = {
  /** 当前是否启用椭圆工具 */
  active: boolean
  /** 完成绘制后创建椭圆标注 */
  createEllipse: (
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

/** 可提交的最小椭圆外接矩形边长（图片坐标） */
const minEllipseSize = 3

/**
 * 拖拽时用户可能从任意方向画椭圆，这里先归一化为外接矩形。
 * 椭圆最终会由这个外接矩形推导出中心点和半径。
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

/** 将点钳制到图片边界内，避免椭圆被拖出有效图像范围 */
function clampPoint(point: CanvasPoint, imageSize: CanvasSize): CanvasPoint {
  return {
    x: Math.min(Math.max(point.x, 0), imageSize.width),
    y: Math.min(Math.max(point.y, 0), imageSize.height),
  }
}

/**
 * [centerX, centerY, rightX, topY]，即中心点 + 右侧点 x + 顶部点 y。
 */
function rectPointsToEllipsePoints(
  points: RectangleAnnotation['points'],
): RectangleAnnotation['points'] {
  const [xtl, ytl, xbr, ybr] = points
  const width = xbr - xtl
  const height = ybr - ytl

  return [xtl + width / 2, ytl + height / 2, xbr, ytl]
}

/** 将点坐标转成 Konva Ellipse 需要的 x/y/radiusX/radiusY */
export function ellipsePointsToConfig(points: RectangleAnnotation['points']) {
  const [cx, cy, right, top] = points

  return {
    radiusX: Math.abs(right - cx),
    radiusY: Math.abs(cy - top),
    x: cx,
    y: cy,
  }
}

export type EllipseGeometry = ReturnType<typeof ellipsePointsToConfig>

/**
 * 用户拖拽或缩放 Konva Ellipse 后，需要把节点状态反算回标注 points。
 * 提交后会重置 node.scale，所以这里把 scale 合并进半径里。
 */
export function ellipseNodeToPoints(node: Konva.Ellipse) {
  const radiusX = Math.max(node.radiusX() * node.scaleX(), minEllipseSize / 2)
  const radiusY = Math.max(node.radiusY() * node.scaleY(), minEllipseSize / 2)

  return [
    node.x(),
    node.y(),
    node.x() + radiusX,
    node.y() - radiusY,
  ] satisfies RectangleAnnotation['points']
}

/**
 * 椭圆绘制工具。
 *
 * 交互流程：按下确定外接矩形起点 → 移动更新外接矩形终点 → 抬起提交椭圆。
 */
export function useEllipseTool(options: UseEllipseToolOptions) {
  const [drawing, setDrawing] = useState(false)
  const [startPoint, setStartPoint] = useState<CanvasPoint | null>(null)
  const [currentPoint, setCurrentPoint] = useState<CanvasPoint | null>(null)

  // 拖拽过程中的外接矩形 points，预览和提交都从它推导椭圆几何信息。
  const previewRectPoints = useMemo(() => {
    if (!startPoint || !currentPoint) return null

    return normalizeRect(startPoint, currentPoint)
  }, [currentPoint, startPoint])

  // 预览椭圆使用虚线描边，不参与事件命中，避免干扰画布指针事件。
  const previewEllipseConfig = useMemo(() => {
    if (!previewRectPoints) return null

    return {
      ...ellipsePointsToConfig(rectPointsToEllipsePoints(previewRectPoints)),
      dash: [6, 4],
      listening: false,
      stroke: options.currentLabel?.color ?? '#1677ff',
      strokeWidth: 4,
    }
  }, [options.currentLabel?.color, previewRectPoints])

  function getImagePoint(
    event: Konva.KonvaEventObject<MouseEvent>,
  ): CanvasPoint | null {
    const stage = event.target.getStage()
    const pointer = stage?.getPointerPosition()
    if (!pointer) return null

    // Konva 指针坐标是 Stage 坐标，标注数据需要保存为图片原始坐标。
    return clampPoint(options.stageToImagePoint(pointer), options.imageSize)
  }

  /** 按下：开始绘制，记录外接矩形起点 */
  function handlePointerDown(event: Konva.KonvaEventObject<MouseEvent>) {
    if (!options.active) return

    const point = getImagePoint(event)
    if (!point) return

    setDrawing(true)
    setStartPoint(point)
    setCurrentPoint(point)
  }

  /** 移动：更新外接矩形终点，刷新椭圆预览 */
  function handlePointerMove(event: Konva.KonvaEventObject<MouseEvent>) {
    if (!drawing || !options.active) return

    const point = getImagePoint(event)
    if (point) {
      setCurrentPoint(point)
    }
  }

  /** 抬起：尺寸足够且已选标签时创建椭圆，否则视为误触 */
  function handlePointerUp() {
    if (!drawing || !previewRectPoints) return

    const [xtl, ytl, xbr, ybr] = previewRectPoints
    if (
      xbr - xtl >= minEllipseSize &&
      ybr - ytl >= minEllipseSize &&
      options.currentLabel
    ) {
      options.createEllipse(
        rectPointsToEllipsePoints(previewRectPoints),
        options.currentLabel,
      )
      options.onCreated?.()
    }

    setDrawing(false)
    setStartPoint(null)
    setCurrentPoint(null)
  }

  function annotationToEllipseConfig(
    annotation: RectangleAnnotation,
    selected = false,
  ) {
    return {
      ...ellipsePointsToConfig(annotation.points),
      fill: selected ? 'rgba(22, 119, 255, 0.18)' : 'transparent',
      name: 'annotation-ellipse',
      rotation: annotation.rotation,
      stroke: selected ? '#1677ff' : annotation.label.color,
      strokeWidth: 4,
    }
  }

  return {
    annotationToEllipseConfig,
    drawing,
    handlePointerDown,
    handlePointerMove,
    handlePointerUp,
    previewEllipseConfig,
  }
}
