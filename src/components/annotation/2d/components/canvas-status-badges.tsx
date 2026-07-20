import { Badge } from '@/components/ui/badge'
import type { CanvasLabel, CanvasTool } from '../types'

const toolNameMap = {
  cuboid: '立方体',
  cursor: '移动',
  ellipse: '椭圆',
  mask: '笔刷',
  points: '点',
  polygon: '多边形',
  polyline: '线',
  rectangle: '矩形',
} satisfies Record<CanvasTool, string>

type CanvasStatusBadgesProps = {
  activeTool: CanvasTool
  currentFrame: number
  currentLabel: CanvasLabel
}

/** 画布左上角状态栏：集中展示当前帧、工具和标签，避免主画布 JSX 堆业务判断。 */
export function CanvasStatusBadges({
  activeTool,
  currentFrame,
  currentLabel,
}: CanvasStatusBadgesProps) {
  return (
    <div className="pointer-events-none absolute left-3 top-3 flex items-center gap-2">
      <Badge variant="outline">Frame {currentFrame}</Badge>
      <Badge variant="secondary">{toolNameMap[activeTool]}</Badge>
      <Badge variant="outline" className="gap-1.5 bg-background/80">
        <span
          className="size-2.5 rounded-sm"
          style={{ backgroundColor: currentLabel.color }}
        />
        {currentLabel.name}
      </Badge>
    </div>
  )
}
