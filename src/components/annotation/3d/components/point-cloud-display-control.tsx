import type { PointCloudDisplayMode } from '../utils/point-cloud-display'
import { cn } from '@/lib/utils'

type PointCloudDisplayControlProps = {
  message: string
  mode: PointCloudDisplayMode
  onModeChange: (mode: PointCloudDisplayMode) => void
  textureAvailable: boolean
}

const options: Array<{ label: string; value: PointCloudDisplayMode }> = [
  { label: '纯色', value: 'solid' },
  { label: '高度', value: 'height' },
  { label: '纹理叠加', value: 'texture' },
  { label: '自动聚类', value: 'cluster' },
]

/** 透视图显示模式使用紧凑单选组，避免遮挡点云操作区域。 */
export function PointCloudDisplayControl({
  message,
  mode,
  onModeChange,
  textureAvailable,
}: PointCloudDisplayControlProps) {
  return (
    <div className="pointer-events-auto absolute left-3 right-3 top-3 z-20 flex min-w-0 items-center justify-end gap-2">
      {message && (
        <span className="hidden max-w-44 truncate text-[0.6875rem] text-slate-300 xl:block">
          {message}
        </span>
      )}
      <div
        className="flex max-w-full overflow-x-auto rounded-md border border-white/15 bg-black/55 p-1 shadow-sm backdrop-blur-sm [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        role="radiogroup"
        aria-label="点云显示模式"
      >
        {options.map((option) => {
          const disabled = option.value === 'texture' && !textureAvailable
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={mode === option.value}
              disabled={disabled}
              className={cn(
                'h-7 rounded-sm px-2 text-xs text-slate-300 transition hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-35',
                mode === option.value && 'bg-white/15 text-white',
              )}
              onClick={() => onModeChange(option.value)}
            >
              {option.label}
            </button>
          )
        })}
      </div>
    </div>
  )
}
