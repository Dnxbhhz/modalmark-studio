import { useCallback, useEffect, useMemo, useState } from 'react'
import { AnnotationProgressHeader } from '@/components/annotation/components/annotation-progress-header'
import { useAnnotationPersistence } from '@/components/annotation/hooks/use-annotation-persistence'
import { PointCloudCanvas } from './components/point-cloud-canvas'
import { PointCloudAnnotationExportDialog } from './components/point-cloud-annotation-export-dialog'
import { ThreeDObjectSidebar } from './components/three-d-object-sidebar'
import { ThreeDToolbar } from './components/three-d-toolbar'
import type {
  Cuboid3d,
  CuboidAnnotation,
  PointCloudSegmentationAnnotation,
  ThreeDObjectType,
  ThreeDTool,
} from './types'
import { useCuboidAnnotations } from './hooks/use-cuboid-annotations'
import { usePointCloudSegmentations } from './hooks/use-point-cloud-segmentations'
import { usePointCloudMediaSource } from './hooks/use-point-cloud-media-source'
import type { DemoTask } from '@/data/tasks'

type ThreeDWorkspaceProps = {
  task: DemoTask
}

type ThreeDStoredAnnotations = {
  cuboids: CuboidAnnotation[]
  segmentations: PointCloudSegmentationAnnotation[]
}

export function ThreeDWorkspace({ task }: ThreeDWorkspaceProps) {
  const mediaSource = usePointCloudMediaSource(task)
  const totalFrames = Math.max(mediaSource.frames.length, 1)
  const labels = task.labels?.length
    ? task.labels
    : [
        { color: '#38bdf8', id: 'vehicle', name: 'Vehicle' },
        { color: '#fb7185', id: 'pedestrian', name: 'Pedestrian' },
        { color: '#facc15', id: 'cyclist', name: 'Cyclist' },
      ]
  const [currentFrame, setCurrentFrame] = useState(1)
  const [isPlaying, setIsPlaying] = useState(false)
  const [exportDialogOpen, setExportDialogOpen] = useState(false)
  const [activeTool, setActiveTool] = useState<ThreeDTool>('move')
  const [drawingObjectType, setDrawingObjectType] =
    useState<ThreeDObjectType>('shape')
  const [mergeMode, setMergeMode] = useState(false)
  const [mergeSelectedStates, setMergeSelectedStates] = useState<
    CuboidAnnotation[]
  >([])
  const [splitMode, setSplitMode] = useState(false)
  const [selectedLabel, setSelectedLabel] = useState(labels[0]!)
  const [selectedAnnotationId, setSelectedAnnotationId] = useState('')
  const {
    annotations,
    createAnnotation,
    deleteAnnotation,
    frameObjectStates,
    mergeAnnotations,
    replaceAnnotations,
    splitTrack,
    toggleTrackKeyframe,
    toggleTrackOutside,
    updateAnnotation,
  } = useCuboidAnnotations(currentFrame)
  const {
    createSegmentation,
    deleteSegmentation,
    eraseSegmentation,
    frameSegmentations,
    replaceSegmentations,
    segmentations,
  } = usePointCloudSegmentations(currentFrame)
  const restoreAnnotations = useCallback(
    (stored: ThreeDStoredAnnotations) => {
      replaceAnnotations(stored.cuboids ?? [])
      replaceSegmentations(stored.segmentations ?? [])
      setSelectedAnnotationId('')
      setActiveTool('move')
      setMergeMode(false)
      setSplitMode(false)
    },
    [replaceAnnotations, replaceSegmentations],
  )
  /** 保持持久化快照引用稳定，避免视图刷新被误判为标注已修改。 */
  const annotationDocument = useMemo(
    () => ({ cuboids: annotations, segmentations }),
    [annotations, segmentations],
  )
  const annotationPersistence = useAnnotationPersistence({
    data: annotationDocument,
    kind: task.kind,
    onRestore: restoreAnnotations,
    taskId: task.id,
  })
  const frame = mediaSource.frames[currentFrame - 1]
  const visibleFrameAnnotations = frameObjectStates.filter(
    (annotation) => !annotation.outside,
  )
  const highlightedAnnotationIds = useMemo(
    () => mergeSelectedStates.map((annotation) => annotation.id),
    [mergeSelectedStates],
  )
  const selectedSegmentation = frameSegmentations.find(
    (segmentation) => segmentation.id === selectedAnnotationId,
  )

  useEffect(() => {
    if (!isPlaying || totalFrames <= 1) return

    // PCD 解析开销高于图片，首版使用低频顺序预览，避免同时堆积多个解析任务。
    const intervalId = window.setInterval(() => {
      setSelectedAnnotationId('')
      setActiveTool('move')
      setCurrentFrame((value) => {
        if (value >= totalFrames) {
          setIsPlaying(false)
          return value
        }
        return value + 1
      })
    }, 1200)

    return () => window.clearInterval(intervalId)
  }, [isPlaying, totalFrames])

  const handleFrameChange = useCallback(
    (value: number) => {
      setCurrentFrame(Math.min(Math.max(value, 1), totalFrames))
      setIsPlaying(false)
      setActiveTool('move')
      setSplitMode(false)
      setSelectedAnnotationId('')
    },
    [totalFrames],
  )

  const handleTogglePlay = useCallback(() => {
    if (totalFrames <= 1) return
    setIsPlaying((playing) => {
      if (playing) return false
      if (currentFrame >= totalFrames) {
        setCurrentFrame(1)
        setSelectedAnnotationId('')
        setActiveTool('move')
      }
      return true
    })
  }, [currentFrame, totalFrames])

  /** 显式切换工具时退出合并/分割，避免拾取事件同时执行多个动作。 */
  const handleToolChange = useCallback((tool: ThreeDTool) => {
    setActiveTool(tool)
    setMergeMode(false)
    setMergeSelectedStates([])
    setSplitMode(false)
  }, [])

  /** 第一次点击进入多选，第二次点击提交合并。候选可跨帧保留。 */
  const handleMergeAction = useCallback(() => {
    setActiveTool('move')
    setSplitMode(false)
    setSelectedAnnotationId('')
    setIsPlaying(false)

    if (!mergeMode) {
      setMergeMode(true)
      setMergeSelectedStates([])
      return
    }

    mergeAnnotations(mergeSelectedStates)
    setMergeMode(false)
    setMergeSelectedStates([])
  }, [mergeAnnotations, mergeMode, mergeSelectedStates])

  const handleSplitModeToggle = useCallback(() => {
    setActiveTool('move')
    setMergeMode(false)
    setMergeSelectedStates([])
    setSelectedAnnotationId('')
    setIsPlaying(false)
    setSplitMode((enabled) => !enabled)
  }, [])

  /** 主视图和侧栏共用选择入口，并按当前操作模式分流。 */
  const handleSelectAnnotation = useCallback(
    (annotationId: string) => {
      if (!annotationId) {
        setSelectedAnnotationId('')
        return
      }
      const segmentation = frameSegmentations.find(
        (item) => item.id === annotationId,
      )
      if (segmentation) {
        if (!mergeMode && !splitMode) setSelectedAnnotationId(annotationId)
        return
      }

      const annotation = frameObjectStates.find(
        (item) => item.id === annotationId,
      )
      if (!annotation) return

      if (splitMode) {
        if (annotation.objectType !== 'track') return
        splitTrack(annotation)
        setSplitMode(false)
        setSelectedAnnotationId('')
        return
      }

      if (mergeMode) {
        setMergeSelectedStates((selectedStates) => {
          if (selectedStates.some((state) => state.id === annotation.id)) {
            return selectedStates.filter((state) => state.id !== annotation.id)
          }
          const firstState = selectedStates[0]
          const compatible =
            !firstState ||
            (String(firstState.label.id) === String(annotation.label.id) &&
              !selectedStates.some((state) => state.frame === annotation.frame))
          return compatible ? [...selectedStates, annotation] : selectedStates
        })
        return
      }

      setSelectedAnnotationId(annotationId)
    },
    [frameObjectStates, frameSegmentations, mergeMode, splitMode, splitTrack],
  )

  /** 创建后立即选中新对象，并按照工作台约定返回移动模式。 */
  const handleCreateAnnotation = useCallback(
    (cuboid: Cuboid3d) => {
      const annotation = createAnnotation({
        cuboid,
        label: selectedLabel,
        objectType: drawingObjectType,
      })
      setSelectedAnnotationId(annotation.id)
      setActiveTool('move')
    },
    [createAnnotation, drawingObjectType, selectedLabel],
  )

  const handleDeleteAnnotation = useCallback(
    (id: string) => {
      if (frameSegmentations.some((segmentation) => segmentation.id === id)) {
        deleteSegmentation(id)
      } else {
        deleteAnnotation(id)
      }
      setSelectedAnnotationId((selectedId) =>
        selectedId === id ? '' : selectedId,
      )
      if (selectedAnnotationId === id && activeTool === 'eraser') {
        setActiveTool('move')
      }
    },
    [
      activeTool,
      deleteAnnotation,
      deleteSegmentation,
      frameSegmentations,
      selectedAnnotationId,
    ],
  )

  const handleCreateSegmentation = useCallback(
    (pointIndices: number[]) => {
      const id = createSegmentation({
        label: selectedLabel,
        pointIndices,
        selectedId: selectedSegmentation?.id ?? '',
      })
      if (id) setSelectedAnnotationId(id)
    },
    [createSegmentation, selectedLabel, selectedSegmentation?.id],
  )

  const handleEraseSegmentation = useCallback(
    (pointIndices: number[]) => {
      if (!selectedSegmentation) return
      eraseSegmentation(selectedSegmentation.id, pointIndices)
      const erasedPoints = new Set(pointIndices)
      const hasRemainingPoints = selectedSegmentation.pointIndices.some(
        (pointIndex) => !erasedPoints.has(pointIndex),
      )
      if (!hasRemainingPoints) {
        setSelectedAnnotationId('')
        setActiveTool('move')
      }
    },
    [eraseSegmentation, selectedSegmentation],
  )

  useEffect(() => {
    function handleDeleteShortcut(event: KeyboardEvent) {
      if (!selectedAnnotationId) return
      if (event.key !== 'Delete' && event.key !== 'Backspace') return
      const target = event.target as HTMLElement | null
      if (target?.isContentEditable || target?.tagName === 'INPUT') return
      event.preventDefault()
      handleDeleteAnnotation(selectedAnnotationId)
    }

    window.addEventListener('keydown', handleDeleteShortcut)
    return () => window.removeEventListener('keydown', handleDeleteShortcut)
  }, [handleDeleteAnnotation, selectedAnnotationId])

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <AnnotationProgressHeader
        canRedo={false}
        canUndo={false}
        currentFrame={currentFrame}
        filename={frame?.filename}
        isPlaying={isPlaying}
        onExport={() => setExportDialogOpen(true)}
        onFirstFrame={() => handleFrameChange(1)}
        onFrameChange={handleFrameChange}
        onLastFrame={() => handleFrameChange(totalFrames)}
        onNextFrame={() => handleFrameChange(currentFrame + 1)}
        onPrevFrame={() => handleFrameChange(currentFrame - 1)}
        onRedo={() => undefined}
        onSave={() => void annotationPersistence.save()}
        onTogglePlay={handleTogglePlay}
        onUndo={() => undefined}
        saveError={annotationPersistence.error}
        saveStatus={annotationPersistence.status}
        totalFrames={totalFrames}
      />

      <div className="grid min-h-0 flex-1 grid-cols-1 grid-rows-[auto_minmax(0,1fr)] gap-3 overflow-hidden pt-3 lg:grid-cols-[3.5rem_minmax(0,1fr)_18rem] lg:grid-rows-1 lg:gap-4 lg:pt-4 xl:grid-cols-[3.5rem_minmax(0,1fr)_20rem]">
        <ThreeDToolbar
          activeTool={activeTool}
          canEraseSegmentation={Boolean(selectedSegmentation)}
          drawingObjectType={drawingObjectType}
          labels={labels}
          mergeMode={mergeMode}
          mergeSelectionCount={mergeSelectedStates.length}
          selectedLabel={selectedLabel}
          onDrawingObjectTypeChange={setDrawingObjectType}
          onMergeAction={handleMergeAction}
          onSelectLabel={setSelectedLabel}
          onSplitModeToggle={handleSplitModeToggle}
          onToolChange={handleToolChange}
          splitMode={splitMode}
        />
        <div className="flex min-h-0 items-center justify-center overflow-hidden rounded-lg border border-primary/40">
          {frame ? (
            <PointCloudCanvas
              activeTool={activeTool}
              annotations={visibleFrameAnnotations}
              currentLabel={selectedLabel}
              filename={frame.filename}
              highlightedAnnotationIds={highlightedAnnotationIds}
              onCreateAnnotation={handleCreateAnnotation}
              onCreateSegmentation={handleCreateSegmentation}
              onEraseSegmentation={handleEraseSegmentation}
              onSelectAnnotation={handleSelectAnnotation}
              onToolChange={handleToolChange}
              onUpdateAnnotation={updateAnnotation}
              selectedAnnotationId={selectedAnnotationId}
              selectedSegmentationId={selectedSegmentation?.id ?? ''}
              segmentations={frameSegmentations}
              src={frame.src}
              textureCalibration={mediaSource.calibration}
              textureImageSrc={frame.imageSrc}
            />
          ) : (
            <div className="grid size-full min-h-136 place-items-center text-sm text-muted-foreground">
              {mediaSource.loading
                ? '正在解析点云数据…'
                : mediaSource.error || '未找到 PCD 数据'}
            </div>
          )}
        </div>
        <ThreeDObjectSidebar
          annotations={[...frameObjectStates, ...frameSegmentations]}
          currentFrame={currentFrame}
          referenceImageName={frame?.imageFilename}
          referenceImageSrc={frame?.imageSrc}
          selectedId={selectedAnnotationId}
          onDelete={handleDeleteAnnotation}
          onSelect={handleSelectAnnotation}
          onToggleTrackKeyframe={toggleTrackKeyframe}
          onToggleTrackOutside={(annotation, outside) => {
            toggleTrackOutside(annotation, outside)
            if (outside) setSelectedAnnotationId('')
          }}
        />
      </div>

      <PointCloudAnnotationExportDialog
        calibration={mediaSource.calibration}
        cuboids={annotations}
        frames={mediaSource.frames}
        labels={labels}
        open={exportDialogOpen}
        segmentations={segmentations}
        task={task}
        onOpenChange={setExportDialogOpen}
      />
    </div>
  )
}
