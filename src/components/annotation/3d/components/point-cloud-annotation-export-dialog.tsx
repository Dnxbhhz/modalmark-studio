import { useState } from 'react'
import { Download, LoaderCircle } from 'lucide-react'
import {
  exportPointCloudAnnotations,
  type PointCloudAnnotationExportFormat,
} from '../utils/point-cloud-annotation-export'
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
  PointCloudFrame,
  PointCloudTextureCalibration,
} from '@/components/annotation/3d/data/point-cloud-frames'
import type {
  CuboidAnnotation,
  PointCloudSegmentationAnnotation,
} from '@/components/annotation/3d/types'
import type { DemoTask, TaskLabel } from '@/data/tasks'

type PointCloudAnnotationExportDialogProps = {
  calibration?: PointCloudTextureCalibration
  cuboids: CuboidAnnotation[]
  frames: PointCloudFrame[]
  labels: TaskLabel[]
  onOpenChange: (open: boolean) => void
  open: boolean
  segmentations: PointCloudSegmentationAnnotation[]
  task: DemoTask
}

export function PointCloudAnnotationExportDialog({
  calibration,
  cuboids,
  frames,
  labels,
  onOpenChange,
  open,
  segmentations,
  task,
}: PointCloudAnnotationExportDialogProps) {
  const [format, setFormat] =
    useState<PointCloudAnnotationExportFormat>('modalmark')
  const [includeResources, setIncludeResources] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [error, setError] = useState('')

  async function handleExport() {
    setError('')
    setExporting(true)
    try {
      await exportPointCloudAnnotations({
        calibration,
        cuboids,
        format,
        frames,
        includeResources,
        labels,
        segmentations,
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
          <DialogTitle>导出点云标注</DialogTitle>
          <DialogDescription>
            导出 {frames.length} 帧点云中的 {cuboids.length} 条 Cuboid 关键帧和{' '}
            {segmentations.length} 条点云分割。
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
                variant={format === 'openlabel' ? 'default' : 'outline'}
                role="radio"
                aria-checked={format === 'openlabel'}
                onClick={() => setFormat('openlabel')}
              >
                OpenLABEL JSON
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              {format === 'modalmark'
                ? '完整保留 Cuboid、轨迹关键帧、点索引和标定参数。'
                : 'Cuboid 使用四元数表达，点云分割以 point_indices 向量保存。'}
            </p>
          </div>

          <label className="flex cursor-pointer items-start gap-3 border-t pt-4">
            <input
              type="checkbox"
              className="mt-0.5 size-4 accent-primary"
              checked={includeResources}
              onChange={(event) => setIncludeResources(event.target.checked)}
            />
            <span>
              <span className="block text-sm font-medium">
                包含点云与参考资源
              </span>
              <span className="mt-1 block text-xs text-muted-foreground">
                开启后导出 ZIP，包含 PCD、参考图片、标定配置和标注文档。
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
            {exporting ? '导出中' : includeResources ? '导出 ZIP' : '导出 JSON'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
