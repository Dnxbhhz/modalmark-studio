import { useState } from 'react'
import { Download, LoaderCircle } from 'lucide-react'
import {
  exportVideoAnnotations,
  type VideoAnnotationExportFormat,
} from '../utils/video-annotation-export'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import type {
  CanvasLabel,
  CanvasSize,
  RectangleAnnotation,
} from '@/components/annotation/2d/types'
import type { DemoTask } from '@/data/tasks'

type VideoAnnotationExportDialogProps = {
  annotations: RectangleAnnotation[]
  duration: number
  fps: number
  imageSize: CanvasSize
  labels: CanvasLabel[]
  onOpenChange: (open: boolean) => void
  open: boolean
  startOffsetSeconds: number
  task: DemoTask
  totalFrames: number
  videoFilename: string
  videoSrc: string
}

export function VideoAnnotationExportDialog({
  annotations,
  duration,
  fps,
  imageSize,
  labels,
  onOpenChange,
  open,
  startOffsetSeconds,
  task,
  totalFrames,
  videoFilename,
  videoSrc,
}: VideoAnnotationExportDialogProps) {
  const [format, setFormat] = useState<VideoAnnotationExportFormat>('modalmark')
  const [includeVideo, setIncludeVideo] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [error, setError] = useState('')

  async function handleExport() {
    setError('')
    setExporting(true)
    try {
      await exportVideoAnnotations({
        annotations,
        duration,
        format,
        fps,
        height: imageSize.height,
        includeVideo,
        labels,
        startOffsetSeconds,
        task,
        totalFrames,
        videoFilename,
        videoSrc,
        width: imageSize.width,
      })
      onOpenChange(false)
    } catch (exportError) {
      setError(
        exportError instanceof Error ? exportError.message : '导出标注失败',
      )
    } finally {
      setExporting(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (exporting) return
        setError('')
        onOpenChange(nextOpen)
      }}
    >
      <DialogContent className="p-4 sm:max-w-lg sm:p-6">
        <DialogHeader>
          <DialogTitle>导出视频标注</DialogTitle>
          <DialogDescription>
            导出 {totalFrames} 帧视频中的 {annotations.length}{' '}
            条形状与轨迹关键帧记录。
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          <div className="space-y-2">
            <p className="text-sm font-medium">导出格式</p>
            <div
              className="grid grid-cols-2 gap-2"
              role="radiogroup"
              aria-label="导出格式"
            >
              <Button
                type="button"
                size="sm"
                className="min-w-0 px-2 text-xs sm:text-sm"
                variant={format === 'modalmark' ? 'default' : 'outline'}
                role="radio"
                aria-checked={format === 'modalmark'}
                onClick={() => setFormat('modalmark')}
              >
                ModalMark JSON
              </Button>
              <Button
                type="button"
                size="sm"
                className="min-w-0 px-2 text-xs sm:text-sm"
                variant={format === 'cvat' ? 'default' : 'outline'}
                role="radio"
                aria-checked={format === 'cvat'}
                onClick={() => setFormat('cvat')}
              >
                CVAT XML
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              {format === 'modalmark'
                ? '无损保留轨迹 ID、关键帧、不可见状态和时间戳。'
                : '使用 CVAT for video 1.1 结构，帧号会转换为从 0 开始。'}
            </p>
          </div>

          <label className="flex cursor-pointer items-start gap-3 border-t pt-4">
            <input
              type="checkbox"
              className="mt-0.5 size-4 accent-primary"
              checked={includeVideo}
              onChange={(event) => setIncludeVideo(event.target.checked)}
            />
            <span>
              <span className="block text-sm font-medium">包含原始视频</span>
              <span className="mt-1 block text-xs text-muted-foreground">
                开启后导出 ZIP，内含标注文档、manifest.json 和 video/。
              </span>
            </span>
          </label>

          {error && (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          )}
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={exporting}
            onClick={() => onOpenChange(false)}
          >
            取消
          </Button>
          <Button
            type="button"
            disabled={exporting || !videoSrc}
            onClick={() => void handleExport()}
          >
            {exporting ? (
              <LoaderCircle
                className="size-4 animate-spin"
                aria-hidden="true"
              />
            ) : (
              <Download className="size-4" aria-hidden="true" />
            )}
            {exporting ? '导出中' : includeVideo ? '导出 ZIP' : '导出标注'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
