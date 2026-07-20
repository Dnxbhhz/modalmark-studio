import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnnotationObjectSidebar } from '@/components/annotation/2d/components/annotation-object-sidebar'
import { Canvas2d } from '@/components/annotation/2d/components/canvas-2d'
import { CanvasToolbar } from '@/components/annotation/2d/components/canvas-toolbar'
import { ImageAnnotationExportDialog } from '@/components/annotation/2d/components/image-annotation-export-dialog'
import { VideoAnnotationExportDialog } from '@/components/annotation/2d/components/video-annotation-export-dialog'
import { interpolateTrackAtFrame } from '@/components/annotation/2d/utils/track-interpolation'
import {
  mergeShapesAndTracks,
  splitTrackAtFrame,
} from '@/components/annotation/2d/utils/track-operations'
import {
  getVideoFrameTime,
  useVideoFrameSource,
} from '@/components/annotation/2d/hooks/use-video-frame-source'
import { useTaskMediaSource } from '@/components/annotation/2d/hooks/use-task-media-source'
import { useAnnotationHistory } from '@/components/annotation/2d/hooks/use-annotation-history'
import type {
  CanvasLabel,
  CanvasTool,
  DrawingObjectType,
  RectangleAnnotation,
} from '@/components/annotation/2d/types'
import { AnnotationProgressHeader } from '@/components/annotation/components/annotation-progress-header'
import { useAnnotationPersistence } from '@/components/annotation/hooks/use-annotation-persistence'
import type { DemoTask } from '@/data/tasks'

type TwoDWorkspaceProps = {
  task: DemoTask
}

type TwoDStoredAnnotations = {
  annotations: RectangleAnnotation[]
}

/** 媒体元数据未就绪时的占位尺寸 */
const fallbackImageSize = {
  height: 720,
  width: 1280,
}
const videoFps = 30
/** 视频首帧跳过片头的一小段空白，避免第 1 帧黑屏 */
const videoStartOffsetSeconds = 0.5

/**
 * 二维标注工作区。
 *
 * 负责：
 * - 图片序列 / 视频任务的媒体加载与切帧
 * - 形状（shape）与轨迹（track）标注的增删改
 * - 合并 / 分割轨迹模式
 * - 把当前帧可见对象交给画布，把完整对象状态交给侧栏
 */
export function TwoDWorkspace({ task }: TwoDWorkspaceProps) {
  const mediaSource = useTaskMediaSource(task)
  const labels = mediaSource.labels
  const [activeTool, setActiveTool] = useState<CanvasTool>('cursor')
  /** 新建标注是单帧形状，还是跨帧轨迹 */
  const [drawingObjectType, setDrawingObjectType] =
    useState<DrawingObjectType>('shape')
  const [selectedLabel, setSelectedLabel] = useState<CanvasLabel>(
    labels[0] ?? {
      color: '#38bdf8',
      id: 'default-label',
      name: 'Object',
      type: 'any',
    },
  )
  /**
   * 全量标注存储。
   * - shape：一条记录对应一帧一个对象
   * - track：同一 id 可有多条关键帧记录，其他帧靠插值显示
   */
  const {
    canRedo,
    canUndo,
    commit: commitAnnotations,
    present: annotations,
    redo,
    redoName,
    replace: replaceAnnotations,
    undo,
    undoName,
  } = useAnnotationHistory<RectangleAnnotation[]>([])
  const [selectedAnnotationId, setSelectedAnnotationId] = useState('')
  const [mergeMode, setMergeMode] = useState(false)
  const [splitMode, setSplitMode] = useState(false)
  /** 合并模式下已点选的候选对象（需标签、形状匹配，且同帧不可重复） */
  const [mergeSelectedStates, setMergeSelectedStates] = useState<
    RectangleAnnotation[]
  >([])
  /**
   * 侧栏显示编号注册表。
   * 合并/分割后对象 id 会变，但已分配编号应尽量保持稳定，避免列表序号跳动。
   */
  const displayIndexRegistryRef = useRef({
    counters: { shape: 0, track: 0 },
    indexes: new Map<string, number>(),
  })
  /** 递增后强制重建 Canvas2d，用于“重置视口” */
  const [resetViewportVersion, setResetViewportVersion] = useState(0)
  const [currentFrame, setCurrentFrame] = useState(1)
  const [isPlaying, setIsPlaying] = useState(false)
  const [exportDialogOpen, setExportDialogOpen] = useState(false)
  const isVideoTask = task.kind === 'video'
  const videoFilename =
    task.files?.find(
      (file) =>
        file.type.startsWith('video/') ||
        /\.(m4v|mov|mp4|ogg|webm)$/i.test(file.name),
    )?.name ?? 'cars.mp4'
  const currentImage = isVideoTask
    ? undefined
    : mediaSource.imageFrames[currentFrame - 1]
  const [imageElement, setImageElement] = useState<HTMLImageElement | null>(
    null,
  )
  const [imageSize, setImageSize] = useState(fallbackImageSize)

  /** 视频逐帧推进时同步 UI：切帧后退出绘制和分割模式 */
  const handleVideoFrameChange = useCallback((frame: number) => {
    setCurrentFrame(frame)
    setSelectedAnnotationId('')
    setActiveTool('cursor')
    setSplitMode(false)
  }, [])

  const handleVideoPlaybackEnd = useCallback(() => {
    setIsPlaying(false)
  }, [])

  // 视频任务把解码、seek、暂停截帧等细节封装在 hook 内。
  const videoFrameSource = useVideoFrameSource({
    currentFrame,
    detectStartOffset: task.source === 'upload',
    enabled:
      isVideoTask && !mediaSource.loading && Boolean(mediaSource.videoSrc),
    fps: videoFps,
    isPlaying,
    onFrameChange: handleVideoFrameChange,
    onPlaybackEnd: handleVideoPlaybackEnd,
    src: mediaSource.videoSrc,
    startOffsetSeconds: task.source === 'demo' ? videoStartOffsetSeconds : 0,
  })

  // 下方统一成“当前帧画布需要的媒体字段”，屏蔽图片/视频差异。
  const totalFrames = isVideoTask
    ? videoFrameSource.totalFrames
    : Math.max(mediaSource.imageFrames.length, 1)
  const frameImageElement = isVideoTask
    ? videoFrameSource.imageElement
    : imageElement
  const frameImageSize = isVideoTask ? videoFrameSource.imageSize : imageSize
  const frameFilename = isVideoTask
    ? `${videoFilename} · ${getVideoFrameTime(
        currentFrame,
        videoFps,
        videoFrameSource.startOffsetSeconds,
      ).toFixed(2)}s`
    : currentImage?.filename

  // 图片任务：切帧时异步加载对应静态图，并重置视口以适配新尺寸。
  useEffect(() => {
    if (isVideoTask) return
    if (!currentImage) return

    let cancelled = false
    const image = new Image()
    image.onload = () => {
      if (cancelled) return

      setImageElement(image)
      setImageSize({
        height: image.naturalHeight || fallbackImageSize.height,
        width: image.naturalWidth || fallbackImageSize.width,
      })
      setResetViewportVersion((version) => version + 1)
    }
    image.onerror = () => {
      if (cancelled) return

      setImageElement(null)
      setImageSize(fallbackImageSize)
    }
    image.src = currentImage.src

    return () => {
      cancelled = true
      image.onload = null
      image.onerror = null
    }
  }, [currentImage, isVideoTask])

  // 图片序列播放：按固定间隔切帧（视频播放由 videoFrameSource 驱动）。
  useEffect(() => {
    if (!isPlaying) return
    if (isVideoTask) return
    if (totalFrames <= 1) return

    const intervalId = window.setInterval(() => {
      setCurrentFrame((frame) => {
        if (frame >= totalFrames) {
          setIsPlaying(false)
          return frame
        }

        return frame + 1
      })
      setSelectedAnnotationId('')
    }, 1000)

    return () => window.clearInterval(intervalId)
  }, [isPlaying, isVideoTask, totalFrames])

  /**
   * 组装当前帧的完整对象状态：
   * - 单帧 shape：只取 frame === currentFrame
   * - track：同 id 的关键帧集合做插值，得到本帧几何
   */
  const frameObjectStates = useMemo(() => {
    const shapes = annotations.filter(
      (annotation) =>
        annotation.objectType === 'shape' && annotation.frame === currentFrame,
    )
    const tracks = new Map<string, RectangleAnnotation[]>()

    for (const annotation of annotations) {
      if (annotation.objectType !== 'track') continue

      tracks.set(annotation.id, [
        ...(tracks.get(annotation.id) ?? []),
        annotation,
      ])
    }

    const trackStates = [...tracks.values()]
      .map((trackFrames) => interpolateTrackAtFrame(trackFrames, currentFrame))
      .filter((annotation): annotation is RectangleAnnotation =>
        Boolean(annotation),
      )

    return [...shapes, ...trackStates]
  }, [annotations, currentFrame])

  // outside 关键帧需要留在侧栏中供用户恢复，但不能交给画布渲染。
  const frameAnnotations = useMemo(
    () => frameObjectStates.filter((annotation) => !annotation.outside),
    [frameObjectStates],
  )
  const mergeSelectedIds = useMemo(
    () => new Set(mergeSelectedStates.map((annotation) => annotation.id)),
    [mergeSelectedStates],
  )
  const operationMode = mergeMode ? 'merge' : splitMode ? 'split' : null

  /** 在数据写入阶段分配稳定对象编号，同一轨迹的所有关键帧共享一个编号。 */
  const assignDisplayIndexes = useCallback((items: RectangleAnnotation[]) => {
    const registry = displayIndexRegistryRef.current
    const activeKeys = new Set(
      items.map((item) => `${item.objectType}:${item.id}`),
    )
    const nextIndexes = new Map<string, number>()
    const nextCounters = { shape: 0, track: 0 }

    // 先保留当前对象已有编号，并清除已被合并、分割或删除对象留下的编号。
    for (const item of items) {
      const key = `${item.objectType}:${item.id}`
      const displayIndex =
        item.displayIndex ??
        (activeKeys.has(key) ? registry.indexes.get(key) : undefined)
      if (displayIndex === undefined) continue

      nextIndexes.set(key, displayIndex)
      nextCounters[item.objectType] = Math.max(
        nextCounters[item.objectType],
        displayIndex,
      )
    }

    const indexedItems = items.map((item) => {
      const key = `${item.objectType}:${item.id}`
      const registeredIndex = nextIndexes.get(key)
      if (registeredIndex !== undefined) {
        return { ...item, displayIndex: registeredIndex }
      }

      const displayIndex = ++nextCounters[item.objectType]
      nextIndexes.set(key, displayIndex)

      return { ...item, displayIndex }
    })

    registry.counters = nextCounters
    registry.indexes = nextIndexes

    return indexedItems
  }, [])

  const restoreAnnotations = useCallback(
    (stored: TwoDStoredAnnotations) => {
      const restored = assignDisplayIndexes(stored.annotations ?? [])
      replaceAnnotations(restored)
      setSelectedAnnotationId('')
      setActiveTool('cursor')
      setMergeMode(false)
      setSplitMode(false)
    },
    [assignDisplayIndexes, replaceAnnotations],
  )
  /** 保持持久化快照引用稳定，只有标注数据变化时才更新保存状态。 */
  const annotationDocument = useMemo(() => ({ annotations }), [annotations])
  const annotationPersistence = useAnnotationPersistence({
    data: annotationDocument,
    kind: task.kind,
    onRestore: restoreAnnotations,
    taskId: task.id,
  })

  /** 切换绘制工具时退出合并/分割，避免模式冲突 */
  const handleToolChange = useCallback((tool: CanvasTool) => {
    setActiveTool(tool)
    if (tool === 'cursor') return

    setMergeMode(false)
    setSplitMode(false)
    setMergeSelectedStates([])
  }, [])

  /**
   * 合并按钮：
   * - 首次点击进入选区模式
   * - 再次点击对已选对象执行 mergeShapesAndTracks
   */
  const handleMergeAction = useCallback(() => {
    setActiveTool('cursor')
    setSplitMode(false)
    setSelectedAnnotationId('')
    setIsPlaying(false)

    if (!mergeMode) {
      setMergeMode(true)
      setMergeSelectedStates([])
      return
    }

    commitAnnotations(
      '合并形状或轨迹',
      (currentAnnotations) => {
        const merged = mergeShapesAndTracks(
          currentAnnotations,
          mergeSelectedStates,
        )

        return merged ? assignDisplayIndexes(merged) : currentAnnotations
      },
      { frame: currentFrame },
    )
    setMergeMode(false)
    setMergeSelectedStates([])
  }, [
    assignDisplayIndexes,
    commitAnnotations,
    currentFrame,
    mergeMode,
    mergeSelectedStates,
  ])

  /** 进入/退出轨迹分割模式；分割具体生效发生在选中某个轨迹时 */
  const handleSplitModeToggle = useCallback(() => {
    setActiveTool('cursor')
    setMergeMode(false)
    setMergeSelectedStates([])
    setSelectedAnnotationId('')
    setIsPlaying(false)
    setSplitMode((enabled) => !enabled)
  }, [])

  /**
   * 选中对象的统一入口。
   * 普通模式更新 selectedAnnotationId；
   * 分割模式点击轨迹立即切分；
   * 合并模式切换候选选中，并校验标签/形状/同帧互斥。
   */
  const handleSelectAnnotation = useCallback(
    (annotationId: string) => {
      // Canvas 使用空 id 表示点击空白区域；必须先处理清空选择，再查找对象。
      if (!annotationId) {
        setSelectedAnnotationId('')
        return
      }

      const annotation = frameObjectStates.find(
        (item) => item.id === annotationId,
      )
      if (!annotation) return

      if (splitMode) {
        if (annotation.objectType !== 'track') return

        commitAnnotations(
          '分割轨迹',
          (currentAnnotations) => {
            const split = splitTrackAtFrame(currentAnnotations, annotation)

            return split ? assignDisplayIndexes(split) : currentAnnotations
          },
          { frame: currentFrame },
        )
        setSplitMode(false)
        setSelectedAnnotationId('')
        return
      }

      if (mergeMode) {
        setMergeSelectedStates((selectedStates) => {
          const selected = selectedStates.some(
            (state) => state.id === annotation.id,
          )
          if (selected) {
            return selectedStates.filter((state) => state.id !== annotation.id)
          }

          const firstState = selectedStates[0]
          const compatible =
            !firstState ||
            (String(firstState.labelId) === String(annotation.labelId) &&
              firstState.shapeType === annotation.shapeType &&
              !selectedStates.some((state) => state.frame === annotation.frame))

          return compatible
            ? [
                ...selectedStates,
                { ...annotation, points: [...annotation.points] },
              ]
            : selectedStates
        })
        return
      }

      setSelectedAnnotationId(annotationId)
    },
    [
      assignDisplayIndexes,
      commitAnnotations,
      currentFrame,
      frameObjectStates,
      mergeMode,
      splitMode,
    ],
  )

  const handleResetViewport = useCallback(() => {
    setResetViewportVersion((version) => version + 1)
  }, [])

  /** 进度条/输入切帧：限制范围并退出绘制、分割 */
  const handleFrameChange = useCallback(
    (frame: number) => {
      const nextFrame = Math.min(Math.max(frame, 1), totalFrames)

      setCurrentFrame(nextFrame)
      setSelectedAnnotationId('')
      setActiveTool('cursor')
      setSplitMode(false)
    },
    [totalFrames],
  )

  /** 播放/暂停；若已在末帧则从头开始 */
  const handleTogglePlay = useCallback(() => {
    if (totalFrames <= 1) return

    setActiveTool('cursor')
    setSplitMode(false)

    setIsPlaying((playing) => {
      if (playing) return false

      if (currentFrame >= totalFrames) {
        setCurrentFrame(1)
        setSelectedAnnotationId('')
      }

      return true
    })
  }, [currentFrame, totalFrames])

  const handlePrevFrame = useCallback(() => {
    setCurrentFrame((frame) => Math.max(frame - 1, 1))
    setSelectedAnnotationId('')
    setActiveTool('cursor')
    setSplitMode(false)
  }, [])

  const handleFirstFrame = useCallback(() => {
    setCurrentFrame(1)
    setSelectedAnnotationId('')
    setActiveTool('cursor')
    setSplitMode(false)
  }, [])

  const handleNextFrame = useCallback(() => {
    setCurrentFrame((frame) => Math.min(frame + 1, totalFrames))
    setSelectedAnnotationId('')
    setActiveTool('cursor')
    setSplitMode(false)
  }, [totalFrames])

  const handleLastFrame = useCallback(() => {
    setCurrentFrame(totalFrames)
    setSelectedAnnotationId('')
    setActiveTool('cursor')
    setSplitMode(false)
  }, [totalFrames])

  /** 画布创建新标注后分配侧栏编号并自动选中 */
  const handleCreateAnnotation = useCallback(
    (annotation: RectangleAnnotation) => {
      commitAnnotations(
        `创建${annotation.shapeType}`,
        (currentAnnotations) =>
          assignDisplayIndexes([...currentAnnotations, annotation]),
        { frame: currentFrame },
      )
      setSelectedAnnotationId(annotation.id)
    },
    [assignDisplayIndexes, commitAnnotations, currentFrame],
  )

  /**
   * 更新标注：
   * - shape：直接按 id 替换
   * - track：在当前帧写入/更新关键帧，供后续插值使用
   */
  const handleUpdateAnnotation = useCallback(
    (annotation: RectangleAnnotation) => {
      commitAnnotations(
        `修改${annotation.shapeType}`,
        (currentAnnotations) => {
          if (annotation.objectType === 'shape') {
            return currentAnnotations.map((item) =>
              item.id === annotation.id ? annotation : item,
            )
          }

          const keyframe = {
            ...annotation,
            frame: currentFrame,
            keyframe: true,
            points: [...annotation.points],
          }
          const hasCurrentKeyframe = currentAnnotations.some(
            (item) =>
              item.objectType === 'track' &&
              item.id === annotation.id &&
              item.frame === currentFrame,
          )

          if (hasCurrentKeyframe) {
            return currentAnnotations.map((item) =>
              item.objectType === 'track' &&
              item.id === annotation.id &&
              item.frame === currentFrame
                ? keyframe
                : item,
            )
          }

          return [...currentAnnotations, keyframe]
        },
        {
          frame: currentFrame,
          mergeKey: `update:${annotation.objectType}:${annotation.id}:${currentFrame}`,
        },
      )
    },
    [commitAnnotations, currentFrame],
  )

  const handleDeleteAnnotation = useCallback(
    (annotationId: string) => {
      commitAnnotations(
        '删除标注',
        (currentAnnotations) =>
          currentAnnotations.filter(
            (annotation) => annotation.id !== annotationId,
          ),
        { frame: currentFrame },
      )
      setSelectedAnnotationId((selectedId) =>
        selectedId === annotationId ? '' : selectedId,
      )
    },
    [commitAnnotations, currentFrame],
  )

  /**
   * 侧栏切换轨迹关键帧：
   * - 打开：若当前帧尚无关键帧则新增
   * - 关闭：删除当前帧关键帧（首帧和唯一关键帧不允许删除）
   */
  const handleToggleTrackKeyframe = useCallback(
    (annotation: RectangleAnnotation, keyframe: boolean) => {
      if (annotation.objectType !== 'track') return

      commitAnnotations(
        '切换轨迹关键帧',
        (currentAnnotations) => {
          const trackFrames = currentAnnotations
            .filter(
              (item) =>
                item.objectType === 'track' && item.id === annotation.id,
            )
            .sort((left, right) => left.frame - right.frame)
          const firstFrame = trackFrames[0]?.frame

          if (!keyframe) {
            if (currentFrame === firstFrame || trackFrames.length <= 1) {
              return currentAnnotations
            }

            return currentAnnotations.filter(
              (item) =>
                !(
                  item.objectType === 'track' &&
                  item.id === annotation.id &&
                  item.frame === currentFrame
                ),
            )
          }

          const hasCurrentKeyframe = trackFrames.some(
            (item) => item.frame === currentFrame,
          )
          if (hasCurrentKeyframe) return currentAnnotations

          return [
            ...currentAnnotations,
            {
              ...annotation,
              frame: currentFrame,
              keyframe: true,
              points: [...annotation.points],
            },
          ]
        },
        { frame: currentFrame },
      )
    },
    [commitAnnotations, currentFrame],
  )

  /**
   * 侧栏切换轨迹 outside（本帧不可见）。
   * outside 是关键帧属性；在插值帧切换时需要先落成新关键帧。
   */
  const handleToggleTrackOutside = useCallback(
    (annotation: RectangleAnnotation, outside: boolean) => {
      if (annotation.objectType !== 'track') return

      commitAnnotations(
        '切换轨迹可见性',
        (currentAnnotations) => {
          const outsideKeyframe = {
            ...annotation,
            frame: currentFrame,
            keyframe: true,
            outside,
            points: [...annotation.points],
          }
          const hasCurrentKeyframe = currentAnnotations.some(
            (item) =>
              item.objectType === 'track' &&
              item.id === annotation.id &&
              item.frame === currentFrame,
          )

          if (!hasCurrentKeyframe) {
            return [...currentAnnotations, outsideKeyframe]
          }

          return currentAnnotations.map((item) =>
            item.objectType === 'track' &&
            item.id === annotation.id &&
            item.frame === currentFrame
              ? outsideKeyframe
              : item,
          )
        },
        { frame: currentFrame },
      )

      if (outside) {
        setSelectedAnnotationId('')
      }
    },
    [commitAnnotations, currentFrame],
  )

  const resetOperationState = useCallback(() => {
    setActiveTool('cursor')
    setMergeMode(false)
    setSplitMode(false)
    setMergeSelectedStates([])
    setSelectedAnnotationId('')
    setIsPlaying(false)
  }, [])

  /** 清空任务中的全部帧、全部形状和轨迹关键帧，并保留一次可撤销记录。 */
  const handleClearAllAnnotations = useCallback(() => {
    if (annotations.length === 0) return

    commitAnnotations('清空全部标注', () => [], { frame: currentFrame })
    resetOperationState()
  }, [annotations.length, commitAnnotations, currentFrame, resetOperationState])

  /** 轨迹的多条关键帧属于同一个对象，侧栏清空提示按对象数而非记录数统计。 */
  const totalAnnotationCount = useMemo(
    () =>
      new Set(
        annotations.map(
          (annotation) => `${annotation.objectType}:${annotation.id}`,
        ),
      ).size,
    [annotations],
  )

  const handleUndo = useCallback(() => {
    const action = undo()
    if (!action) return

    resetOperationState()
    if (action.frame !== undefined) setCurrentFrame(action.frame)
  }, [resetOperationState, undo])

  const handleRedo = useCallback(() => {
    const action = redo()
    if (!action) return

    resetOperationState()
    if (action.frame !== undefined) setCurrentFrame(action.frame)
  }, [redo, resetOperationState])

  useEffect(() => {
    function handleHistoryShortcut(event: KeyboardEvent) {
      const modifierPressed = event.ctrlKey || event.metaKey
      if (!modifierPressed) return

      const target = event.target as HTMLElement | null
      const isTextInput =
        target?.isContentEditable ||
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT'
      if (isTextInput) return

      const key = event.key.toLowerCase()
      const wantsUndo = key === 'z' && !event.shiftKey
      const wantsRedo = key === 'y' || (key === 'z' && event.shiftKey)
      if ((!wantsUndo || !canUndo) && (!wantsRedo || !canRedo)) return

      event.preventDefault()
      if (wantsUndo) handleUndo()
      if (wantsRedo) handleRedo()
    }

    window.addEventListener('keydown', handleHistoryShortcut)
    return () => window.removeEventListener('keydown', handleHistoryShortcut)
  }, [canRedo, canUndo, handleRedo, handleUndo])

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      {/* 顶部：任务信息 + 进度条 + 切帧/播放控制 */}
      <AnnotationProgressHeader
        canRedo={canRedo}
        canUndo={canUndo}
        currentFrame={currentFrame}
        filename={frameFilename}
        isPlaying={isPlaying}
        onExport={() => setExportDialogOpen(true)}
        onFirstFrame={handleFirstFrame}
        onFrameChange={handleFrameChange}
        onLastFrame={handleLastFrame}
        onNextFrame={handleNextFrame}
        onPrevFrame={handlePrevFrame}
        onRedo={handleRedo}
        onSave={() => void annotationPersistence.save()}
        onTogglePlay={handleTogglePlay}
        onUndo={handleUndo}
        redoName={redoName}
        saveError={annotationPersistence.error}
        saveStatus={annotationPersistence.status}
        totalFrames={totalFrames}
        undoName={undoName}
      />

      <div className="grid min-h-0 flex-1 grid-cols-1 grid-rows-[auto_minmax(24rem,1fr)] gap-3 overflow-y-auto pt-3 lg:grid-cols-[3.5rem_minmax(0,1fr)_18rem] lg:grid-rows-1 lg:gap-4 lg:overflow-hidden lg:pt-4 xl:grid-cols-[3.5rem_minmax(0,1fr)_20rem]">
        {/* 左侧：工具、标签、合并/分割入口 */}
        <CanvasToolbar
          activeTool={activeTool}
          drawingObjectType={drawingObjectType}
          labels={labels}
          mergeMode={mergeMode}
          mergeSelectionCount={mergeSelectedStates.length}
          selectedLabel={selectedLabel}
          onDrawingObjectTypeChange={setDrawingObjectType}
          onMergeAction={handleMergeAction}
          onResetViewport={handleResetViewport}
          onSelectLabel={setSelectedLabel}
          onSplitModeToggle={handleSplitModeToggle}
          onToolChange={handleToolChange}
          splitMode={splitMode}
        />

        {/* 中间：当前帧画布；key 变化会重建视口 */}
        <div className="flex min-h-0 items-center justify-center overflow-hidden rounded-lg border border-primary/40">
          <Canvas2d
            key={resetViewportVersion}
            activeTool={activeTool}
            annotations={frameAnnotations}
            currentFrame={currentFrame}
            currentLabel={selectedLabel}
            drawingObjectType={drawingObjectType}
            errorMessage={mediaSource.error}
            imageElement={frameImageElement}
            imageSize={frameImageSize}
            isPlaying={isPlaying}
            onCreateAnnotation={handleCreateAnnotation}
            onDeleteAnnotation={handleDeleteAnnotation}
            onSelectAnnotation={handleSelectAnnotation}
            onToolChange={handleToolChange}
            onUpdateAnnotation={handleUpdateAnnotation}
            operationMode={operationMode}
            operationSelectedIds={mergeSelectedIds}
            selectedAnnotationId={selectedAnnotationId}
          />
        </div>

        {/* 右侧：当前帧对象列表（含 outside），以及关键帧/outside 切换 */}
        <AnnotationObjectSidebar
          annotations={frameObjectStates}
          currentFrame={currentFrame}
          totalAnnotationCount={totalAnnotationCount}
          selectedAnnotationId={selectedAnnotationId}
          onClearAll={handleClearAllAnnotations}
          onDeleteAnnotation={handleDeleteAnnotation}
          onSelectAnnotation={handleSelectAnnotation}
          onToggleTrackOutside={handleToggleTrackOutside}
          onToggleTrackKeyframe={handleToggleTrackKeyframe}
        />
      </div>

      {task.kind === 'image' && (
        <ImageAnnotationExportDialog
          annotations={annotations}
          frames={mediaSource.imageFrames}
          labels={labels}
          open={exportDialogOpen}
          task={task}
          onOpenChange={setExportDialogOpen}
        />
      )}
      {isVideoTask && (
        <VideoAnnotationExportDialog
          annotations={annotations}
          duration={videoFrameSource.duration}
          fps={videoFps}
          imageSize={videoFrameSource.imageSize}
          labels={labels}
          open={exportDialogOpen}
          startOffsetSeconds={videoFrameSource.startOffsetSeconds}
          task={task}
          totalFrames={totalFrames}
          videoFilename={videoFilename}
          videoSrc={mediaSource.videoSrc}
          onOpenChange={setExportDialogOpen}
        />
      )}
    </div>
  )
}
