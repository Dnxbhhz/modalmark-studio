import { FileArchive, FileText, Plus, Tag, Trash2, Upload } from 'lucide-react'
import type { ChangeEvent, DragEvent } from 'react'
import { useId, useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import type { NewUserTaskInput } from './hooks/use-task-store'
import type { TaskLabel } from '@/data/tasks'

type NewTaskDialogProps = {
  onCreate: (input: NewUserTaskInput) => Promise<void> | void
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function NewTaskDialog({
  onCreate,
  open,
  onOpenChange,
}: NewTaskDialogProps) {
  const fileInputId = useId()
  const labelInputId = useId()
  const colorInputId = useId()
  const [files, setFiles] = useState<File[]>([])
  const [createError, setCreateError] = useState('')
  const [isCreating, setIsCreating] = useState(false)
  const [isDraggingFiles, setIsDraggingFiles] = useState(false)
  const [labelName, setLabelName] = useState('')
  const [selectedColor, setSelectedColor] = useState('#0ea5e9')
  const [labels, setLabels] = useState<TaskLabel[]>([
    { id: 'vehicle', name: 'Vehicle', color: '#0ea5e9' },
    { id: 'person', name: 'Person', color: '#f43f5e' },
  ])

  function handleFilesChange(event: ChangeEvent<HTMLInputElement>) {
    addFiles(Array.from(event.target.files ?? []))
  }

  function addFiles(nextFiles: File[]) {
    if (nextFiles.length === 0) return

    setFiles((currentFiles) => {
      const existingKeys = new Set(
        currentFiles.map((file) => `${file.name}-${file.size}-${file.type}`),
      )
      const uniqueFiles = nextFiles.filter(
        (file) => !existingKeys.has(`${file.name}-${file.size}-${file.type}`),
      )

      return [...currentFiles, ...uniqueFiles]
    })
  }

  function handleDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault()
    setIsDraggingFiles(false)
    addFiles(Array.from(event.dataTransfer.files))
  }

  function handleAddLabel() {
    const name = labelName.trim()

    if (!name) return

    setLabels((currentLabels) => [
      ...currentLabels,
      {
        id: `${name}-${Date.now()}`,
        name,
        color: selectedColor,
      },
    ])
    setLabelName('')
  }

  function handleRemoveLabel(labelId: string) {
    setLabels((currentLabels) =>
      currentLabels.filter((label) => label.id !== labelId),
    )
  }

  async function handleCreateTask() {
    if (files.length === 0 || labels.length === 0) return
    setCreateError('')
    setIsCreating(true)
    try {
      await onCreate({
        files: [...files],
        labels: labels.map((label) => ({ ...label })),
      })
      setFiles([])
      onOpenChange(false)
    } catch (error) {
      setCreateError(
        error instanceof Error ? error.message : '本地任务保存失败',
      )
    } finally {
      setIsCreating(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col overflow-hidden p-4 sm:max-h-[calc(100dvh-4rem)] sm:max-w-2xl sm:p-6">
        <DialogHeader>
          <DialogTitle>新建标注任务</DialogTitle>
          <DialogDescription>
            上传本地文件或 zip 数据包，并为任务配置可用的标注标签。
          </DialogDescription>
        </DialogHeader>

        <div className="scrollbar-thin -mx-1 grid min-h-0 gap-6 overflow-y-auto px-1 pr-2">
          <section className="space-y-3">
            <div>
              <h3 className="text-sm font-medium">上传数据</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                支持图片、视频、PCD 点云、ZIP 数据包，以及 JSON 时序数据。
              </p>
            </div>

            <label
              htmlFor={fileInputId}
              className={[
                'flex min-h-40 cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed px-4 py-6 text-center transition sm:min-h-48 sm:px-6 sm:py-8',
                isDraggingFiles
                  ? 'border-primary bg-primary/10'
                  : 'bg-muted/30 hover:bg-muted/50',
              ].join(' ')}
              onDragEnter={(event) => {
                event.preventDefault()
                setIsDraggingFiles(true)
              }}
              onDragOver={(event) => {
                event.preventDefault()
                event.dataTransfer.dropEffect = 'copy'
              }}
              onDragLeave={(event) => {
                if (event.currentTarget.contains(event.relatedTarget as Node)) {
                  return
                }

                setIsDraggingFiles(false)
              }}
              onDrop={handleDrop}
            >
              <div className="flex size-12 items-center justify-center rounded-md bg-background text-primary shadow-xs">
                <Upload className="size-5" aria-hidden="true" />
              </div>
              <p className="mt-4 text-sm font-medium">
                点击选择文件，或拖拽文件到这里
              </p>
              <p className="mt-2 max-w-sm text-xs leading-5 text-muted-foreground">
                纯前端会先保留文件对象，后续可以接入 File API、JSZip、IndexedDB
                完成解析和本地缓存。
              </p>
              <input
                id={fileInputId}
                type="file"
                multiple
                className="sr-only"
                accept=".json,.pcd,.zip,application/json,image/*,video/*"
                onChange={handleFilesChange}
              />
            </label>

            <div className="rounded-lg border bg-card p-3">
              <div className="mb-3 flex items-center justify-between">
                <p className="text-sm font-medium">已选择文件</p>
                <Badge variant="outline">{files.length} files</Badge>
              </div>
              {files.length > 0 ? (
                <div className="space-y-2">
                  {files.slice(0, 5).map((file) => {
                    const isZip = file.name.toLowerCase().endsWith('.zip')

                    return (
                      <div
                        key={`${file.name}-${file.size}`}
                        className="flex items-center justify-between gap-3 rounded-md border bg-background px-3 py-2 text-sm"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          {isZip ? (
                            <FileArchive
                              className="size-4 text-primary"
                              aria-hidden="true"
                            />
                          ) : (
                            <FileText
                              className="size-4 text-muted-foreground"
                              aria-hidden="true"
                            />
                          )}
                          <span className="truncate">{file.name}</span>
                        </div>
                        <span className="shrink-0 text-xs text-muted-foreground">
                          {(file.size / 1024 / 1024).toFixed(2)} MB
                        </span>
                      </div>
                    )
                  })}
                </div>
              ) : (
                <p className="rounded-md bg-background px-3 py-6 text-center text-sm text-muted-foreground">
                  还没有选择文件
                </p>
              )}
            </div>
          </section>

          <section className="space-y-4 border-t pt-5">
            <div>
              <h3 className="text-sm font-medium">标签配置</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                为当前任务添加类别标签，并给每个标签指定颜色。
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_14rem]">
              <div className="space-y-2">
                <label
                  htmlFor={labelInputId}
                  className="text-sm font-medium text-foreground"
                >
                  标签名称
                </label>
                <div className="flex gap-2">
                  <input
                    id={labelInputId}
                    value={labelName}
                    onChange={(event) => setLabelName(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault()
                        handleAddLabel()
                      }
                    }}
                    className="h-9 min-w-0 flex-1 rounded-md border bg-background px-3 text-sm outline-none transition placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                    placeholder="例如 Car、Person、Anomaly"
                  />
                  <Button type="button" size="icon" onClick={handleAddLabel}>
                    <Plus className="size-4" aria-hidden="true" />
                  </Button>
                </div>
              </div>

              <div className="space-y-2">
                <label
                  htmlFor={colorInputId}
                  className="text-sm font-medium text-foreground"
                >
                  标签颜色
                </label>
                <div className="flex h-9 items-center gap-2 rounded-md border bg-background px-2">
                  <input
                    id={colorInputId}
                    type="color"
                    value={selectedColor}
                    className="size-6 cursor-pointer rounded-sm border-0 bg-transparent p-0"
                    aria-label="选择标签颜色"
                    onChange={(event) => setSelectedColor(event.target.value)}
                  />
                  <span className="font-mono text-xs text-muted-foreground">
                    {selectedColor.toUpperCase()}
                  </span>
                </div>
              </div>
            </div>

            <div className="rounded-lg border bg-card p-3">
              <div className="mb-3 flex items-center justify-between">
                <p className="text-sm font-medium">任务标签</p>
                <Badge variant="outline">{labels.length} labels</Badge>
              </div>
              <div className="space-y-2">
                {labels.map((label) => (
                  <div
                    key={label.id}
                    className="flex items-center justify-between gap-3 rounded-md border bg-background px-3 py-2"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className="size-3 rounded-sm"
                        style={{ backgroundColor: label.color }}
                      />
                      <Tag
                        className="size-4 text-muted-foreground"
                        aria-hidden="true"
                      />
                      <span className="truncate text-sm font-medium">
                        {label.name}
                      </span>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-8"
                      onClick={() => handleRemoveLabel(label.id)}
                    >
                      <Trash2 className="size-4" aria-hidden="true" />
                    </Button>
                  </div>
                ))}
              </div>
            </div>
          </section>
        </div>

        {createError && (
          <p className="text-sm text-destructive">{createError}</p>
        )}

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            取消
          </Button>
          <Button
            type="button"
            disabled={files.length === 0 || labels.length === 0 || isCreating}
            onClick={() => void handleCreateTask()}
          >
            {isCreating ? '正在保存…' : '创建任务'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
