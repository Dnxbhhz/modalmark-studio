import type { CircleConfig } from 'konva/lib/shapes/Circle'
import type { LineConfig } from 'konva/lib/shapes/Line'
import { Circle, Line, Text } from 'react-konva'

type PathDrawingPreviewProps = {
  canFinish: boolean
  finishDrawing: () => void
  lineConfig?: LineConfig
  vertexConfigs: CircleConfig[]
  vertexKeyPrefix: string
}

/** 多边形、线和点绘制中的临时预览；点击最后一个高亮顶点完成绘制。 */
export function PathDrawingPreview({
  canFinish,
  finishDrawing,
  lineConfig,
  vertexConfigs,
  vertexKeyPrefix,
}: PathDrawingPreviewProps) {
  const finishPoint = vertexConfigs.at(-1)

  return (
    <>
      {lineConfig && <Line {...lineConfig} />}
      {vertexConfigs.map((config, index) => (
        <Circle
          key={`${vertexKeyPrefix}-${config.x}-${config.y}-${index}`}
          {...config}
          name="polygon-vertex"
          onMouseDown={(event) => {
            if (canFinish && index === vertexConfigs.length - 1) {
              event.cancelBubble = true
              finishDrawing()
            }
          }}
        />
      ))}
      {canFinish && finishPoint && (
        <Text
          align="center"
          fill="#fff"
          fontStyle="bold"
          height={16}
          listening={false}
          text="✓"
          verticalAlign="middle"
          width={16}
          x={(finishPoint.x ?? 0) - 8}
          y={(finishPoint.y ?? 0) - 8}
        />
      )}
    </>
  )
}
