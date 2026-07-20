import { ChevronLeft } from 'lucide-react'
import { useNavigate, useParams } from 'react-router-dom'
import { TwoDWorkspace } from '@/components/annotation/2d'
import { ThreeDWorkspace } from '@/components/annotation/3d'
import { TimeseriesWorkspace } from '@/components/annotation/timeseries'
import {
  useTask,
  useTaskStoreStatus,
} from '@/components/tasks/hooks/use-task-store'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'

export function WorkspacePage() {
  const navigate = useNavigate()
  const { taskId = '' } = useParams()
  const task = useTask(taskId)
  const { isReady } = useTaskStoreStatus()

  if (!isReady && !task) {
    return (
      <section className="grid flex-1 place-items-center py-16 text-sm text-muted-foreground">
        正在恢复本地任务…
      </section>
    )
  }

  if (!task) {
    return (
      <section className="grid flex-1 place-items-center py-16">
        <Card className="max-w-md p-6 text-center">
          <CardHeader className="p-0">
            <CardTitle>任务不存在</CardTitle>
            <CardDescription className="mt-3">
              当前路由没有匹配到任务，请返回任务列表重新选择。
            </CardDescription>
          </CardHeader>
          <CardContent className="mt-6 p-0">
            <Button type="button" onClick={() => navigate('/')}>
              返回首页
            </Button>
          </CardContent>
        </Card>
      </section>
    )
  }

  const Icon = task.icon

  return (
    <section className="flex min-h-0 flex-1 flex-col overflow-hidden py-2 sm:py-3 lg:py-4">
      <div className="mb-3 flex shrink-0 items-center justify-between gap-3 lg:mb-4">
        <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-4">
          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={() => navigate('/')}
          >
            <ChevronLeft className="size-4" aria-hidden="true" />
          </Button>
          <div
            className={`hidden size-10 shrink-0 items-center justify-center rounded-md sm:flex lg:size-11 ${task.bg} ${task.accent}`}
          >
            <Icon className="size-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="mb-1 flex min-w-0 items-center gap-2">
              <h2
                className="truncate text-lg font-semibold tracking-tight sm:text-2xl"
                title={task.title}
              >
                {task.title}
              </h2>
              <Badge variant="outline" className="shrink-0">
                {task.type}
              </Badge>
            </div>
            <p className="hidden truncate text-sm text-muted-foreground sm:block">
              {task.description}
            </p>
          </div>
        </div>
      </div>

      {(task.kind === 'image' || task.kind === 'video') && (
        <TwoDWorkspace key={task.id} task={task} />
      )}

      {task.kind === 'pointcloud' && (
        <ThreeDWorkspace key={task.id} task={task} />
      )}

      {task.kind === 'series' && (
        <TimeseriesWorkspace key={task.id} task={task} />
      )}
    </section>
  )
}
