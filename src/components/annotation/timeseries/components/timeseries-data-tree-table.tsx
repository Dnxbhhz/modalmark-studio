import { ChevronDown, ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { Badge } from '@/components/ui/badge'

type TimeseriesDataTreeTableProps = {
  data: unknown[]
}

type TreeNode = {
  key: string
  name: string
  value: unknown
}

function isContainer(value: unknown) {
  return typeof value === 'object' && value !== null
}

function getValueType(value: unknown) {
  if (value === null) return 'null'
  if (Array.isArray(value)) return 'array'
  return typeof value
}

function getChildren(node: TreeNode): TreeNode[] {
  if (Array.isArray(node.value)) {
    return node.value.map((value, index) => ({
      key: `${node.key}[${index}]`,
      name: `[${index}]`,
      value,
    }))
  }
  if (isContainer(node.value)) {
    return Object.entries(node.value as Record<string, unknown>).map(
      ([name, value]) => ({
        key: `${node.key}.${name}`,
        name,
        value,
      }),
    )
  }
  return []
}

function formatTreeValue(value: unknown) {
  if (Array.isArray(value)) return `${value.length} 项`
  if (isContainer(value)) {
    return `${Object.keys(value as Record<string, unknown>).length} 个字段`
  }
  if (value === null) return 'null'
  if (value === undefined) return '-'
  if (typeof value === 'string') return value || '""'
  return String(value)
}

function DataTreeRow({
  defaultExpanded = false,
  depth,
  node,
}: {
  defaultExpanded?: boolean
  depth: number
  node: TreeNode
}) {
  const [expanded, setExpanded] = useState(defaultExpanded)
  const children = isContainer(node.value) ? getChildren(node) : []
  const expandable = children.length > 0

  return (
    <>
      <tr className="border-b last:border-0 hover:bg-muted/30">
        <td className="h-9 min-w-64 py-1 pr-3">
          <div
            className="flex min-w-0 items-center gap-1"
            style={{ paddingLeft: `${0.5 + depth * 1.125}rem` }}
          >
            {expandable ? (
              <button
                type="button"
                className="grid size-6 shrink-0 place-items-center rounded-sm hover:bg-accent"
                aria-label={expanded ? '收起字段' : '展开字段'}
                onClick={() => setExpanded((value) => !value)}
              >
                {expanded ? (
                  <ChevronDown className="size-4" aria-hidden="true" />
                ) : (
                  <ChevronRight className="size-4" aria-hidden="true" />
                )}
              </button>
            ) : (
              <span className="size-6 shrink-0" />
            )}
            <span className="truncate font-mono text-xs">{node.name}</span>
          </div>
        </td>
        <td className="w-28 px-3 py-1">
          <Badge variant="outline" className="font-normal">
            {getValueType(node.value)}
          </Badge>
        </td>
        <td className="max-w-md truncate px-3 py-1 text-xs text-muted-foreground">
          {formatTreeValue(node.value)}
        </td>
      </tr>
      {expanded &&
        children.map((child) => (
          <DataTreeRow key={child.key} node={child} depth={depth + 1} />
        ))}
    </>
  )
}

/** 每条时序记录作为根节点，嵌套对象与数组按需展开，避免一次渲染全部子节点。 */
export function TimeseriesDataTreeTable({
  data,
}: TimeseriesDataTreeTableProps) {
  return (
    <div className="overflow-hidden rounded-md border">
      <div className="flex h-10 items-center justify-between border-b bg-muted/40 px-3">
        <span className="text-xs font-medium">全部时序记录</span>
        <Badge variant="secondary">{data.length} records</Badge>
      </div>
      <div className="scrollbar-thin max-h-96 overflow-auto">
        <table className="w-full min-w-[42rem] border-collapse text-left">
          <thead className="sticky top-0 z-10 bg-muted">
            <tr className="border-b text-xs">
              <th className="px-3 py-2 font-medium">字段</th>
              <th className="px-3 py-2 font-medium">类型</th>
              <th className="px-3 py-2 font-medium">值</th>
            </tr>
          </thead>
          <tbody>
            {data.map((value, index) => (
              <DataTreeRow
                key={`record-${index}`}
                node={{
                  key: `record-${index}`,
                  name: `记录 #${index + 1}`,
                  value,
                }}
                depth={0}
                defaultExpanded={index === 0}
              />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

