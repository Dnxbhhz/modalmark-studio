import { ArrowRight, Trash2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import type { DemoTask } from '@/data/tasks'
import { taskWorkspacePath } from '@/lib/router'

type TaskCardProps = {
  onDelete?: (task: DemoTask) => Promise<void> | void
  task: DemoTask
}

export function TaskCard({ onDelete, task }: TaskCardProps) {
  const Icon = task.icon

  return (
    <Card className="group flex min-h-80 flex-col p-5 transition hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md">
      <CardHeader className="p-0">
        <div className="flex items-start justify-between gap-4">
          <div
            className={`flex size-11 items-center justify-center rounded-md ${task.bg} ${task.accent}`}
          >
            <Icon className="size-5" aria-hidden="true" />
          </div>
          <div className="flex items-center gap-1">
            <Badge
              variant="outline"
              className="bg-background font-medium text-muted-foreground"
            >
              {task.type}
            </Badge>
            {onDelete && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-8 text-muted-foreground hover:text-destructive"
                aria-label={`删除任务 ${task.title}`}
                title="删除本地任务"
                onClick={() => void onDelete(task)}
              >
                <Trash2 className="size-4" aria-hidden="true" />
              </Button>
            )}
          </div>
        </div>

        <div className="mt-5">
          <CardTitle
            className="line-clamp-2 min-h-11 break-all text-lg leading-snug"
            title={task.title}
          >
            {task.title}
          </CardTitle>
          <CardDescription className="mt-3 leading-6">
            {task.description}
          </CardDescription>
        </div>
      </CardHeader>

      <CardContent className="mt-5 flex flex-1 flex-col p-0">
        <div className="flex flex-wrap gap-2">
          {task.tools.map((tool) => (
            <Badge key={tool} variant="secondary">
              {tool}
            </Badge>
          ))}
        </div>

        <div className="mt-auto pt-6">
          <div className="mb-4 grid grid-cols-2 gap-3 text-sm">
            <div className="rounded-md border bg-background p-3">
              <p className="text-xs text-muted-foreground">数据量</p>
              <p className="mt-1 font-medium">{task.stats}</p>
            </div>
            <div className="rounded-md border bg-background p-3">
              <p className="text-xs text-muted-foreground">概况</p>
              <p className="mt-1 font-medium">{task.meta}</p>
            </div>
          </div>
        </div>
      </CardContent>

      <CardFooter className="p-0">
        <Button variant="outline" className="w-full" asChild>
          <Link to={taskWorkspacePath(task.id)}>
            进入标注
            <ArrowRight
              className="size-4 transition group-hover:translate-x-0.5"
              aria-hidden="true"
            />
          </Link>
        </Button>
      </CardFooter>
    </Card>
  )
}
