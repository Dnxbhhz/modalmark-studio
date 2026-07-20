import type Konva from 'konva'
import { useCallback, useMemo, useState } from 'react'
import type { CanvasPoint, CanvasSize, ViewportTransform } from '../types'

/** 视口仅依赖原始图片尺寸，舞台尺寸由容器动态提供 */
type UseViewportOptions = {
  imageSize: CanvasSize
}

/** 计算完整容纳图片且不裁切时的最大缩放比例 */
function getFitScale(imageSize: CanvasSize, stageSize: CanvasSize) {
  if (!imageSize.width || !imageSize.height) return 1

  return Math.min(
    stageSize.width / imageSize.width,
    stageSize.height / imageSize.height,
  )
}

/** 计算图片等比缩放并在舞台中居中时的视口变换 */
function getFittedViewport(
  imageSize: CanvasSize,
  stageSize: CanvasSize,
): ViewportTransform {
  const scale = getFitScale(imageSize, stageSize)

  return {
    scale,
    x: (stageSize.width - imageSize.width * scale) / 2,
    y: (stageSize.height - imageSize.height * scale) / 2,
  }
}

/** 避免尺寸未变化时产生无意义的 React 状态更新 */
function isSameSize(left: CanvasSize, right: CanvasSize) {
  return left.height === right.height && left.width === right.width
}

/** 判断缩放比例及平移位置是否完全一致 */
function isSameViewport(left: ViewportTransform, right: ViewportTransform) {
  return left.scale === right.scale && left.x === right.x && left.y === right.y
}

/**
 * 管理 Konva Stage 的尺寸、平移与缩放。
 *
 * Stage 坐标表示用户在屏幕上看到的位置，图片坐标表示原始媒体中的位置；
 * 标注数据始终使用图片坐标，因此不受缩放和平移影响。
 */
export function useViewport({ imageSize }: UseViewportOptions) {
  // 初始尺寸用于容器首次测量完成前的占位与视口计算。
  const [stageSize, setStageSize] = useState<CanvasSize>({
    height: 560,
    width: 960,
  })
  const [viewport, setViewport] = useState<ViewportTransform>(() =>
    getFittedViewport(imageSize, { height: 560, width: 960 }),
  )

  // 当前容器下“完整显示图片”所需的基准缩放比例。
  const fitScale = useMemo(
    () => getFitScale(imageSize, stageSize),
    [imageSize, stageSize],
  )

  /** 将缩放和偏移恢复为完整显示、居中的状态。 */
  const resetViewport = useCallback(
    (nextStageSize = stageSize) => {
      setViewport(getFittedViewport(imageSize, nextStageSize))
    },
    [imageSize, stageSize],
  )

  /** 容器尺寸改变时更新 Stage，并重新让图片适配容器。 */
  const updateStageSize = useCallback(
    (container: HTMLDivElement | null) => {
      if (!container) return

      // 设置最小舞台尺寸，避免容器暂时折叠时视口变为 0。
      const nextStageSize = {
        height: Math.max(container.clientHeight, 320),
        width: Math.max(container.clientWidth, 320),
      }
      const nextViewport = getFittedViewport(imageSize, nextStageSize)

      // 返回旧对象可避免相同尺寸触发额外渲染。
      setStageSize((currentStageSize) =>
        isSameSize(currentStageSize, nextStageSize)
          ? currentStageSize
          : nextStageSize,
      )
      setViewport((currentViewport) =>
        isSameViewport(currentViewport, nextViewport)
          ? currentViewport
          : nextViewport,
      )
    },
    [imageSize],
  )

  /** 把鼠标所在的 Stage 坐标反变换为原始图片坐标。 */
  const stageToImagePoint = useCallback(
    (point: CanvasPoint): CanvasPoint => ({
      x: (point.x - viewport.x) / viewport.scale,
      y: (point.y - viewport.y) / viewport.scale,
    }),
    [viewport],
  )

  /** 以鼠标位置为缩放中心处理滚轮缩放。 */
  const handleWheel = useCallback(
    (event: Konva.KonvaEventObject<WheelEvent>) => {
      event.evt.preventDefault()

      const stage = event.target.getStage()
      const pointer = stage?.getPointerPosition()
      if (!pointer) return

      const oldScale = viewport.scale
      const direction = event.evt.deltaY > 0 ? -1 : 1
      const nextScale = direction > 0 ? oldScale * 1.08 : oldScale / 1.08
      // 最小可缩小至适配比例的 20%，最大放大 20 倍。
      const scale = Math.min(Math.max(nextScale, fitScale * 0.2), 20)
      // 记录缩放前鼠标指向的图片坐标。
      const mousePointTo = {
        x: (pointer.x - viewport.x) / oldScale,
        y: (pointer.y - viewport.y) / oldScale,
      }

      // 反推新的偏移量，使该图片坐标缩放后仍位于鼠标下方。
      setViewport({
        scale,
        x: pointer.x - mousePointTo.x * scale,
        y: pointer.y - mousePointTo.y * scale,
      })
    },
    [fitScale, viewport],
  )

  /** 拖动 Stage 时，将 Konva 节点位置同步回 React 视口状态。 */
  const handleDragMove = useCallback((event: Konva.KonvaEventObject<DragEvent>) => {
    const stage = event.target.getStage()
    // 标注对象也会产生拖动事件，只响应 Stage 自身的拖动。
    if (event.target !== stage) return

    setViewport((currentViewport) => ({
      ...currentViewport,
      x: event.target.x(),
      y: event.target.y(),
    }))
  }, [])

  // 可直接展开到 <Stage> 的受控配置。
  const stageConfig = useMemo(
    () => ({
      draggable: true,
      height: stageSize.height,
      scaleX: viewport.scale,
      scaleY: viewport.scale,
      width: stageSize.width,
      x: viewport.x,
      y: viewport.y,
    }),
    [stageSize.height, stageSize.width, viewport],
  )

  return {
    handleDragMove,
    handleWheel,
    resetViewport,
    stageConfig,
    stageSize,
    stageToImagePoint,
    updateStageSize,
    viewport,
  }
}
