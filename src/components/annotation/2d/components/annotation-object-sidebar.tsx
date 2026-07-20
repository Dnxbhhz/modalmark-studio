import { useState } from 'react'
import { Eye, EyeOff, Star, StarOff, Trash2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import type { RectangleAnnotation } from '../types'

type AnnotationObjectSidebarProps = {
  annotations: RectangleAnnotation[]
  currentFrame: number
  onClearAll: () => void
  onDeleteAnnotation: (annotationId: string) => void
  onSelectAnnotation: (annotationId: string) => void
  onToggleTrackKeyframe: (
    annotation: RectangleAnnotation,
    keyframe: boolean,
  ) => void
  onToggleTrackOutside: (
    annotation: RectangleAnnotation,
    outside: boolean,
  ) => void
  selectedAnnotationId: string
  totalAnnotationCount: number
}

export function AnnotationObjectSidebar({
  annotations,
  currentFrame,
  onClearAll,
  onDeleteAnnotation,
  onSelectAnnotation,
  onToggleTrackKeyframe,
  onToggleTrackOutside,
  selectedAnnotationId,
  totalAnnotationCount,
}: AnnotationObjectSidebarProps) {
  const [clearDialogOpen, setClearDialogOpen] = useState(false)

  function getShapeName(shapeType: string) {
    if (shapeType === 'cuboid') return 'Cuboid'
    if (shapeType === 'mask') return 'Mask'
    if (shapeType === 'polygon') return 'Polygon'
    if (shapeType === 'polyline') return 'Polyline'
    if (shapeType === 'points') return 'Points'

    return shapeType === 'ellipse' ? 'Ellipse' : 'Rectangle'
  }

  return (
    <aside className="hidden min-h-0 flex-col overflow-hidden rounded-lg border border-primary/40 bg-card lg:flex">
      <div className="flex shrink-0 items-start justify-between gap-3 border-b p-3 xl:p-4">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold">标注对象</h3>
          <p className="mt-1 text-xs text-muted-foreground">
            轨迹对象可在当前帧设置关键帧
          </p>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-8 shrink-0"
          disabled={totalAnnotationCount === 0}
          title="清空整个任务的标注"
          aria-label="清空整个任务的标注"
          onClick={() => setClearDialogOpen(true)}
        >
          <Trash2 className="size-4" aria-hidden="true" />
        </Button>
      </div>
      <div className="scrollbar-thin min-h-0 flex-1 space-y-2 overflow-y-auto p-3 xl:p-4">
        {annotations.length > 0 ? (
          annotations.map((annotation) => {
            const isTrack = annotation.objectType === 'track'
            const isKeyframe = annotation.keyframe ?? !isTrack
            const isOutside = annotation.outside ?? false
            const displayIndex = annotation.displayIndex ?? 1
            const keyframeDisabled =
              isTrack &&
              isKeyframe &&
              ((annotation.keyframeCount ?? 0) <= 1 ||
                annotation.firstKeyframeFrame === currentFrame)

            return (
              <div
                key={annotation.id}
                className="flex w-full cursor-pointer flex-col gap-2 rounded-md border bg-background px-3 py-2 text-left text-sm transition hover:bg-accent data-[selected=true]:border-primary data-[selected=true]:bg-primary/10"
                data-selected={selectedAnnotationId === annotation.id}
                role="button"
                tabIndex={0}
                onClick={() => onSelectAnnotation(annotation.id)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault()
                    onSelectAnnotation(annotation.id)
                  }
                }}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className="size-3 rounded-sm"
                      style={{ backgroundColor: annotation.label.color }}
                    />
                    <span className="truncate">
                      {isTrack ? '轨迹' : '形状'} {displayIndex}
                    </span>
                  </div>
                  <Badge variant={isTrack ? 'default' : 'secondary'}>
                    {annotation.label.name}
                  </Badge>
                </div>
                <div className="flex w-full items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span>{getShapeName(annotation.shapeType)}</span>
                  {isTrack ? (
                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        variant={isOutside ? 'default' : 'outline'}
                        size="icon"
                        className="size-7"
                        title={
                          isOutside
                            ? '取消当前帧不可见'
                            : '将轨迹当前帧设为不可见'
                        }
                        onClick={(event) => {
                          event.stopPropagation()
                          onToggleTrackOutside(annotation, !isOutside)
                        }}
                      >
                        {isOutside ? (
                          <EyeOff className="size-3.5" aria-hidden="true" />
                        ) : (
                          <Eye className="size-3.5" aria-hidden="true" />
                        )}
                      </Button>
                      <Button
                        type="button"
                        variant={isKeyframe ? 'default' : 'outline'}
                        size="sm"
                        className="h-7 gap-1.5 px-2"
                        disabled={keyframeDisabled}
                        title={
                          keyframeDisabled
                            ? '首个或唯一关键帧不能取消'
                            : isKeyframe
                              ? '取消关键帧'
                              : '设为关键帧'
                        }
                        onClick={(event) => {
                          event.stopPropagation()
                          onToggleTrackKeyframe(annotation, !isKeyframe)
                        }}
                      >
                        {isKeyframe ? (
                          <Star className="size-3.5" aria-hidden="true" />
                        ) : (
                          <StarOff className="size-3.5" aria-hidden="true" />
                        )}
                        关键帧
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-7"
                        title="删除轨迹"
                        aria-label="删除轨迹"
                        onClick={(event) => {
                          event.stopPropagation()
                          onDeleteAnnotation(annotation.id)
                        }}
                      >
                        <Trash2 className="size-3.5" aria-hidden="true" />
                      </Button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1">
                      <Badge variant="outline">Frame {annotation.frame}</Badge>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-7"
                        title="删除形状"
                        aria-label="删除形状"
                        onClick={(event) => {
                          event.stopPropagation()
                          onDeleteAnnotation(annotation.id)
                        }}
                      >
                        <Trash2 className="size-3.5" aria-hidden="true" />
                      </Button>
                    </div>
                  )}
                </div>
              </div>
            )
          })
        ) : (
          <div className="rounded-md border border-dashed bg-background p-4 text-sm text-muted-foreground">
            暂无标注对象
          </div>
        )}
      </div>

      <Dialog open={clearDialogOpen} onOpenChange={setClearDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>清空整个任务的标注？</DialogTitle>
            <DialogDescription>
              将删除全部 {totalAnnotationCount}{' '}
              个标注对象，包括其他帧的形状和轨迹关键帧。清空后可通过撤销恢复。
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline">
                取消
              </Button>
            </DialogClose>
            <Button
              type="button"
              variant="destructive"
              onClick={() => {
                onClearAll()
                setClearDialogOpen(false)
              }}
            >
              清空全部
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </aside>
  )
}
