import { Activity, Box, Image, Video } from 'lucide-react'
import { useSyncExternalStore } from 'react'
import type { DemoTask, TaskLabel } from '@/data/tasks'
import { demoTasks } from '@/data/tasks'
import { createId } from '@/lib/id'
import { deleteStoredTask, readStoredTasks, storeTask } from '../utils/task-db'
import {
  analyzeTaskFiles,
  getVideoFrameCount,
} from '../utils/task-file-analysis'

export type NewUserTaskInput = {
  files: File[]
  labels: TaskLabel[]
}

let userTasks: DemoTask[] = []
let storeError = ''
let storeReady = false
const listeners = new Set<() => void>()

function emitChange() {
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function getSnapshot() {
  return userTasks
}

function getReadySnapshot() {
  return storeReady
}

function getErrorSnapshot() {
  return storeError
}

/** 首次加载时恢复任务；与恢复并发创建的任务按 id 合并，避免覆盖新数据。 */
async function hydrateTaskStore() {
  try {
    const storedTasks = await readStoredTasks()
    // 旧版本把本地视频文件名写进 stats；恢复时原地迁移为统一的帧数信息。
    const migratedTasks = await Promise.all(
      storedTasks.map(async (task) => {
        if (
          task.source !== 'upload' ||
          task.kind !== 'video' ||
          /^\d+ frames$/.test(task.stats)
        ) {
          return task
        }

        const frameCount = await getVideoFrameCount(task.files ?? [])
        if (frameCount === 0) return task
        const migratedTask = { ...task, stats: `${frameCount} frames` }
        await storeTask(migratedTask)
        return migratedTask
      }),
    )
    const storedIds = new Set(migratedTasks.map((task) => task.id))
    userTasks = [
      ...migratedTasks,
      ...userTasks.filter((task) => !storedIds.has(task.id)),
    ]
  } catch (error) {
    storeError =
      error instanceof Error ? error.message : 'IndexedDB 任务恢复失败'
  } finally {
    storeReady = true
    emitChange()
  }
}

void hydrateTaskStore()

function removeExtension(filename: string) {
  return filename.replace(/\.[^.]+$/, '')
}

/** 任务和 File 保存在 IndexedDB，不会发送到任何服务端。 */
async function createUserTask(input: NewUserTaskInput) {
  const analysis = await analyzeTaskFiles(input.files)
  const kind = analysis.kind
  const videoFrameCount =
    kind === 'video' ? await getVideoFrameCount(input.files) : 0
  const firstFile = input.files[0]
  const title = firstFile
    ? `${removeExtension(firstFile.name)} 标注`
    : '本地标注任务'
  const task: DemoTask = {
    accent:
      kind === 'series'
        ? 'text-emerald-500'
        : kind === 'pointcloud'
          ? 'text-amber-500'
          : kind === 'video'
            ? 'text-rose-500'
            : 'text-sky-500',
    bg:
      kind === 'series'
        ? 'bg-emerald-500/10'
        : kind === 'pointcloud'
          ? 'bg-amber-500/10'
          : kind === 'video'
            ? 'bg-rose-500/10'
            : 'bg-sky-500/10',
    description: '使用浏览器本地上传资源创建的纯前端标注任务。',
    files: [...input.files],
    icon:
      kind === 'series'
        ? Activity
        : kind === 'pointcloud'
          ? Box
          : kind === 'video'
            ? Video
            : Image,
    id: `local-${createId()}`,
    kind,
    labels: input.labels.map((label) => ({ ...label })),
    meta: `${input.labels.length} ${kind === 'series' ? 'labels' : 'classes'}`,
    source: 'upload',
    stats:
      kind === 'series'
        ? `${analysis.timeseriesCount} JSON ${analysis.timeseriesCount === 1 ? 'file' : 'files'}`
        : kind === 'pointcloud'
          ? `${analysis.pointCloudCount} PCD · ${analysis.imageCount} images · ${analysis.configCount} config`
          : kind === 'video'
            ? `${videoFrameCount || 1} frames`
            : `${input.files.length} source files`,
    title,
    tools:
      kind === 'series'
        ? ['Range', 'Event', 'Cursor']
        : kind === 'pointcloud'
          ? ['Cuboid', 'Track', 'Segmentation']
          : kind === 'video'
            ? ['Keyframe', 'Track', 'Timeline']
            : ['BBox', 'Polygon', 'Class Tags'],
    type:
      kind === 'series'
        ? '时序数据'
        : kind === 'pointcloud'
          ? '3D 点云'
          : kind === 'video'
            ? '2D 视频'
            : '2D 图片',
  }

  userTasks = [...userTasks, task]
  emitChange()
  try {
    await storeTask(task)
    return task
  } catch (error) {
    userTasks = userTasks.filter((item) => item.id !== task.id)
    storeError = error instanceof Error ? error.message : '本地任务保存失败'
    emitChange()
    throw error
  }
}

async function deleteUserTask(taskId: string) {
  const task = userTasks.find((item) => item.id === taskId)
  if (!task) return
  try {
    await deleteStoredTask(taskId)
    userTasks = userTasks.filter((item) => item.id !== taskId)
    localStorage.removeItem(`timeseries-draft:${taskId}`)
    storeError = ''
    emitChange()
  } catch (error) {
    storeError = error instanceof Error ? error.message : '本地任务删除失败'
    emitChange()
    throw error
  }
}

export function getTask(taskId: string) {
  return (
    demoTasks.find((task) => task.id === taskId) ??
    userTasks.find((task) => task.id === taskId)
  )
}

export function useTaskStore() {
  const tasks = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
  const isReady = useSyncExternalStore(
    subscribe,
    getReadySnapshot,
    getReadySnapshot,
  )
  const error = useSyncExternalStore(
    subscribe,
    getErrorSnapshot,
    getErrorSnapshot,
  )

  return {
    createTask: createUserTask,
    deleteTask: deleteUserTask,
    error,
    isReady,
    tasks,
  }
}

export function useTask(taskId: string) {
  useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
  return getTask(taskId)
}

export function useTaskStoreStatus() {
  const isReady = useSyncExternalStore(
    subscribe,
    getReadySnapshot,
    getReadySnapshot,
  )
  const error = useSyncExternalStore(
    subscribe,
    getErrorSnapshot,
    getErrorSnapshot,
  )
  return { error, isReady }
}
