import type Konva from 'konva'
import type { MouseEvent as ReactMouseEvent } from 'react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  Ellipse,
  Image as KonvaImage,
  Layer,
  Rect,
  Stage,
  Transformer,
} from 'react-konva'
import { AnnotationContextMenus } from './annotation-context-menus'
import {
  AnnotationOperationOverlays,
  type AnnotationOperationMode,
} from './annotation-operation-overlays'
import {
  EllipseAnnotationNode,
  PointsAnnotationNode,
  RectangleAnnotationNode,
} from './annotation-shape-renderers'
import { CanvasStatusBadges } from './canvas-status-badges'
import { CuboidAnnotationNode } from './cuboid-annotation-renderer'
import {
  type CuboidFaceName,
  replaceCuboidPoint,
  updateCuboidByFaceDrag,
  useCuboidTool,
} from '../hooks/use-cuboid-tool'
import {
  ellipsePointsToConfig,
  useEllipseTool,
} from '../hooks/use-ellipse-tool'
import {
  clampImagePoint,
  usePolygonTool,
} from '../hooks/use-polygon-tool'
import { useAnnotationContextMenu } from '../hooks/use-annotation-context-menu'
import { usePointsTool } from '../hooks/use-points-tool'
import {
  getMaskBounds,
  subtractMaskPoints,
  useMaskTool,
} from '../hooks/use-mask-tool'
import { usePolylineTool } from '../hooks/use-polyline-tool'
import { useRectangleTool } from '../hooks/use-rectangle-tool'
import { useViewport } from '../hooks/use-viewport'
import { MaskAnnotationImage } from './mask-annotation-image'
import { MaskDrawingOverlay } from './mask-drawing-overlay'
import { PathDrawingPreview } from './path-drawing-preview'
import {
  PolygonAnnotationNode,
  PolygonEditControls,
} from './polygon-annotation-renderers'
import type {
  CanvasLabel,
  CanvasSize,
  CanvasTool,
  DrawingObjectType,
  RectangleAnnotation,
} from '../types'

/** 二维标注画布的输入数据与操作回调 */
type Canvas2dProps = {
  /** 当前激活工具：移动、绘制形状或笔刷。 */
  activeTool: CanvasTool
  /** 当前帧需要渲染的所有 2D 标注。 */
  annotations: RectangleAnnotation[]
  currentFrame: number
  currentLabel: CanvasLabel
  drawingObjectType: DrawingObjectType
  errorMessage?: string
  /** 当前帧的图片或视频画面 */
  imageElement: HTMLImageElement | HTMLVideoElement | null
  imageSize: CanvasSize
  /** 视频播放时持续刷新 Konva 图片层 */
  isPlaying?: boolean
  onCreateAnnotation: (annotation: RectangleAnnotation) => void
  onDeleteAnnotation: (annotationId: string) => void
  onSelectAnnotation: (annotationId: string) => void
  onToolChange: (tool: CanvasTool) => void
  onUpdateAnnotation: (annotation: RectangleAnnotation) => void
  operationMode?: AnnotationOperationMode
  operationSelectedIds?: Set<string>
  selectedAnnotationId: string
}

const drawingTools = new Set<CanvasTool>([
  'cuboid',
  'ellipse',
  'mask',
  'points',
  'polygon',
  'polyline',
  'rectangle',
])

export function Canvas2d({
  activeTool,
  annotations,
  currentFrame,
  currentLabel,
  drawingObjectType,
  errorMessage = '',
  imageElement,
  imageSize,
  isPlaying = false,
  onCreateAnnotation,
  onDeleteAnnotation,
  onSelectAnnotation,
  onToolChange,
  onUpdateAnnotation,
  operationMode = null,
  operationSelectedIds = new Set<string>(),
  selectedAnnotationId,
}: Canvas2dProps) {
  // DOM 容器用于监听尺寸变化；Konva 节点引用用于命令式刷新和变换。
  const containerRef = useRef<HTMLDivElement>(null)
  const imageLayerRef = useRef<Konva.Layer>(null)
  const selectedEllipseRef = useRef<Konva.Ellipse>(null)
  const selectedRectRef = useRef<Konva.Rect>(null)
  const selectedTextRef = useRef<Konva.Text>(null)
  const transformerRef = useRef<Konva.Transformer>(null)
  const previousActiveToolRef = useRef<CanvasTool>(activeTool)
  const loading = !imageElement && !errorMessage
  const editingMaskIdRef = useRef('')
  const [polygonDragOffset, setPolygonDragOffset] = useState({
    annotationId: '',
    x: 0,
    y: 0,
  })
  const viewport = useViewport({ imageSize })
  const { updateStageSize } = viewport

  function getCreatedAnnotationBase(label: CanvasLabel) {
    const isTrack = drawingObjectType === 'track'

    return {
      firstKeyframeFrame: isTrack ? currentFrame : undefined,
      frame: currentFrame,
      keyframe: isTrack ? true : undefined,
      keyframeCount: isTrack ? 1 : undefined,
      label,
      labelId: label.id,
      objectType: drawingObjectType,
      rotation: 0,
    } satisfies Pick<
      RectangleAnnotation,
      | 'firstKeyframeFrame'
      | 'frame'
      | 'keyframe'
      | 'keyframeCount'
      | 'label'
      | 'labelId'
      | 'objectType'
      | 'rotation'
    >
  }

  // 各绘制 hook 只负责收集点位；真正的标注对象统一在这里补齐帧、标签和类型。
  const rectangleTool = useRectangleTool({
    active: activeTool === 'rectangle',
    createRectangle: (points, label) => {
      onCreateAnnotation({
        ...getCreatedAnnotationBase(label),
        id: `rect-${Date.now()}`,
        points,
        shapeType: 'rectangle',
      })
    },
    currentLabel,
    imageSize,
    onCreated: () => onToolChange('cursor'),
    stageToImagePoint: viewport.stageToImagePoint,
  })
  const ellipseTool = useEllipseTool({
    active: activeTool === 'ellipse',
    createEllipse: (points, label) => {
      onCreateAnnotation({
        ...getCreatedAnnotationBase(label),
        id: `ellipse-${Date.now()}`,
        points,
        shapeType: 'ellipse',
      })
    },
    currentLabel,
    imageSize,
    onCreated: () => onToolChange('cursor'),
    stageToImagePoint: viewport.stageToImagePoint,
  })
  const polygonTool = usePolygonTool({
    active: activeTool === 'polygon',
    createPolygon: (points, label) => {
      onCreateAnnotation({
        ...getCreatedAnnotationBase(label),
        id: `polygon-${Date.now()}`,
        points,
        shapeType: 'polygon',
      })
    },
    currentLabel,
    imageSize,
    onCreated: () => onToolChange('cursor'),
    stageToImagePoint: viewport.stageToImagePoint,
  })
  const polylineTool = usePolylineTool({
    active: activeTool === 'polyline',
    createPolyline: (points, label) => {
      onCreateAnnotation({
        ...getCreatedAnnotationBase(label),
        id: `polyline-${Date.now()}`,
        points,
        shapeType: 'polyline',
      })
    },
    currentLabel,
    imageSize,
    onCreated: () => onToolChange('cursor'),
    stageToImagePoint: viewport.stageToImagePoint,
  })
  const pointsTool = usePointsTool({
    active: activeTool === 'points',
    createPoints: (points, label) => {
      onCreateAnnotation({
        ...getCreatedAnnotationBase(label),
        id: `points-${Date.now()}`,
        points,
        shapeType: 'points',
      })
    },
    currentLabel,
    imageSize,
    onCreated: () => onToolChange('cursor'),
    stageToImagePoint: viewport.stageToImagePoint,
  })
  const cuboidTool = useCuboidTool({
    active: activeTool === 'cuboid',
    createCuboid: (points, label) => {
      onCreateAnnotation({
        ...getCreatedAnnotationBase(label),
        id: `cuboid-${Date.now()}`,
        points,
        shapeType: 'cuboid',
      })
    },
    currentLabel,
    imageSize,
    onCreated: () => onToolChange('cursor'),
    stageToImagePoint: viewport.stageToImagePoint,
  })
  const {
    blockedTools: maskBlockedTools,
    brushForm: maskBrushForm,
    brushSize: maskBrushSize,
    cancel: cancelMaskTool,
    canvasRef: maskCanvasRef,
    currentTool: maskCurrentTool,
    finish: finishMaskTool,
    handlePointerDown: handleMaskPointerDown,
    handlePointerMove: handleMaskPointerMove,
    handlePointerUp: handleMaskPointerUp,
    hidden: maskHidden,
    removeUnderlyingPixels: maskRemoveUnderlyingPixels,
    setBrushForm: setMaskBrushForm,
    setBrushSize: setMaskBrushSize,
    setCurrentTool: setMaskCurrentTool,
    setHidden: setMaskHidden,
    setRemoveUnderlyingPixels: setMaskRemoveUnderlyingPixels,
    startDrawing: startMaskDrawing,
    startEditing: startMaskEditing,
    visible: maskVisible,
  } = useMaskTool({
    currentLabel,
    imageSize,
  })
  const contextMenu = useAnnotationContextMenu({
    annotations,
    containerRef,
    onDeleteAnnotation,
    onEditMaskAnnotation: handleEditMaskAnnotation,
    onSelectAnnotation,
    onUpdateAnnotation,
    selectedAnnotationId,
  })

  function handleEditMaskAnnotation(annotation: RectangleAnnotation) {
    // 参考项目右键编辑会直接载入该 mask，并切换到 mask 工具。
    editingMaskIdRef.current = annotation.id
    onSelectAnnotation(annotation.id)
    startMaskEditing(annotation)
    onToolChange('mask')
  }

  // 容器大小变化时同步更新 Stage，并重新计算图片适配视口。
  useLayoutEffect(() => {
    const container = containerRef.current
    if (!container) return

    updateStageSize(container)

    const observer = new ResizeObserver(() => {
      updateStageSize(container)
    })

    observer.observe(container)

    return () => observer.disconnect()
  }, [updateStageSize])

  // 仅在移动工具下，将 Transformer 绑定到当前选中的矩形节点。
  useEffect(() => {
    const transformer = transformerRef.current
    const selectedEllipse = selectedEllipseRef.current
    const selectedRect = selectedRectRef.current
    if (!transformer) return

    const selectedNode = selectedRect ?? selectedEllipse
    transformer.nodes(
      activeTool === 'cursor' && selectedNode ? [selectedNode] : [],
    )
    transformer.getLayer()?.batchDraw()
  }, [activeTool, annotations, selectedAnnotationId])

  // Konva 不会自动重绘 HTMLVideoElement，需要在播放期间逐帧刷新图片层。
  useEffect(() => {
    if (!isPlaying) return
    if (!(imageElement instanceof HTMLVideoElement)) return

    let animationFrameId = 0

    function redrawVideoFrame() {
      // 通知 Konva 重绘底图层，显示最新视频帧。
      imageLayerRef.current?.batchDraw()
      animationFrameId = window.requestAnimationFrame(redrawVideoFrame)
    }

    animationFrameId = window.requestAnimationFrame(redrawVideoFrame)

    return () => window.cancelAnimationFrame(animationFrameId)
  }, [imageElement, isPlaying])

  useEffect(() => {
    const previousTool = previousActiveToolRef.current
    previousActiveToolRef.current = activeTool

    if (activeTool === previousTool) return

    if (activeTool === 'mask') {
      const selectedMask = annotations.find(
        (annotation) =>
          annotation.id === selectedAnnotationId &&
          annotation.shapeType === 'mask',
      )

      if (selectedMask) {
        editingMaskIdRef.current = selectedMask.id
        startMaskEditing(selectedMask)
      } else {
        editingMaskIdRef.current = ''
        startMaskDrawing()
      }
      return
    }

    if (previousTool === 'mask' && maskVisible) {
      editingMaskIdRef.current = ''
      cancelMaskTool()
    }
  }, [
    activeTool,
    annotations,
    cancelMaskTool,
    maskVisible,
    selectedAnnotationId,
    startMaskDrawing,
    startMaskEditing,
  ])

  /** 根据当前工具分发按下事件，并处理点击空白取消选择。 */
  function handleStageMouseDown(event: Konva.KonvaEventObject<MouseEvent>) {
    contextMenu.closeMenus()

    if (activeTool === 'rectangle') {
      rectangleTool.handlePointerDown(event)
      return
    }
    if (activeTool === 'ellipse') {
      ellipseTool.handlePointerDown(event)
      return
    }
    if (activeTool === 'polygon') {
      polygonTool.handlePointerDown(event)
      return
    }
    if (activeTool === 'polyline') {
      polylineTool.handlePointerDown(event)
      return
    }
    if (activeTool === 'points') {
      pointsTool.handlePointerDown(event)
      return
    }
    if (activeTool === 'cuboid') {
      cuboidTool.handlePointerDown(event)
      return
    }

    const target = event.target
    const targetClass = target.getClassName()
    const parentClass = target.getParent()?.getClassName()
    // Transformer 手柄也属于编辑区域，按下时不能清除当前选中。
    const isAnnotationTarget =
      target.name() === 'annotation-rect' ||
      target.name() === 'annotation-ellipse' ||
      target.name() === 'annotation-polygon' ||
      target.name() === 'annotation-polyline' ||
      target.name() === 'annotation-point' ||
      target.name() === 'annotation-mask' ||
      target.name() === 'annotation-cuboid-face' ||
      target.name() === 'polygon-vertex' ||
      target.name() === 'cuboid-control-point' ||
      targetClass === 'Transformer' ||
      parentClass === 'Transformer' ||
      Boolean(target.findAncestor('.annotation-rect')) ||
      Boolean(target.findAncestor('.annotation-ellipse')) ||
      Boolean(target.findAncestor('.annotation-polygon')) ||
      Boolean(target.findAncestor('.annotation-polyline')) ||
      Boolean(target.findAncestor('.annotation-cuboid')) ||
      Boolean(target.findAncestor('.annotation-transformer'))
    if (!isAnnotationTarget) {
      onSelectAnnotation('')
    }
  }

  function handleStageMouseMove(event: Konva.KonvaEventObject<MouseEvent>) {
    rectangleTool.handlePointerMove(event)
    ellipseTool.handlePointerMove(event)
    polygonTool.handlePointerMove(event)
    polylineTool.handlePointerMove(event)
    cuboidTool.handlePointerMove(event)
  }

  function handleStageMouseUp() {
    rectangleTool.handlePointerUp()
    ellipseTool.handlePointerUp()
    cuboidTool.handlePointerUp()
  }

  function getMaskPointerPoint(event: ReactMouseEvent<HTMLCanvasElement>) {
    const containerRect = containerRef.current?.getBoundingClientRect()
    if (!containerRect) return null

    return clampImagePoint(
      {
        x: (event.clientX - containerRect.left - viewport.viewport.x) /
          viewport.viewport.scale,
        y: (event.clientY - containerRect.top - viewport.viewport.y) /
          viewport.viewport.scale,
      },
      imageSize,
    )
  }

  function finishMaskDrawing(continueDrawing = false) {
    const result = finishMaskTool()
    if (!result?.points || result.points.length === 0) {
      if (continueDrawing) {
        startMaskDrawing()
      } else {
        onToolChange('cursor')
      }
      return
    }

    function removeUnderlyingPixels(targetMask: RectangleAnnotation) {
      if (!maskRemoveUnderlyingPixels) return

      annotations.forEach((annotation) => {
        if (
          annotation.id === targetMask.id ||
          annotation.shapeType !== 'mask' ||
          annotation.frame !== targetMask.frame
        ) {
          return
        }

        /**
         * 参考项目的 Remove underlying pixels：当前 mask 覆盖的位置，
         * 会从同帧其它 mask 的 alpha 中扣除；如果扣完为空，则删除该 mask。
         */
        const points = subtractMaskPoints(
          annotation.points,
          targetMask.points,
          imageSize,
        )

        if (!points) {
          onDeleteAnnotation(annotation.id)
          return
        }

        onUpdateAnnotation({
          ...annotation,
          points,
        })
      })
    }

    if (result.mode === 'edit' && editingMaskIdRef.current) {
      const editingMask = annotations.find(
        (annotation) => annotation.id === editingMaskIdRef.current,
      )
      if (editingMask) {
        const updatedMask = {
          ...editingMask,
          points: result.points,
        }
        onUpdateAnnotation(updatedMask)
        removeUnderlyingPixels(updatedMask)
      }
      editingMaskIdRef.current = ''
      onToolChange('cursor')
      return
    }

    const createdMask = {
      ...getCreatedAnnotationBase(currentLabel),
      id: `mask-${Date.now()}`,
      points: result.points,
      shapeType: 'mask',
    } satisfies RectangleAnnotation

    onCreateAnnotation(createdMask)
    removeUnderlyingPixels(createdMask)
    onSelectAnnotation('')
    if (continueDrawing) {
      startMaskDrawing()
    } else {
      onToolChange('cursor')
    }
  }

  function cancelMaskDrawing() {
    cancelMaskTool()
    editingMaskIdRef.current = ''
    onToolChange('cursor')
  }

  function getCuboidEventImagePoint(event: Konva.KonvaEventObject<MouseEvent>) {
    const stage = event.target.getStage()
    const pointer = stage?.getPointerPosition()
    if (!pointer) return null

    return clampImagePoint(viewport.stageToImagePoint(pointer), imageSize)
  }

  type CuboidDragState = {
    annotationId: string
    lastPoint?: { x: number; y: number }
    points: number[]
  }

  /** event.target 是 Shape|Stage 联合类型，需收窄为 Node 才能调用 getAttr/setAttr */
  function getCuboidEventNode(event: Konva.KonvaEventObject<MouseEvent>) {
    return event.target as Konva.Node
  }

  function handleCuboidDragStart(
    annotation: RectangleAnnotation,
    event: Konva.KonvaEventObject<MouseEvent>,
  ) {
    event.cancelBubble = true
    if (annotation.lock) return

    onSelectAnnotation(annotation.id)

    /**
     * 参考项目的立方体拖拽不会用节点累计位移直接改 points，
     * 而是保存上一帧指针位置，每次只提交图片坐标中的增量，避免“轻轻一拖被重复拉长”。
     */
    getCuboidEventNode(event).setAttr('cuboidDragState', {
      annotationId: annotation.id,
      lastPoint: getCuboidEventImagePoint(event) ?? undefined,
      points: [...annotation.points],
    } satisfies CuboidDragState)
  }

  function getCuboidDragState(event: Konva.KonvaEventObject<MouseEvent>) {
    return getCuboidEventNode(event).getAttr('cuboidDragState') as
      | CuboidDragState
      | undefined
  }

  function getCuboidPointerDelta(
    event: Konva.KonvaEventObject<MouseEvent>,
  ) {
    const currentPoint = getCuboidEventImagePoint(event)
    const dragState = getCuboidDragState(event)

    if (!currentPoint || !dragState?.lastPoint) {
      return { x: 0, y: 0 }
    }

    const offset = {
      x: currentPoint.x - dragState.lastPoint.x,
      y: currentPoint.y - dragState.lastPoint.y,
    }

    getCuboidEventNode(event).setAttr('cuboidDragState', {
      ...dragState,
      lastPoint: currentPoint,
    } satisfies CuboidDragState)

    return offset
  }

  function getCuboidDragBasePoints(
    annotation: RectangleAnnotation,
    event: Konva.KonvaEventObject<MouseEvent>,
  ) {
    const dragState = getCuboidDragState(event)

    return dragState?.annotationId === annotation.id
      ? dragState.points
      : annotation.points
  }

  function updateCuboidDragPoints(
    annotation: RectangleAnnotation,
    points: number[],
    event: Konva.KonvaEventObject<MouseEvent>,
    resetNodePosition = false,
  ) {
    const dragState = getCuboidDragState(event)

    if (dragState?.annotationId === annotation.id) {
      getCuboidEventNode(event).setAttr('cuboidDragState', {
        ...dragState,
        points: [...points],
      } satisfies CuboidDragState)
    }

    if (resetNodePosition) {
      // 可拖拽的面会产生 Konva 节点位移；提交到 points 后要立刻清零节点偏移。
      event.target.position({ x: 0, y: 0 })
    }
    onUpdateAnnotation({ ...annotation, points })
  }

  function handleCuboidFaceDragMove(
    annotation: RectangleAnnotation,
    face: CuboidFaceName,
    event: Konva.KonvaEventObject<MouseEvent>,
  ) {
    event.cancelBubble = true
    if (annotation.lock) return

    const offset = getCuboidPointerDelta(event)
    const points = updateCuboidByFaceDrag(
      getCuboidDragBasePoints(annotation, event),
      face,
      offset,
    )

    updateCuboidDragPoints(annotation, points, event, true)
  }

  function handleCuboidControlDragMove(
    annotation: RectangleAnnotation,
    pointIndex: number,
    event: Konva.KonvaEventObject<MouseEvent>,
  ) {
    event.cancelBubble = true
    if (annotation.lock) return

    const node = event.target
    const point = clampImagePoint(
      {
        x: node.x(),
        y: node.y(),
      },
      imageSize,
    )
    const points = replaceCuboidPoint(
      getCuboidDragBasePoints(annotation, event),
      pointIndex,
      point,
    )

    node.position(point)
    updateCuboidDragPoints(annotation, points, event)
  }

  function handleCuboidDragEnd(event: Konva.KonvaEventObject<MouseEvent>) {
    const node = getCuboidEventNode(event)
    node.setAttr('cuboidDragState', null)
    node.position({ x: 0, y: 0 })
  }

  /**
   * 参考项目的多边形拖拽模型：拖动中只记录临时偏移，真实 points 到 dragend 再提交。
   * 这样既能让顶点/方向箭头跟随移动，又不会在 dragmove 中重复累加坐标。
   */
  function getPolygonDragOffset(annotationId: string) {
    return polygonDragOffset.annotationId === annotationId
      ? polygonDragOffset
      : { annotationId: '', x: 0, y: 0 }
  }

  const cursorClass = drawingTools.has(activeTool)
    ? 'cursor-crosshair'
    : 'cursor-grab'
  return (
    <div
      ref={containerRef}
      className={`relative h-full min-h-0 w-full overflow-hidden rounded ${cursorClass}`}
    >
      {loading && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/30 text-white">
          图片加载中...
        </div>
      )}

      {errorMessage && (
        <div className="absolute inset-0 z-10 flex items-center justify-center text-white">
          {errorMessage}
        </div>
      )}

      <Stage
        {...viewport.stageConfig}
        draggable={activeTool === 'cursor'}
        onDragMove={viewport.handleDragMove}
        onMouseDown={handleStageMouseDown}
        onMouseMove={handleStageMouseMove}
        onMouseUp={handleStageMouseUp}
        onWheel={viewport.handleWheel}
      >
        {/* 底图层与标注层分离，视频播放时只重绘底图层。 */}
        <Layer ref={imageLayerRef}>
          {imageElement ? (
            <KonvaImage
              height={imageSize.height}
              image={imageElement}
              listening={false}
              width={imageSize.width}
              x={0}
              y={0}
            />
          ) : (
            <Rect
              fill="hsl(220 14% 8%)"
              height={imageSize.height}
              listening={false}
              width={imageSize.width}
              x={0}
              y={0}
            />
          )}
        </Layer>

        {/* 标注层：已有标注、编辑控件和绘制中的预览图形。 */}
        <Layer>
          {annotations.map((annotation) => {
            const selected = selectedAnnotationId === annotation.id
            const [xtl, ytl, xbr, ybr] = annotation.points
            const width =
              annotation.shapeType === 'ellipse'
                ? Math.abs(xbr - xtl) * 2
                : xbr - xtl
            const height =
              annotation.shapeType === 'ellipse'
                ? Math.abs(ytl - ybr) * 2
                : ybr - ytl

            if (annotation.shapeType === 'mask') {
              return (
                <MaskAnnotationImage
                  key={annotation.id}
                  annotation={annotation}
                  onContextMenu={(event) =>
                    contextMenu.openAnnotationMenu(annotation, event)
                  }
                  onSelect={() => onSelectAnnotation(annotation.id)}
                />
              )
            }

            if (annotation.shapeType === 'cuboid') {
              return (
                <CuboidAnnotationNode
                  key={annotation.id}
                  annotation={annotation}
                  selected={selected}
                  onAnnotationContextMenu={contextMenu.openAnnotationMenu}
                  onControlDragMove={handleCuboidControlDragMove}
                  onDragEnd={handleCuboidDragEnd}
                  onDragStart={handleCuboidDragStart}
                  onFaceDragMove={handleCuboidFaceDragMove}
                  onSelect={onSelectAnnotation}
                />
              )
            }

            if (annotation.shapeType === 'points') {
              return (
                <PointsAnnotationNode
                  key={annotation.id}
                  annotation={annotation}
                  selected={selected}
                  onAnnotationContextMenu={contextMenu.openAnnotationMenu}
                  onPointContextMenu={contextMenu.openPointMenu}
                  onSelect={onSelectAnnotation}
                />
              )
            }

            if (
              annotation.shapeType === 'polygon' ||
              annotation.shapeType === 'polyline'
            ) {
              const dragOffset = getPolygonDragOffset(annotation.id)

              return (
                <PolygonAnnotationNode
                  key={annotation.id}
                  activeTool={activeTool}
                  annotation={annotation}
                  dragOffset={dragOffset}
                  selected={selected}
                  onAnnotationContextMenu={contextMenu.openAnnotationMenu}
                  onDragOffsetChange={(annotationId, offset) =>
                    setPolygonDragOffset({
                      annotationId,
                      ...offset,
                    })
                  }
                  onDragOffsetReset={() =>
                    setPolygonDragOffset({ annotationId: '', x: 0, y: 0 })
                  }
                  onSelect={onSelectAnnotation}
                  onUpdate={onUpdateAnnotation}
                />
              )
            }

            if (annotation.shapeType === 'ellipse') {
              const ellipseConfig = ellipseTool.annotationToEllipseConfig(
                annotation,
                selected,
              )
              const ellipseGeometry = ellipsePointsToConfig(annotation.points)

              return (
                <EllipseAnnotationNode
                  key={annotation.id}
                  activeTool={activeTool}
                  annotation={annotation}
                  ellipseConfig={ellipseConfig}
                  ellipseGeometry={ellipseGeometry}
                  imageSize={imageSize}
                  selected={selected}
                  selectedEllipseRef={selectedEllipseRef}
                  viewport={viewport.viewport}
                  onAnnotationContextMenu={contextMenu.openAnnotationMenu}
                  onSelect={onSelectAnnotation}
                  onUpdate={onUpdateAnnotation}
                />
              )
            }

            const rectConfig = rectangleTool.annotationToRectConfig(
              annotation,
              selected,
            )

            return (
              <RectangleAnnotationNode
                key={annotation.id}
                activeTool={activeTool}
                annotation={annotation}
                height={height}
                imageSize={imageSize}
                rectConfig={rectConfig}
                selected={selected}
                selectedRectRef={selectedRectRef}
                selectedTextRef={selectedTextRef}
                width={width}
                onAnnotationContextMenu={contextMenu.openAnnotationMenu}
                onSelect={onSelectAnnotation}
                onUpdate={onUpdateAnnotation}
              />
            )
          })}

          <AnnotationOperationOverlays
            annotations={annotations}
            mode={operationMode}
            selectedIds={operationSelectedIds}
          />

          {annotations
            .filter(
              (annotation) =>
                annotation.id === selectedAnnotationId &&
                annotation.shapeType === 'mask',
            )
            .map((annotation) => {
              const bounds = getMaskBounds(annotation.points)
              if (!bounds) return null

              return (
                <Rect
                  key={`${annotation.id}-mask-outline`}
                  dash={[8, 4]}
                  fill="transparent"
                  height={bounds.bottom - bounds.top + 1}
                  listening={false}
                  stroke="#1677ff"
                  strokeWidth={3}
                  width={bounds.right - bounds.left + 1}
                  x={bounds.left}
                  y={bounds.top}
                />
              )
            })}

          {annotations
            .filter(
              (annotation) =>
                (annotation.shapeType === 'polygon' ||
                  annotation.shapeType === 'polyline' ||
                  annotation.shapeType === 'points') &&
                annotation.id === selectedAnnotationId,
            )
            .map((annotation) => {
              const dragOffset = getPolygonDragOffset(annotation.id)

              return (
                <PolygonEditControls
                  key={`${annotation.id}-edit`}
                  annotation={annotation}
                  dragOffset={dragOffset}
                  imageSize={imageSize}
                  onPointContextMenu={contextMenu.openPointMenu}
                  onUpdate={onUpdateAnnotation}
                />
              )
            })}

          {/* 当前选中矩形/椭圆的缩放手柄与旋转手柄。 */}
          <Transformer
            ref={transformerRef}
            anchorFill="#ffffff"
            anchorSize={12}
            anchorStroke="#1677ff"
            anchorStrokeWidth={2}
            anchorStyleFunc={(anchor) => {
              anchor.cornerRadius(anchor.width() / 2)
              anchor.shadowBlur(8)
              anchor.shadowColor('#1677ff')
              anchor.shadowOpacity(0.55)
            }}
            borderStroke="#1677ff"
            borderStrokeWidth={2}
            boundBoxFunc={(oldBox, newBox) =>
              Math.abs(newBox.width) < 3 || Math.abs(newBox.height) < 3
                ? oldBox
                : newBox
            }
            enabledAnchors={[
              'top-left',
              'top-center',
              'top-right',
              'middle-left',
              'middle-right',
              'bottom-left',
              'bottom-center',
              'bottom-right',
            ]}
            flipEnabled={false}
            name="annotation-transformer"
            onMouseDown={(event) => {
              event.cancelBubble = true
            }}
            onTouchStart={(event) => {
              event.cancelBubble = true
            }}
            rotateAnchorOffset={28}
            rotateEnabled
          />

          {/* 鼠标拖动创建矩形时显示的虚线预览。 */}
          {rectangleTool.drawing && (
            <Rect {...rectangleTool.previewRectConfig} />
          )}
          {ellipseTool.drawing && ellipseTool.previewEllipseConfig && (
            <Ellipse {...ellipseTool.previewEllipseConfig} />
          )}
          {cuboidTool.drawing && <Rect {...cuboidTool.previewRectConfig} />}
          {polygonTool.drawing && (
            <PathDrawingPreview
              canFinish={polygonTool.canFinish}
              finishDrawing={polygonTool.finishDrawing}
              lineConfig={polygonTool.previewLineConfig}
              vertexConfigs={polygonTool.vertexConfigs}
              vertexKeyPrefix="polygon"
            />
          )}
          {polylineTool.drawing && (
            <PathDrawingPreview
              canFinish={polylineTool.canFinish}
              finishDrawing={polylineTool.finishDrawing}
              lineConfig={polylineTool.previewLineConfig}
              vertexConfigs={polylineTool.vertexConfigs}
              vertexKeyPrefix="polyline"
            />
          )}
          {pointsTool.drawing && (
            <PathDrawingPreview
              canFinish={pointsTool.canFinish}
              finishDrawing={pointsTool.finishDrawing}
              vertexConfigs={pointsTool.vertexConfigs}
              vertexKeyPrefix="points"
            />
          )}
        </Layer>
      </Stage>

      <MaskDrawingOverlay
        blockedTools={maskBlockedTools}
        brushForm={maskBrushForm}
        brushSize={maskBrushSize}
        canvasRef={maskCanvasRef}
        currentTool={maskCurrentTool}
        hidden={maskHidden}
        imageSize={imageSize}
        removeUnderlyingPixels={maskRemoveUnderlyingPixels}
        viewport={viewport.viewport}
        visible={activeTool === 'mask' && maskVisible}
        onBrushFormChange={setMaskBrushForm}
        onCancel={cancelMaskDrawing}
        onContinue={() => finishMaskDrawing(true)}
        onFinish={() => finishMaskDrawing(false)}
        onHiddenChange={setMaskHidden}
        onPointerDown={(event) => {
          event.preventDefault()
          const point = getMaskPointerPoint(event)
          if (point) {
            handleMaskPointerDown(point, event.button)
          }
        }}
        onPointerMove={(event) => {
          const point = getMaskPointerPoint(event)
          if (point) {
            handleMaskPointerMove(point)
          }
        }}
        onPointerUp={handleMaskPointerUp}
        onRemoveUnderlyingPixelsChange={setMaskRemoveUnderlyingPixels}
        onSizeChange={setMaskBrushSize}
        onToolChange={setMaskCurrentTool}
      />

      <AnnotationContextMenus
        annotationMenu={contextMenu.annotationMenu}
        annotationShapeType={contextMenu.annotationContextAnnotation?.shapeType}
        canDeletePoint={contextMenu.canDeletePoint}
        canEditMask={contextMenu.canEditMask}
        canReverseAnnotationDirection={
          contextMenu.canReverseAnnotationDirection
        }
        canSetPointAsStart={contextMenu.canSetPointAsStart}
        pointMenu={contextMenu.pointMenu}
        onDeleteAnnotation={contextMenu.deleteContextAnnotation}
        onDeletePoint={contextMenu.deleteContextPoint}
        onEditMask={contextMenu.editMaskAnnotation}
        onReverseAnnotationDirection={
          contextMenu.reverseContextAnnotationDirection
        }
        onSetPointAsStart={contextMenu.setPointAsStart}
      />

      <CanvasStatusBadges
        activeTool={activeTool}
        currentFrame={currentFrame}
        currentLabel={currentLabel}
      />
    </div>
  )
}
