import { Box, Eye, EyeOff, Star, StarOff, Trash2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { PointCloudReferenceImage } from './point-cloud-reference-image'
import type {
  CuboidAnnotation,
  PointCloudSegmentationAnnotation,
} from '../types'

type ThreeDObjectSidebarProps = {
  annotations: Array<CuboidAnnotation | PointCloudSegmentationAnnotation>
  currentFrame: number
  onDelete: (id: string) => void
  onSelect: (id: string) => void
  onToggleTrackKeyframe: (
    annotation: CuboidAnnotation,
    keyframe: boolean,
  ) => void
  onToggleTrackOutside: (annotation: CuboidAnnotation, outside: boolean) => void
  referenceImageName?: string
  referenceImageSrc?: string
  selectedId: string
}

export function ThreeDObjectSidebar({
  annotations,
  currentFrame,
  onDelete,
  onSelect,
  onToggleTrackKeyframe,
  onToggleTrackOutside,
  referenceImageName,
  referenceImageSrc,
  selectedId,
}: ThreeDObjectSidebarProps) {
  return (
    <aside className="hidden min-h-0 flex-col overflow-hidden rounded-lg border border-primary/40 bg-card lg:flex">
      <div className="shrink-0 border-b p-3 xl:p-4">
        <h3 className="text-sm font-semibold">标注对象</h3>
        <p className="mt-1 text-xs text-muted-foreground">
          轨迹对象可在当前帧设置关键帧
        </p>
      </div>
      <div className="scrollbar-thin min-h-0 flex-1 space-y-2 overflow-y-auto p-3 xl:p-4">
        {annotations.map((annotation) => {
          if ('pointIndices' in annotation) {
            return (
              <div
                key={annotation.id}
                className={cn(
                  'flex w-full flex-col gap-2 rounded-md border bg-background px-3 py-2 text-left text-sm transition hover:bg-accent',
                  selectedId === annotation.id &&
                    'border-primary bg-primary/10',
                )}
                role="button"
                tabIndex={0}
                onClick={() => onSelect(annotation.id)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault()
                    onSelect(annotation.id)
                  }
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-2">
                    <span
                      className="size-3 shrink-0 rounded-sm"
                      style={{ backgroundColor: annotation.label.color }}
                    />
                    <span className="truncate">
                      点云分割 {annotation.displayIndex}
                    </span>
                  </span>
                  <Badge variant="secondary">{annotation.label.name}</Badge>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-muted-foreground">
                    {annotation.pointIndices.length.toLocaleString()} points
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-7"
                    title="删除点云分割"
                    onClick={(event) => {
                      event.stopPropagation()
                      onDelete(annotation.id)
                    }}
                  >
                    <Trash2 className="size-3.5" aria-hidden="true" />
                  </Button>
                </div>
              </div>
            )
          }

          const isTrack = annotation.objectType === 'track'
          const isKeyframe = annotation.keyframe ?? !isTrack
          const isOutside = annotation.outside ?? false
          const keyframeDisabled =
            isTrack &&
            isKeyframe &&
            ((annotation.keyframeCount ?? 0) <= 1 ||
              annotation.firstKeyframeFrame === currentFrame)

          return (
            <div
              key={`${annotation.id}-${annotation.frame}`}
              className={cn(
                'flex w-full flex-col gap-2 rounded-md border bg-background px-3 py-2 text-left text-sm transition hover:bg-accent',
                selectedId === annotation.id && 'border-primary bg-primary/10',
              )}
              role="button"
              tabIndex={0}
              onClick={() => onSelect(annotation.id)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault()
                  onSelect(annotation.id)
                }
              }}
            >
              <div className="flex w-full items-center justify-between gap-2">
                <span className="flex min-w-0 items-center gap-2">
                  <span
                    className="size-3 shrink-0 rounded-sm"
                    style={{ backgroundColor: annotation.label.color }}
                  />
                  <span className="truncate">
                    {isTrack ? '轨迹' : '形状'} {annotation.displayIndex}
                  </span>
                </span>
                <Badge variant={isTrack ? 'default' : 'secondary'}>
                  {annotation.label.name}
                </Badge>
              </div>
              <div className="flex w-full items-center justify-between gap-2">
                <span className="text-xs text-muted-foreground">Cuboid</span>
                <span className="flex shrink-0 items-center gap-1">
                  {isTrack && (
                    <>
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
                    </>
                  )}
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-7"
                    title={isTrack ? '删除轨迹' : '删除立方体'}
                    onClick={(event) => {
                      event.stopPropagation()
                      onDelete(annotation.id)
                    }}
                  >
                    <Trash2 className="size-3.5" aria-hidden="true" />
                  </Button>
                </span>
              </div>
            </div>
          )
        })}
        {annotations.length === 0 && (
          <div className="grid min-h-40 place-items-center text-center text-muted-foreground">
            <div>
              <Box className="mx-auto size-5" aria-hidden="true" />
              <p className="mt-2 text-xs">暂无标注对象</p>
            </div>
          </div>
        )}
      </div>
      {referenceImageSrc && (
        <PointCloudReferenceImage
          imageName={referenceImageName ?? '当前帧参考照片'}
          imageSrc={referenceImageSrc}
        />
      )}
    </aside>
  )
}
