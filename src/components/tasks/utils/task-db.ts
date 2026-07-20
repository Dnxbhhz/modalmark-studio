import { Activity, Box, Image, Video } from 'lucide-react'
import type { DemoTask, TaskKind } from '@/data/tasks'

type PersistedTask = Omit<DemoTask, 'icon'>

const DATABASE_NAME = 'annotator-workbench'
const DATABASE_VERSION = 2
const TASK_STORE_NAME = 'tasks'
export const ANNOTATION_STORE_NAME = 'annotations'

let databasePromise: Promise<IDBDatabase> | null = null

function getTaskIcon(kind: TaskKind) {
  if (kind === 'video') return Video
  if (kind === 'series') return Activity
  if (kind === 'pointcloud') return Box
  return Image
}

export function openAppDatabase() {
  if (databasePromise) return databasePromise
  databasePromise = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('当前浏览器不支持 IndexedDB'))
      return
    }
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION)
    request.addEventListener('upgradeneeded', () => {
      const database = request.result
      if (!database.objectStoreNames.contains(TASK_STORE_NAME)) {
        database.createObjectStore(TASK_STORE_NAME, { keyPath: 'id' })
      }
      if (!database.objectStoreNames.contains(ANNOTATION_STORE_NAME)) {
        database.createObjectStore(ANNOTATION_STORE_NAME, {
          keyPath: 'taskId',
        })
      }
    })
    request.addEventListener('success', () => resolve(request.result))
    request.addEventListener('error', () =>
      reject(request.error ?? new Error('IndexedDB 打开失败')),
    )
    request.addEventListener('blocked', () =>
      reject(new Error('IndexedDB 升级被其他页面阻塞')),
    )
  })
  return databasePromise
}

function toPersistedTask(task: DemoTask): PersistedTask {
  // Lucide 图标是函数，不能写入 IndexedDB；读取时按 kind 重新映射。
  return Object.fromEntries(
    Object.entries(task).filter(([key]) => key !== 'icon'),
  ) as PersistedTask
}

function fromPersistedTask(task: PersistedTask): DemoTask {
  return { ...task, icon: getTaskIcon(task.kind) }
}

export async function readStoredTasks() {
  const database = await openAppDatabase()
  return new Promise<DemoTask[]>((resolve, reject) => {
    const transaction = database.transaction(TASK_STORE_NAME, 'readonly')
    const request = transaction.objectStore(TASK_STORE_NAME).getAll()
    request.addEventListener('success', () => {
      resolve((request.result as PersistedTask[]).map(fromPersistedTask))
    })
    request.addEventListener('error', () =>
      reject(request.error ?? new Error('读取本地任务失败')),
    )
  })
}

export async function storeTask(task: DemoTask) {
  const database = await openAppDatabase()
  return new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(TASK_STORE_NAME, 'readwrite')
    transaction.objectStore(TASK_STORE_NAME).put(toPersistedTask(task))
    transaction.addEventListener('complete', () => resolve())
    transaction.addEventListener('abort', () =>
      reject(transaction.error ?? new Error('保存本地任务失败')),
    )
    transaction.addEventListener('error', () =>
      reject(transaction.error ?? new Error('保存本地任务失败')),
    )
  })
}

export async function deleteStoredTask(taskId: string) {
  const database = await openAppDatabase()
  return new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(
      [TASK_STORE_NAME, ANNOTATION_STORE_NAME],
      'readwrite',
    )
    transaction.objectStore(TASK_STORE_NAME).delete(taskId)
    transaction.objectStore(ANNOTATION_STORE_NAME).delete(taskId)
    transaction.addEventListener('complete', () => resolve())
    transaction.addEventListener('abort', () =>
      reject(transaction.error ?? new Error('删除本地任务失败')),
    )
    transaction.addEventListener('error', () =>
      reject(transaction.error ?? new Error('删除本地任务失败')),
    )
  })
}
