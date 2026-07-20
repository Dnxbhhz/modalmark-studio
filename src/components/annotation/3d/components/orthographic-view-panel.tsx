import { Camera } from 'lucide-react'
import type { ReactNode, RefObject } from 'react'
import { Button } from '@/components/ui/button'

type OrthographicViewPanelProps = {
  containerRef: RefObject<HTMLDivElement | null>
  label: string
  onApplyView: () => void
  overlay?: ReactNode
}

export function OrthographicViewPanel({
  containerRef,
  label,
  onApplyView,
  overlay,
}: OrthographicViewPanelProps) {
  return (
    <div className="flex min-w-0 flex-col border-r border-primary/30 last:border-r-0">
      <div className="flex h-7 shrink-0 items-center border-b border-primary/20 px-2 text-[0.6875rem] text-slate-300">
        <span className="truncate">{label}</span>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="ml-1 size-5 shrink-0 text-slate-400 hover:bg-white/10 hover:text-white"
          title={`将透视图切换为${label}视角`}
          aria-label={`将透视图切换为${label}视角`}
          onClick={onApplyView}
        >
          <Camera className="size-3" aria-hidden="true" />
        </Button>
      </div>
      <div className="relative min-h-0 flex-1">
        <div ref={containerRef} className="absolute inset-0" />
        {overlay}
      </div>
    </div>
  )
}
