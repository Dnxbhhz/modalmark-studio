import { Check, ChevronLeft, ChevronRight, Download, Save } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  deleteAnnotationDocument,
  readAnnotationDocument,
  storeAnnotationDocument,
} from '@/components/annotation/utils/annotation-db'
import type { DemoTask } from '@/data/tasks'
import { TimeseriesChartStep } from './components/timeseries-chart-step'
import { TimeseriesRulesStep } from './components/timeseries-rules-step'
import { useTimeseriesSource } from './hooks/use-timeseries-source'
import type {
  TimeseriesAnnotation,
  TimeseriesFieldMapping,
  TimeseriesLabel,
} from './types'
import {
  getTimeseriesProject,
  inferFieldMapping,
} from './utils/timeseries-data'
import {
  buildTimeseriesCsv,
  buildTimeseriesProject,
  downloadTextFile,
} from './utils/timeseries-export'

type TimeseriesWorkspaceProps = {
  task: DemoTask
}

const steps = [
  { description: '解析规则与标签配置', title: '配置规则' },
  { description: '生成图表并完成标注', title: '图表标注' },
]

function getDefaultLabels(task: DemoTask): TimeseriesLabel[] {
  if (task.labels?.length) {
    return task.labels.map((label) => ({ ...label }))
  }
  return [{ color: '#ff4d4f', id: 'label-abnormal', name: '异常' }]
}

function getExportBaseName(filename: string) {
  return filename.replace(/\.[^.]+$/, '') || 'timeseries-annotation'
}

function getStoredDraft(taskId: string) {
  const savedDraft = localStorage.getItem(`timeseries-draft:${taskId}`)
  if (!savedDraft) return null
  try {
    return getTimeseriesProject(JSON.parse(savedDraft) as unknown)
  } catch {
    localStorage.removeItem(`timeseries-draft:${taskId}`)
    return null
  }
}

function mergeLabels(
  primaryLabels: TimeseriesLabel[],
  appendedLabels: TimeseriesLabel[],
) {
  const merged = primaryLabels.map((label) => ({ ...label }))
  appendedLabels.forEach((label) => {
    const normalizedName = label.name.trim().toLowerCase()
    const duplicated = merged.some(
      (item) =>
        item.id === label.id ||
        (normalizedName && item.name.trim().toLowerCase() === normalizedName),
    )
    if (!duplicated) merged.push({ ...label })
  })
  return merged
}

function getInitialLabels(
  task: DemoTask,
  sourceProject: ReturnType<typeof getTimeseriesProject>,
  draftProject: ReturnType<typeof getTimeseriesProject> = null,
) {
  if (draftProject) {
    return draftProject.labels.map((label) => ({ ...label }))
  }
  // 自建任务先使用弹窗标签，再追加 JSON 工程内携带的标签。
  if (task.source === 'upload') {
    return mergeLabels(getDefaultLabels(task), sourceProject?.labels ?? [])
  }
  return (
    sourceProject?.labels.map((label) => ({ ...label })) ??
    getDefaultLabels(task)
  )
}

function alignProjectAnnotations(
  project: ReturnType<typeof getTimeseriesProject>,
  labels: TimeseriesLabel[],
) {
  if (!project) return []
  return project.annotations.map((annotation) => {
    if (labels.some((label) => label.id === annotation.labelId)) {
      return { ...annotation }
    }
    const sourceLabel = project.labels.find(
      (label) => label.id === annotation.labelId,
    )
    const matchedLabel = sourceLabel
      ? labels.find(
          (label) =>
            label.name.trim().toLowerCase() ===
            sourceLabel.name.trim().toLowerCase(),
        )
      : undefined
    return matchedLabel
      ? {
          ...annotation,
          labelId: matchedLabel.id,
          labelName: matchedLabel.name,
        }
      : { ...annotation }
  })
}

export function TimeseriesWorkspace({ task }: TimeseriesWorkspaceProps) {
  const source = useTimeseriesSource(task)
  const initializedRef = useRef(false)
  const [currentStep, setCurrentStep] = useState(0)
  const [labels, setLabels] = useState<TimeseriesLabel[]>(() =>
    getDefaultLabels(task),
  )
  const [mapping, setMapping] = useState<TimeseriesFieldMapping>({
    valueFields: [],
  })
  const [annotations, setAnnotations] = useState<TimeseriesAnnotation[]>([])
  const [notice, setNotice] = useState('')

  useEffect(() => {
    if (source.loading || source.error || initializedRef.current) return
    let cancelled = false

    async function initializeWorkspace() {
      let indexedDbDraft: ReturnType<typeof getTimeseriesProject> = null
      try {
        const storedDocument = await readAnnotationDocument<
          ReturnType<typeof buildTimeseriesProject>
        >(task.id)
        if (cancelled) return
        indexedDbDraft =
          storedDocument?.kind === 'series'
            ? getTimeseriesProject(storedDocument.data)
            : null
      } catch (restoreError) {
        if (cancelled) return
        setNotice(
          restoreError instanceof Error
            ? restoreError.message
            : '读取本地草稿失败',
        )
      }

      if (cancelled) return
      // 异步读取完成后再标记，兼容 React StrictMode 的首次 effect 重放。
      initializedRef.current = true
      // 兼容旧版本 localStorage 草稿；下一次保存会迁移到 IndexedDB。
      const draftProject = indexedDbDraft ?? getStoredDraft(task.id)
      const initialProject = draftProject ?? source.project
      const initialLabels = getInitialLabels(task, source.project, draftProject)
      setLabels(initialLabels)
      setMapping(
        initialProject
          ? {
              ...initialProject.mapping,
              valueFields: [...initialProject.mapping.valueFields],
            }
          : inferFieldMapping(source.data),
      )
      setAnnotations(alignProjectAnnotations(initialProject, initialLabels))
    }

    void initializeWorkspace()
    return () => {
      cancelled = true
    }
  }, [source, task])

  useEffect(() => {
    if (!notice) return
    const timeoutId = window.setTimeout(() => setNotice(''), 2400)
    return () => window.clearTimeout(timeoutId)
  }, [notice])

  const canAnnotate = Boolean(
    mapping.timeField &&
    mapping.valueFields.length > 0 &&
    labels.some((label) => label.name.trim()),
  )
  const exportOptions = {
    annotations,
    data: source.data,
    filename: source.filename,
    labels,
    mapping,
  }

  async function saveDraft() {
    const project = buildTimeseriesProject(exportOptions)
    try {
      await storeAnnotationDocument({
        data: project,
        kind: task.kind,
        savedAt: new Date().toISOString(),
        taskId: task.id,
        version: 1,
      })
      localStorage.removeItem(`timeseries-draft:${task.id}`)
      setNotice('草稿已保存到 IndexedDB')
    } catch (saveError) {
      setNotice(
        saveError instanceof Error ? saveError.message : '保存本地草稿失败',
      )
    }
  }

  function exportJson() {
    const project = buildTimeseriesProject(exportOptions)
    downloadTextFile(
      JSON.stringify(project, null, 2),
      `${getExportBaseName(source.filename)}-labeled.json`,
      'application/json;charset=utf-8',
    )
    setNotice('JSON 导出成功')
  }

  function exportCsv() {
    downloadTextFile(
      `\uFEFF${buildTimeseriesCsv(exportOptions)}`,
      `${getExportBaseName(source.filename)}-labeled.csv`,
      'text/csv;charset=utf-8',
    )
    setNotice('CSV 导出成功')
  }

  function resetWorkflow() {
    if (!window.confirm('确认放弃当前修改并恢复初始时序数据吗？')) return
    localStorage.removeItem(`timeseries-draft:${task.id}`)
    void deleteAnnotationDocument(task.id).catch((deleteError: unknown) => {
      setNotice(
        deleteError instanceof Error ? deleteError.message : '删除本地草稿失败',
      )
    })
    setCurrentStep(0)
    const initialLabels = getInitialLabels(task, source.project)
    setLabels(initialLabels)
    setMapping(
      source.project
        ? {
            ...source.project.mapping,
            valueFields: [...source.project.mapping.valueFields],
          }
        : inferFieldMapping(source.data),
    )
    setAnnotations(alignProjectAnnotations(source.project, initialLabels))
  }

  if (source.loading) {
    return (
      <div className="grid min-h-0 flex-1 place-items-center rounded-md border text-sm text-muted-foreground">
        正在解析时序数据…
      </div>
    )
  }

  if (source.error) {
    return (
      <div className="grid min-h-0 flex-1 place-items-center rounded-md border border-destructive/40 px-6 text-center text-sm text-destructive">
        {source.error}
      </div>
    )
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-md border bg-card">
      <header className="flex min-h-14 shrink-0 flex-col items-stretch justify-between gap-2 border-b bg-muted/20 px-3 py-2 lg:flex-row lg:items-center lg:px-4">
        <div className="flex min-w-0 flex-nowrap items-center gap-3 overflow-x-auto [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <p className="max-w-40 shrink-0 truncate text-xs text-muted-foreground xl:max-w-48">
            {source.filename}
          </p>
          <nav
            className="flex shrink-0 items-center gap-1 sm:gap-2"
            aria-label="时序标注步骤"
          >
            {steps.map((step, index) => {
              const active = currentStep === index
              const complete = currentStep > index
              return (
                <button
                  key={step.title}
                  type="button"
                  className="flex h-9 items-center gap-2 rounded-md px-2 text-left transition hover:bg-accent"
                  onClick={() => {
                    if (index === 0 || canAnnotate) setCurrentStep(index)
                  }}
                >
                  <span
                    className={[
                      'grid size-6 shrink-0 place-items-center rounded-full border text-xs',
                      active || complete
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'text-muted-foreground',
                    ].join(' ')}
                  >
                    {complete ? (
                      <Check className="size-3.5" aria-hidden="true" />
                    ) : (
                      index + 1
                    )}
                  </span>
                  <span className="min-w-0">
                    <span className="block whitespace-nowrap text-sm font-medium">
                      {step.title}
                    </span>
                    <span className="hidden whitespace-nowrap text-[0.6875rem] text-muted-foreground 2xl:block">
                      {step.description}
                    </span>
                  </span>
                </button>
              )
            })}
          </nav>
          {notice && (
            <span className="text-xs text-muted-foreground">{notice}</span>
          )}
        </div>
        <div className="flex max-w-full flex-nowrap items-center gap-2 overflow-x-auto [-ms-overflow-style:none] [scrollbar-width:none] lg:justify-end [&::-webkit-scrollbar]:hidden">
          <Button type="button" variant="outline" onClick={resetWorkflow}>
            取消
          </Button>
          {currentStep > 0 && (
            <Button
              type="button"
              variant="outline"
              onClick={() => setCurrentStep(0)}
            >
              <ChevronLeft className="size-4" aria-hidden="true" />
              上一步
            </Button>
          )}
          {currentStep === 0 ? (
            <Button
              type="button"
              disabled={!canAnnotate}
              onClick={() => setCurrentStep(1)}
            >
              下一步
              <ChevronRight className="size-4" aria-hidden="true" />
            </Button>
          ) : (
            <>
              <Button type="button" variant="secondary" onClick={saveDraft}>
                <Save className="size-4" aria-hidden="true" />
                保存草稿
              </Button>
              <Button type="button" variant="outline" onClick={exportCsv}>
                <Download className="size-4" aria-hidden="true" />
                CSV
              </Button>
              <Button type="button" onClick={exportJson}>
                <Download className="size-4" aria-hidden="true" />
                JSON
              </Button>
            </>
          )}
        </div>
      </header>

      <main className="min-h-0 flex-1 overflow-hidden p-2 sm:p-3 lg:p-4">
        {currentStep === 0 ? (
          <TimeseriesRulesStep
            data={source.data}
            labels={labels}
            mapping={mapping}
            onLabelsChange={setLabels}
            onMappingChange={setMapping}
          />
        ) : (
          <TimeseriesChartStep
            annotations={annotations}
            data={source.data}
            labels={labels}
            mapping={mapping}
            onAnnotationsChange={setAnnotations}
          />
        )}
      </main>
    </div>
  )
}
