export type TimeseriesFieldType =
  | 'array'
  | 'boolean'
  | 'empty'
  | 'number'
  | 'object'
  | 'string'

export type TimeseriesFieldProfile = {
  examples: string[]
  path: string
  type: TimeseriesFieldType
}

export type TimeseriesFieldMapping = {
  groupField?: string
  labelField?: string
  timeField?: string
  valueFields: string[]
}

export type TimeseriesLabel = {
  color: string
  id: string
  name: string
}

export type TimeseriesAnnotation = {
  endTime: number | string
  id: string
  labelId: string
  labelName?: string
  startTime: number | string
  type: 'range'
}

export type TimeseriesProject = {
  annotations: TimeseriesAnnotation[]
  data: unknown[]
  exportedAt?: string
  labels: TimeseriesLabel[]
  mapping: TimeseriesFieldMapping
  source?: {
    dataType?: string
    fileName?: string
  }
  type: 'timeseries-annotation'
  version: string
}

export type TimeseriesChartPoint = {
  dateBased: boolean
  group: string
  raw: unknown
  time: number
  values: Record<string, number>
}

