import { Check, ChevronDown, Plus, Search, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { createId } from '@/lib/id'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { TimeseriesDataTreeTable } from './timeseries-data-tree-table'
import type { TimeseriesFieldMapping, TimeseriesLabel } from '../types'
import { buildFieldProfiles } from '../utils/timeseries-data'

type TimeseriesRulesStepProps = {
  data: unknown[]
  labels: TimeseriesLabel[]
  mapping: TimeseriesFieldMapping
  onLabelsChange: (labels: TimeseriesLabel[]) => void
  onMappingChange: (mapping: TimeseriesFieldMapping) => void
}

const inputClassName =
  'h-9 w-full rounded-md border bg-background px-3 text-sm outline-none transition focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50'

function ValueFieldPicker({
  fields,
  onChange,
  value,
}: {
  fields: string[]
  onChange: (value: string[]) => void
  value: string[]
}) {
  const [query, setQuery] = useState('')
  const filteredFields = fields.filter((field) =>
    field.toLowerCase().includes(query.trim().toLowerCase()),
  )

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          className="w-full justify-between font-normal"
        >
          <span className="truncate">
            {value.length > 0
              ? `已选择 ${value.length} 个字段`
              : '选择数值字段'}
          </span>
          <ChevronDown className="size-4 opacity-60" aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 p-2">
        <div className="flex h-9 items-center gap-2 border-b px-2">
          <Search className="size-4 text-muted-foreground" aria-hidden="true" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className="min-w-0 flex-1 bg-transparent text-sm outline-none"
            placeholder="搜索字段"
          />
        </div>
        <div className="scrollbar-thin mt-2 max-h-64 overflow-y-auto">
          {filteredFields.map((field) => {
            const selected = value.includes(field)
            return (
              <button
                key={field}
                type="button"
                className="flex w-full items-center gap-2 rounded-sm px-2 py-2 text-left text-sm hover:bg-accent"
                onClick={() =>
                  onChange(
                    selected
                      ? value.filter((item) => item !== field)
                      : [...value, field],
                  )
                }
              >
                <span className="grid size-4 place-items-center rounded-sm border">
                  {selected && <Check className="size-3" aria-hidden="true" />}
                </span>
                <span className="truncate">{field}</span>
              </button>
            )
          })}
          {filteredFields.length === 0 && (
            <p className="px-2 py-6 text-center text-sm text-muted-foreground">
              没有匹配字段
            </p>
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}

/** 对应参照流程第二步：标签、字段映射、字段识别和数据预览。 */
export function TimeseriesRulesStep({
  data,
  labels,
  mapping,
  onLabelsChange,
  onMappingChange,
}: TimeseriesRulesStepProps) {
  const fieldProfiles = useMemo(() => buildFieldProfiles(data), [data])
  const numericFields = fieldProfiles
    .filter((field) => field.type === 'number')
    .map((field) => field.path)

  function updateLabel(labelId: string, patch: Partial<TimeseriesLabel>) {
    onLabelsChange(
      labels.map((label) =>
        label.id === labelId ? { ...label, ...patch } : label,
      ),
    )
  }

  return (
    <div className="scrollbar-thin grid h-full min-h-0 content-start gap-4 overflow-y-auto pr-2">
      <section className="rounded-md border p-4">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold">标签配置</h3>
            <p className="mt-1 text-xs text-muted-foreground">
              区间标注将使用这里配置的名称和颜色。
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            onClick={() =>
              onLabelsChange([
                ...labels,
                { color: '#1677ff', id: `label-${createId()}`, name: '' },
              ])
            }
          >
            <Plus className="size-4" aria-hidden="true" />
            新增标签
          </Button>
        </div>
        <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
          {labels.map((label) => (
            <div
              key={label.id}
              className="grid grid-cols-[2.25rem_minmax(0,1fr)_2.25rem] items-center gap-2 rounded-md border bg-background p-2"
            >
              <input
                type="color"
                value={label.color}
                className="size-9 cursor-pointer rounded-md border bg-background p-1"
                aria-label={`${label.name || '未命名标签'}颜色`}
                onChange={(event) =>
                  updateLabel(label.id, { color: event.target.value })
                }
              />
              <input
                value={label.name}
                className={inputClassName}
                placeholder="请输入标签名称"
                onChange={(event) =>
                  updateLabel(label.id, { name: event.target.value })
                }
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-9 text-destructive"
                disabled={labels.length === 1}
                onClick={() =>
                  onLabelsChange(labels.filter((item) => item.id !== label.id))
                }
              >
                <Trash2 className="size-4" aria-hidden="true" />
              </Button>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-md border p-4">
        <h3 className="mb-4 text-sm font-semibold">字段映射</h3>
        <div className="grid gap-4 md:grid-cols-2">
          <label className="grid gap-2 text-sm">
            <span className="font-medium">时间字段</span>
            <select
              value={mapping.timeField ?? ''}
              className={inputClassName}
              onChange={(event) =>
                onMappingChange({
                  ...mapping,
                  timeField: event.target.value || undefined,
                })
              }
            >
              <option value="">请选择时间字段</option>
              {fieldProfiles.map((field) => (
                <option key={field.path} value={field.path}>
                  {field.path}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-2 text-sm">
            <span className="font-medium">数值字段</span>
            <ValueFieldPicker
              fields={numericFields}
              value={mapping.valueFields}
              onChange={(valueFields) =>
                onMappingChange({ ...mapping, valueFields })
              }
            />
          </label>
          <label className="grid gap-2 text-sm">
            <span className="font-medium">分组字段</span>
            <select
              value={mapping.groupField ?? ''}
              className={inputClassName}
              onChange={(event) =>
                onMappingChange({
                  ...mapping,
                  groupField: event.target.value || undefined,
                })
              }
            >
              <option value="">可选，例如 deviceId</option>
              {fieldProfiles.map((field) => (
                <option key={field.path} value={field.path}>
                  {field.path}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-2 text-sm">
            <span className="font-medium">原始标签字段</span>
            <select
              value={mapping.labelField ?? ''}
              className={inputClassName}
              onChange={(event) =>
                onMappingChange({
                  ...mapping,
                  labelField: event.target.value || undefined,
                })
              }
            >
              <option value="">可选，例如 label</option>
              {fieldProfiles.map((field) => (
                <option key={field.path} value={field.path}>
                  {field.path}
                </option>
              ))}
            </select>
          </label>
        </div>
      </section>

      <section className="rounded-md border p-4">
        <h3 className="mb-3 text-sm font-semibold">字段识别</h3>
        <div className="grid gap-2 md:grid-cols-2">
          {fieldProfiles.map((field) => (
            <div
              key={field.path}
              className="flex min-w-0 items-center justify-between gap-3 rounded-md bg-muted/40 px-3 py-2"
            >
              <div className="min-w-0">
                <p className="truncate text-sm">{field.path}</p>
                <p className="mt-1 truncate text-xs text-muted-foreground">
                  示例：{field.examples.join('，')}
                </p>
              </div>
              <Badge variant="outline">{field.type}</Badge>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-md border p-4">
        <h3 className="mb-3 text-sm font-semibold">数据预览</h3>
        <TimeseriesDataTreeTable data={data} />
      </section>
    </div>
  )
}
