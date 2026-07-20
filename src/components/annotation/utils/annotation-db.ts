import type { TaskKind } from '@/data/tasks'
import {
  ANNOTATION_STORE_NAME,
  openAppDatabase,
} from '@/components/tasks/utils/task-db'

export type StoredAnnotationDocument<T = unknown> = {
  data: T
  kind: TaskKind
  savedAt: string
  taskId: string
  version: 1
}

/** 按 taskId 读取完整标注文档，供工作区恢复和后续导出复用。 */
export async function readAnnotationDocument<T>(taskId: string) {
  const database = await openAppDatabase()
  return new Promise<StoredAnnotationDocument<T> | null>((resolve, reject) => {
    const transaction = database.transaction(ANNOTATION_STORE_NAME, 'readonly')
    const request = transaction.objectStore(ANNOTATION_STORE_NAME).get(taskId)
    request.addEventListener('success', () => {
      resolve(
        (request.result as StoredAnnotationDocument<T> | undefined) ?? null,
      )
    })
    request.addEventListener('error', () =>
      reject(request.error ?? new Error('读取本地标注失败')),
    )
  })
}

/** 保存完整业务数据，不写入当前帧插值结果或 Three/Konva 渲染对象。 */
export async function storeAnnotationDocument<T>(
  document: StoredAnnotationDocument<T>,
) {
  const database = await openAppDatabase()
  return new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(ANNOTATION_STORE_NAME, 'readwrite')
    transaction.objectStore(ANNOTATION_STORE_NAME).put(document)
    transaction.addEventListener('complete', () => resolve())
    transaction.addEventListener('abort', () =>
      reject(transaction.error ?? new Error('保存本地标注失败')),
    )
    transaction.addEventListener('error', () =>
      reject(transaction.error ?? new Error('保存本地标注失败')),
    )
  })
}

export async function deleteAnnotationDocument(taskId: string) {
  const database = await openAppDatabase()
  return new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(ANNOTATION_STORE_NAME, 'readwrite')
    transaction.objectStore(ANNOTATION_STORE_NAME).delete(taskId)
    transaction.addEventListener('complete', () => resolve())
    transaction.addEventListener('abort', () =>
      reject(transaction.error ?? new Error('删除本地标注失败')),
    )
    transaction.addEventListener('error', () =>
      reject(transaction.error ?? new Error('删除本地标注失败')),
    )
  })
}
