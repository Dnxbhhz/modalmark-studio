import { useCallback, useReducer } from 'react'

type HistoryEntry<T> = {
  frame?: number
  mergeKey?: string
  name: string
  timestamp: number
  value: T
}

type HistoryState<T> = {
  future: HistoryEntry<T>[]
  past: HistoryEntry<T>[]
  present: T
}

type HistoryAction<T> =
  | {
      frame?: number
      mergeKey?: string
      name: string
      timestamp: number
      type: 'commit'
      updater: (current: T) => T
    }
  | { type: 'redo' }
  | { type: 'replace'; value: T }
  | { type: 'undo' }

type CommitOptions = {
  frame?: number
  mergeKey?: string
}

const defaultMaxHistorySize = 100
const mergeWindowMs = 300

function createHistoryReducer<T>(maxSize: number) {
  return function historyReducer(
    state: HistoryState<T>,
    action: HistoryAction<T>,
  ): HistoryState<T> {
    if (action.type === 'replace') {
      return { future: [], past: [], present: action.value }
    }

    if (action.type === 'commit') {
      const nextValue = action.updater(state.present)
      if (Object.is(nextValue, state.present)) return state

      const previousEntry = state.past.at(-1)
      const shouldMerge =
        Boolean(action.mergeKey) &&
        previousEntry?.mergeKey === action.mergeKey &&
        action.timestamp - previousEntry.timestamp <= mergeWindowMs
      const nextEntry: HistoryEntry<T> = {
        frame: action.frame,
        mergeKey: action.mergeKey,
        name: action.name,
        timestamp: action.timestamp,
        value: state.present,
      }
      const past = shouldMerge
        ? [
            ...state.past.slice(0, -1),
            {
              ...previousEntry,
              timestamp: action.timestamp,
            },
          ]
        : [...state.past, nextEntry].slice(-maxSize)

      return {
        future: [],
        past,
        present: nextValue,
      }
    }

    if (action.type === 'undo') {
      const entry = state.past.at(-1)
      if (!entry) return state

      return {
        future: [...state.future, { ...entry, value: state.present }].slice(
          -maxSize,
        ),
        past: state.past.slice(0, -1),
        present: entry.value,
      }
    }

    const entry = state.future.at(-1)
    if (!entry) return state

    return {
      future: state.future.slice(0, -1),
      past: [...state.past, { ...entry, value: state.present }].slice(-maxSize),
      present: entry.value,
    }
  }
}

/**
 * 参考 CVAT action history：每次语义变更有名称，可撤销、重做并限制栈长度。
 * 状态采用不可变引用保存，因此历史记录可以复用未变化的标注数据。
 */
export function useAnnotationHistory<T>(
  initialValue: T,
  maxSize = defaultMaxHistorySize,
) {
  const [state, dispatch] = useReducer(createHistoryReducer<T>(maxSize), {
    future: [],
    past: [],
    present: initialValue,
  })

  const commit = useCallback(
    (name: string, updater: (current: T) => T, options: CommitOptions = {}) => {
      dispatch({
        frame: options.frame,
        mergeKey: options.mergeKey,
        name,
        timestamp: Date.now(),
        type: 'commit',
        updater,
      })
    },
    [],
  )

  const undo = useCallback(() => {
    const entry = state.past.at(-1)
    if (!entry) return null

    dispatch({ type: 'undo' })
    return entry
  }, [state.past])

  const redo = useCallback(() => {
    const entry = state.future.at(-1)
    if (!entry) return null

    dispatch({ type: 'redo' })
    return entry
  }, [state.future])

  /** 从 IndexedDB 恢复时替换当前值，并丢弃不再适用的旧撤销栈。 */
  const replace = useCallback((value: T) => {
    dispatch({ type: 'replace', value })
  }, [])

  return {
    canRedo: state.future.length > 0,
    canUndo: state.past.length > 0,
    commit,
    present: state.present,
    redo,
    redoName: state.future.at(-1)?.name,
    replace,
    undo,
    undoName: state.past.at(-1)?.name,
  }
}
