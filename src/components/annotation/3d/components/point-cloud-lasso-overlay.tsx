import type {
  LassoState,
  PointCloudViewType,
} from '../utils/point-cloud-segmentation'

type PointCloudLassoOverlayProps = {
  color: string
  lasso: LassoState
  viewType: PointCloudViewType
}

/** SVG 仅展示套索反馈，所有指针事件继续由下层 WebGL canvas 接收。 */
export function PointCloudLassoOverlay({
  color: labelColor,
  lasso,
  viewType,
}: PointCloudLassoOverlayProps) {
  if (lasso.viewType !== viewType || lasso.points.length === 0) return null
  const points = [
    ...lasso.points,
    ...(lasso.cursor ? [lasso.cursor] : []),
  ]
    .map((point) => `${point.x},${point.y}`)
    .join(' ')
  const finishPoint = lasso.points.at(-1)
  const color = lasso.mode === 'erase' ? '#ef4444' : labelColor
  const canClose = lasso.points.length >= 3

  return (
    <svg className="pointer-events-none absolute inset-0 z-10 size-full">
      {canClose ? (
        <polygon
          fill={color}
          fillOpacity="0.14"
          points={points}
          stroke={color}
          strokeDasharray="6 4"
          strokeLinejoin="round"
          strokeWidth="4"
        />
      ) : (
        <polyline
          fill="none"
          points={points}
          stroke={color}
          strokeDasharray="6 4"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="4"
        />
      )}
      {lasso.points.map((point, index) => (
        <circle
          key={`${point.x}-${point.y}-${index}`}
          cx={point.x}
          cy={point.y}
          fill={canClose && index === lasso.points.length - 1 ? '#00c97d' : '#ffffff'}
          r={canClose && index === lasso.points.length - 1 ? 8 : 5}
          stroke={canClose && index === lasso.points.length - 1 ? '#ffffff' : color}
          strokeWidth={canClose && index === lasso.points.length - 1 ? 3 : 2}
        />
      ))}
      {canClose && finishPoint && (
        <text
          x={finishPoint.x}
          y={finishPoint.y + 4}
          fill="#ffffff"
          fontSize="11"
          fontWeight="700"
          textAnchor="middle"
        >
          ✓
        </text>
      )}
    </svg>
  )
}
