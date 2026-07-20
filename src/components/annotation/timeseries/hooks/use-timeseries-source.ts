import { useEffect, useState } from 'react'
import sampleProjectText from '@/assets/json-timeseries-labeled.json?raw'
import type { DemoTask } from '@/data/tasks'
import {
  extractTimeseriesRows,
  getTimeseriesProject,
  parseJsonLikeDataset,
} from '../utils/timeseries-data'

type TimeseriesSource = {
  data: unknown[]
  error: string
  filename: string
  loading: boolean
  project: ReturnType<typeof getTimeseriesProject>
}

const initialSource: TimeseriesSource = {
  data: [],
  error: '',
  filename: '',
  loading: true,
  project: null,
}

/** 示例任务和上传任务共用同一 JSON/JSONL 解析入口。 */
export function useTimeseriesSource(task: DemoTask) {
  const [source, setSource] = useState<TimeseriesSource>(initialSource)

  useEffect(() => {
    let cancelled = false

    async function load() {
      setSource(initialSource)
      try {
        const file = task.files?.find((item) =>
          item.name.toLowerCase().endsWith('.json'),
        )
        const filename =
          task.source === 'demo'
            ? 'json-timeseries-labeled.json'
            : file?.name ?? ''
        if (task.source === 'upload' && !file) {
          throw new Error('当前任务没有可读取的 JSON 时序文件')
        }
        const parsed = parseJsonLikeDataset(
          task.source === 'demo' ? sampleProjectText : await file!.text(),
        )
        const project = getTimeseriesProject(parsed)
        const data = extractTimeseriesRows(project?.data ?? parsed)
        if (data.length === 0) throw new Error('JSON 中未识别到时序记录')
        if (!cancelled) {
          setSource({ data, error: '', filename, loading: false, project })
        }
      } catch (error) {
        if (!cancelled) {
          setSource({
            data: [],
            error: error instanceof Error ? error.message : '时序数据解析失败',
            filename: '',
            loading: false,
            project: null,
          })
        }
      }
    }

    void load()
    return () => {
      cancelled = true
    }
  }, [task])

  return source
}

