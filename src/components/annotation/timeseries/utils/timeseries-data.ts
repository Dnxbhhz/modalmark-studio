import type {
  TimeseriesChartPoint,
  TimeseriesFieldMapping,
  TimeseriesFieldProfile,
  TimeseriesFieldType,
  TimeseriesProject,
} from '../types'

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function parseJsonLikeDataset(text: string) {
  try {
    return JSON.parse(text) as unknown
  } catch {
    const lines = text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
    if (lines.length === 0) throw new Error('JSON 文件为空')
    return lines.map((line) => JSON.parse(line) as unknown)
  }
}

function findFirstArray(value: unknown): unknown[] | undefined {
  if (Array.isArray(value)) return value
  if (!isRecord(value)) return undefined

  for (const item of Object.values(value)) {
    const nestedArray = findFirstArray(item)
    if (nestedArray) return nestedArray
  }
  return undefined
}

/** 与参照项目一致，优先寻找 JSON 中第一个数组作为时序记录集合。 */
export function extractTimeseriesRows(data: unknown): unknown[] {
  const firstArray = findFirstArray(data)
  if (firstArray) return firstArray
  return isRecord(data) ? [data] : []
}

export function getValueByPath(value: unknown, path: string) {
  const segments = path.match(/[^.[\]]+|\[\d+\]/g) ?? []
  let current = value
  for (const segment of segments) {
    if (segment.startsWith('[')) {
      const index = Number(segment.slice(1, -1))
      current = Array.isArray(current) ? current[index] : undefined
    } else {
      current = isRecord(current) ? current[segment] : undefined
    }
  }
  return current
}

function getFieldType(value: unknown): TimeseriesFieldType {
  if (value === null || value === undefined || value === '') return 'empty'
  if (Array.isArray(value)) return 'array'
  if (typeof value === 'number') return 'number'
  if (typeof value === 'boolean') return 'boolean'
  if (
    typeof value === 'string' &&
    value.trim() !== '' &&
    Number.isFinite(Number(value))
  ) {
    return 'number'
  }
  if (typeof value === 'object') return 'object'
  return 'string'
}

export function stringifyTimeseriesValue(value: unknown) {
  if (value === null || value === undefined || value === '') return '-'
  return typeof value === 'object' ? JSON.stringify(value) : String(value)
}

function flattenValue(
  value: unknown,
  path = '',
  result = new Map<string, unknown[]>(),
) {
  if (Array.isArray(value)) {
    if (path) result.set(path, [...(result.get(path) ?? []), value])
    value.forEach((item, index) =>
      flattenValue(item, `${path}[${index}]`, result),
    )
    return result
  }
  if (isRecord(value)) {
    Object.entries(value).forEach(([key, item]) =>
      flattenValue(item, path ? `${path}.${key}` : key, result),
    )
    return result
  }
  if (path) result.set(path, [...(result.get(path) ?? []), value])
  return result
}

export function buildFieldProfiles(rows: unknown[]) {
  const fieldValues = new Map<string, unknown[]>()
  rows.slice(0, 100).forEach((row) => {
    flattenValue(row).forEach((values, path) => {
      fieldValues.set(path, [...(fieldValues.get(path) ?? []), ...values])
    })
  })

  return [...fieldValues.entries()]
    .map<TimeseriesFieldProfile>(([path, values]) => {
      const nonEmptyValues = values.filter(
        (value) => getFieldType(value) !== 'empty',
      )
      return {
        examples: values.slice(0, 3).map(stringifyTimeseriesValue),
        path,
        type: getFieldType(nonEmptyValues[0] ?? values[0]),
      }
    })
    .sort((left, right) => left.path.localeCompare(right.path))
}

export function getTimeseriesProject(
  value: unknown,
): TimeseriesProject | null {
  if (
    !isRecord(value) ||
    value.type !== 'timeseries-annotation' ||
    !Array.isArray(value.data) ||
    !isRecord(value.mapping) ||
    !Array.isArray(value.mapping.valueFields) ||
    !Array.isArray(value.labels) ||
    !Array.isArray(value.annotations)
  ) {
    return null
  }

  const mapping = value.mapping
  const source = isRecord(value.source)
    ? {
        ...(typeof value.source.dataType === 'string'
          ? { dataType: value.source.dataType }
          : {}),
        ...(typeof value.source.fileName === 'string'
          ? { fileName: value.source.fileName }
          : {}),
      }
    : undefined
  return {
    annotations: value.annotations as TimeseriesProject['annotations'],
    data: value.data,
    exportedAt:
      typeof value.exportedAt === 'string' ? value.exportedAt : undefined,
    labels: value.labels as TimeseriesProject['labels'],
    mapping: {
      groupField:
        typeof mapping.groupField === 'string'
          ? mapping.groupField
          : undefined,
      labelField:
        typeof mapping.labelField === 'string'
          ? mapping.labelField
          : undefined,
      timeField:
        typeof mapping.timeField === 'string' ? mapping.timeField : undefined,
      valueFields: mapping.valueFields.filter(
        (field): field is string => typeof field === 'string',
      ),
    },
    ...(source ? { source } : {}),
    type: 'timeseries-annotation',
    version: typeof value.version === 'string' ? value.version : '1.0',
  }
}

export function inferFieldMapping(rows: unknown[]): TimeseriesFieldMapping {
  const fields = buildFieldProfiles(rows)
  const numericFields = fields.filter((field) => field.type === 'number')
  const timeField =
    fields.find((field) => /(^|\.)(timestamp|time|datetime|date)$/i.test(field.path))
      ?.path ?? numericFields[0]?.path
  return {
    timeField,
    valueFields: numericFields
      .filter((field) => field.path !== timeField)
      .slice(0, 2)
      .map((field) => field.path),
  }
}

export function parseTimeValue(value: unknown) {
  if (value instanceof Date && Number.isFinite(value.getTime())) {
    return { dateBased: true, value: value.getTime() }
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    if (Math.abs(value) >= 1_000_000_000_000) {
      return { dateBased: true, value }
    }
    if (Math.abs(value) >= 1_000_000_000) {
      return { dateBased: true, value: value * 1000 }
    }
    return { dateBased: false, value }
  }
  if (typeof value === 'string' && value.trim()) {
    const numericValue = Number(value)
    if (Number.isFinite(numericValue)) return parseTimeValue(numericValue)
    const timestamp = new Date(value).getTime()
    if (Number.isFinite(timestamp)) return { dateBased: true, value: timestamp }
  }
  return undefined
}

export function toComparableTime(value: number | string) {
  return parseTimeValue(value)?.value ?? Number.NaN
}

export function formatTimeValue(value: number | string) {
  const parsed = parseTimeValue(value)
  if (!parsed) return String(value)
  if (!parsed.dateBased) return String(parsed.value)
  return new Intl.DateTimeFormat('zh-CN', {
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    month: '2-digit',
    second: '2-digit',
    fractionalSecondDigits: 3,
    year: 'numeric',
  }).format(new Date(parsed.value))
}

export function buildChartPoints(
  data: unknown,
  mapping: TimeseriesFieldMapping,
) {
  if (!mapping.timeField || mapping.valueFields.length === 0) return []
  return extractTimeseriesRows(data)
    .map((row): TimeseriesChartPoint | null => {
      const time = parseTimeValue(getValueByPath(row, mapping.timeField!))
      if (!time) return null
      const values = mapping.valueFields.reduce<Record<string, number>>(
        (result, field) => {
          const value = Number(getValueByPath(row, field))
          if (Number.isFinite(value)) result[field] = value
          return result
        },
        {},
      )
      if (Object.keys(values).length === 0) return null
      const groupValue = mapping.groupField
        ? getValueByPath(row, mapping.groupField)
        : 'default'
      return {
        dateBased: time.dateBased,
        group:
          groupValue === null || groupValue === undefined || groupValue === ''
            ? '未分组'
            : stringifyTimeseriesValue(groupValue),
        raw: row,
        time: time.value,
        values,
      }
    })
    .filter((point): point is TimeseriesChartPoint => point !== null)
    .sort((left, right) => left.time - right.time)
}
