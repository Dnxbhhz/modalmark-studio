import { Plus } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { NewTaskDialog } from '@/components/tasks/new-task-dialog'
import {
  type NewUserTaskInput,
  useTaskStore,
} from '@/components/tasks/hooks/use-task-store'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { TaskCard } from '@/components/tasks/task-card'
import { demoTasks } from '@/data/tasks'
import { taskWorkspacePath } from '@/lib/router'

export function HomePage() {
  const navigate = useNavigate()
  const { createTask, deleteTask, tasks: userTasks } = useTaskStore()
  const [isNewTaskDialogOpen, setIsNewTaskDialogOpen] = useState(false)

  async function handleCreateTask(input: NewUserTaskInput) {
    const task = await createTask(input)
    navigate(taskWorkspacePath(task.id))
  }

  async function handleDeleteTask(taskId: string, taskTitle: string) {
    if (!window.confirm(`确认删除本地任务“${taskTitle}”吗？`)) return
    try {
      await deleteTask(taskId)
    } catch (error) {
      window.alert(error instanceof Error ? error.message : '本地任务删除失败')
    }
  }

  return (
    <>
      <section className="py-10">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-4 gap-y-4">
          <h2 className="min-w-0 text-2xl font-semibold tracking-tight sm:text-4xl">
            多模态标注任务列表
          </h2>
          <Button
            type="button"
            className="shrink-0"
            onClick={() => setIsNewTaskDialogOpen(true)}
          >
            <Plus className="size-4" aria-hidden="true" />
            新建任务
          </Button>
          <p className="col-span-2 max-w-2xl text-sm leading-6 text-muted-foreground sm:text-base sm:leading-7">
            一个纯前端标注工作台入口，覆盖图片、视频、时序数据与点云任务。
            你可以从示例任务直接进入对应工作台，也可以创建本地任务并上传数据。
          </p>
        </div>
      </section>

      <section className="pb-10" aria-labelledby="task-list-title">
        <div className="mb-5 flex items-center justify-between gap-4">
          <div>
            <h3 id="task-list-title" className="text-lg font-semibold">
              示例任务
            </h3>
          </div>
          <Badge
            variant="outline"
            className="hidden bg-card px-3 py-2 text-sm font-medium text-muted-foreground shadow-xs sm:inline-flex"
          >
            {demoTasks.length} demos
          </Badge>
        </div>

        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {demoTasks.map((task) => (
            <TaskCard key={task.id} task={task} />
          ))}
        </div>
      </section>

      {userTasks.length > 0 && (
        <section className="pb-10" aria-labelledby="local-task-list-title">
          <div className="mb-5 flex items-center justify-between gap-4">
            <h3 id="local-task-list-title" className="text-lg font-semibold">
              本地任务
            </h3>
            <Badge
              variant="outline"
              className="hidden bg-card px-3 py-2 text-sm font-medium text-muted-foreground shadow-xs sm:inline-flex"
            >
              {userTasks.length} local
            </Badge>
          </div>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {userTasks.map((task) => (
              <TaskCard
                key={task.id}
                task={task}
                onDelete={(target) => handleDeleteTask(target.id, target.title)}
              />
            ))}
          </div>
        </section>
      )}

      <NewTaskDialog
        onCreate={handleCreateTask}
        open={isNewTaskDialogOpen}
        onOpenChange={setIsNewTaskDialogOpen}
      />
    </>
  )
}
