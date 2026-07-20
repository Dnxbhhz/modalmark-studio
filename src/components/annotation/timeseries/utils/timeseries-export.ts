import type {
  TimeseriesAnnotation,
  TimeseriesFieldMapping,
  TimeseriesLabel,
  TimeseriesProject,
} from '../types'
import {
  extractTimeseriesRows,
  getValueByPath,
  isRecord,
  toComparableTime,
} from './timeseries-data'

const ANNOTATION_LABEL_FIELD = '__annotationLabels'
const ANNOTATION_LABEL_ID_FIELD = '__annotationLabelIds'
const ANNOTATION_ID_FIELD = '__annotationIds'

type ExportOptions = {
  annotations: TimeseriesAnnotation[]
  data: unknown
  filename: string
  labels: TimeseriesLabel[]
  mapping: TimeseriesFieldMapping
}

function getRowAnnotationPayload(
  row: unknown,
  options: ExportOptions,
) {
  const rowTime = toComparableTime(
    String(getValueByPath(row, options.mapping.timeField ?? '')),
  )
  const matchedAnnotations = options.annotations.filter((annotation) => {
    const start = toComparableTime(annotation.startTime)
    const end = toComparableTime(annotation.endTime)
    return (
      Number.isFinite(rowTime) &&
      Number.isFinite(start) &&
      Number.isFinite(end) &&
      rowTime >= Math.min(start, end) &&
      rowTime <= Math.max(start, end)
    )
  })
  const matchedLabels = matchedAnnotations
    .map((annotation) =>
      options.labels.find((label) => label.id === annotation.labelId),
    )
    .filter((label): label is TimeseriesLabel => label !== undefined)
  return {
    [ANNOTATION_ID_FIELD]: matchedAnnotations.map((item) => item.id),
    [ANNOTATION_LABEL_FIELD]: matchedLabels.map((label) => label.name),
    [ANNOTATION_LABEL_ID_FIELD]: matchedLabels.map((label) => label.id),
  }
}

export function buildAnnotatedRows(options: ExportOptions) {
  return extractTimeseriesRows(options.data).map((row) => ({
    ...(isRecord(row) ? row : { value: row }),
    ...getRowAnnotationPayload(row, options),
  }))
}

export function buildTimeseriesProject(
  options: ExportOptions,
): TimeseriesProject {
  return {
    annotations: options.annotations.map((annotation) => ({
      ...annotation,
      labelName: options.labels.find(
        (label) => label.id === annotation.labelId,
      )?.name,
    })),
    data: buildAnnotatedRows(options),
    exportedAt: new Date().toISOString(),
    labels: options.labels.map((label) => ({ ...label })),
    mapping: {
      ...options.mapping,
      labelField: options.mapping.labelField || ANNOTATION_LABEL_FIELD,
      valueFields: [...options.mapping.valueFields],
    },
    source: { dataType: 'json', fileName: options.filename },
    type: 'timeseries-annotation',
    version: '1.0',
  }
}

function flattenRow(
  value: unknown,
  path = '',
  result: Record<string, unknown> = {},
) {
  if (Array.isArray(value)) {
    result[path] = value.join('|')
  } else if (isRecord(value)) {
    Object.entries(value).forEach(([key, item]) =>
      flattenRow(item, path ? `${path}.${key}` : key, result),
    )
  } else if (path) {
    result[path] = value
  }
  return result
}

function escapeCsvCell(value: unknown) {
  const text = value === null || value === undefined ? '' : String(value)
  return /[",\r\n]/.test(text)
    ? `"${text.replaceAll('"', '""')}"`
    : text
}

export function buildTimeseriesCsv(options: ExportOptions) {
  const rows = buildAnnotatedRows(options).map((row) => flattenRow(row))
  const columns = [...new Set(rows.flatMap((row) => Object.keys(row)))]
  return [
    columns.map(escapeCsvCell).join(','),
    ...rows.map((row) =>
      columns.map((column) => escapeCsvCell(row[column])).join(','),
    ),
  ].join('\n')
}

export function downloadTextFile(
  content: string,
  filename: string,
  mimeType: string,
) {
  const url = URL.createObjectURL(new Blob([content], { type: mimeType }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

