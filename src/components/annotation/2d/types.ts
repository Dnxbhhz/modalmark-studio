export type CanvasTool =
  | 'cuboid'
  | 'cursor'
  | 'ellipse'
  | 'mask'
  | 'points'
  | 'polygon'
  | 'polyline'
  | 'rectangle'

export type CanvasPoint = {
  x: number
  y: number
}

export type CanvasSize = {
  height: number
  width: number
}

export type ViewportTransform = CanvasPoint & {
  scale: number
}

export type CanvasLabel = {
  color: string
  id: number | string
  name: string
  type?:
    | 'any'
    | 'cuboid'
    | 'ellipse'
    | 'mask'
    | 'points'
    | 'polygon'
    | 'polyline'
    | 'rectangle'
}

export type AnnotationObjectType = 'shape' | 'track'

export type DrawingObjectType = AnnotationObjectType

export type AnnotationShapeType =
  | 'cuboid'
  | 'ellipse'
  | 'mask'
  | 'points'
  | 'polygon'
  | 'polyline'
  | 'rectangle'

export type AnnotationShape = {
  displayIndex?: number
  firstKeyframeFrame?: number
  frame: number
  id: string
  keyframe?: boolean
  keyframeCount?: number
  label: CanvasLabel
  labelId: number | string
  lock?: boolean
  objectType: AnnotationObjectType
  outside?: boolean
  points: number[]
  rotation: number
  shapeType: AnnotationShapeType
}

export type RectangleAnnotation = AnnotationShape
