import { useMemo, useState } from 'react'
import { Download, LoaderCircle } from 'lucide-react'
import {
  exportImageAnnotations,
  getUnsupportedCocoAnnotationCount,
  type ImageAnnotationExportFormat,
} from '../utils/image-annotation-export'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import type { TaskImageFrame } from '@/components/annotation/2d/hooks/use-task-media-source'
import type {
  CanvasLabel,
  RectangleAnnotation,
} from '@/components/annotation/2d/types'
import type { DemoTask } from '@/data/tasks'

type ImageAnnotationExportDialogProps = {
  annotations: RectangleAnnotation[]
  frames: TaskImageFrame[]
  labels: CanvasLabel[]
  onOpenChange: (open: boolean) => void
  open: boolean
  task: DemoTask
}

export function ImageAnnotationExportDialog({
  annotations,
  frames,
  labels,
  onOpenChange,
  open,
  task,
}: ImageAnnotationExportDialogProps) {
  const [format, setFormat] = useState<ImageAnnotationExportFormat>('modalmark')
  const [includeImages, setIncludeImages] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [error, setError] = useState('')
  const unsupportedCount = useMemo(
    () => getUnsupportedCocoAnnotationCount(annotations),
    [annotations],
  )

  async function handleExport() {
    setError('')
    setExporting(true)
    try {
      await exportImageAnnotations({
        annotations,
        format,
        frames,
        includeImages,
        labels,
        task,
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
          <DialogTitle>导出图片标注</DialogTitle>
          <DialogDescription>
            导出当前任务中的 {frames.length} 张图片和 {annotations.length}{' '}
            条标注记录。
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
                variant={format === 'coco' ? 'default' : 'outline'}
                role="radio"
                aria-checked={format === 'coco'}
                onClick={() => setFormat('coco')}
              >
                COCO JSON
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              {format === 'modalmark'
                ? '完整保留所有形状、轨迹关键帧和 Mask 数据。'
                : '兼容常见视觉训练流程；椭圆会转换为多边形。'}
            </p>
          </div>

          <label className="flex cursor-pointer items-start gap-3 border-t pt-4">
            <input
              type="checkbox"
              className="mt-0.5 size-4 accent-primary"
              checked={includeImages}
              onChange={(event) => setIncludeImages(event.target.checked)}
            />
            <span>
              <span className="block text-sm font-medium">包含原始图片</span>
              <span className="mt-1 block text-xs text-muted-foreground">
                开启后导出 ZIP，内含 annotations.json、manifest.json 和
                images/。
              </span>
            </span>
          </label>

          {format === 'coco' && unsupportedCount > 0 && (
            <p className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
              当前有 {unsupportedCount} 条线、点或 2D Cuboid 标注无法用标准 COCO
              表达，导出时会跳过。
            </p>
          )}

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
            disabled={exporting || frames.length === 0}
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
            {exporting ? '导出中' : includeImages ? '导出 ZIP' : '导出 JSON'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
