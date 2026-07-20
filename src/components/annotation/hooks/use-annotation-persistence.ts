import { useCallback, useEffect, useState } from 'react'
import {
  readAnnotationDocument,
  storeAnnotationDocument,
} from '../utils/annotation-db'
import type { TaskKind } from '@/data/tasks'

export type AnnotationSaveStatus = 'error' | 'idle' | 'saved' | 'saving'

type UseAnnotationPersistenceOptions<T> = {
  data: T
  kind: TaskKind
  onRestore: (data: T) => void
  taskId: string
}

type SaveState<T> = {
  error: string
  source: 'restore' | 'save'
  snapshot?: T
  status: AnnotationSaveStatus
  taskId: string
}

/**
 * 为工作区提供显式保存和首次恢复。
 * 标注只在用户点击保存时写入，避免大型 Mask/点云分割在每次拖动时频繁克隆。
 */
export function useAnnotationPersistence<T>({
  data,
  kind,
  onRestore,
  taskId,
}: UseAnnotationPersistenceOptions<T>) {
  const [saveState, setSaveState] = useState<SaveState<T>>({
    error: '',
    source: 'restore',
    status: 'idle',
    taskId,
  })
  const stateBelongsToTask = saveState.taskId === taskId
  const stateMatchesData =
    saveState.source === 'restore' || saveState.snapshot === data
  const status =
    stateBelongsToTask && (saveState.status === 'saving' || stateMatchesData)
      ? saveState.status
      : 'idle'
  const error = status === 'error' ? saveState.error : ''

  useEffect(() => {
    let cancelled = false

    void readAnnotationDocument<T>(taskId)
      .then((document) => {
        if (cancelled || !document || document.kind !== kind) return
        onRestore(document.data)
      })
      .catch((restoreError: unknown) => {
        if (cancelled) return
        setSaveState({
          error:
            restoreError instanceof Error
              ? restoreError.message
              : '读取本地标注失败',
          source: 'restore',
          status: 'error',
          taskId,
        })
      })

    return () => {
      cancelled = true
    }
  }, [kind, onRestore, taskId])

  const save = useCallback(async () => {
    const dataToSave = data
    setSaveState({
      error: '',
      source: 'save',
      snapshot: dataToSave,
      status: 'saving',
      taskId,
    })
    try {
      await storeAnnotationDocument({
        data: dataToSave,
        kind,
        savedAt: new Date().toISOString(),
        taskId,
        version: 1,
      })
      setSaveState({
        error: '',
        source: 'save',
        snapshot: dataToSave,
        status: 'saved',
        taskId,
      })
    } catch (saveError) {
      setSaveState({
        error:
          saveError instanceof Error ? saveError.message : '保存本地标注失败',
        source: 'save',
        snapshot: dataToSave,
        status: 'error',
        taskId,
      })
    }
  }, [data, kind, taskId])

  return { error, save, status }
}
