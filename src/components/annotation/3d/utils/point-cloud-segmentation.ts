import {
  Color,
  DynamicDrawUsage,
  Float32BufferAttribute,
  Points,
  PointsMaterial,
  Vector3,
  type Camera,
  type WebGLRenderer,
} from 'three'
import type { OrthoViewType } from './orthographic-views'
import type { PointCloudSegmentationAnnotation } from '../types'

export type PointCloudViewType = 'perspective' | OrthoViewType
export type SegmentationMode = 'erase' | 'paint'
export type LassoPoint = { x: number; y: number }
export type SegmentationView = {
  camera: Camera
  renderer: WebGLRenderer
  type: PointCloudViewType
}
export type LassoState = {
  cursor: LassoPoint | null
  mode: SegmentationMode
  points: LassoPoint[]
  viewType: PointCloudViewType | null
}

export const EMPTY_LASSO_STATE: LassoState = {
  cursor: null,
  mode: 'paint',
  points: [],
  viewType: null,
}

const CLOSE_THRESHOLD_PX = 12
const projectedPoint = new Vector3()

function createSolidColors(count: number, color: Color) {
  const colors = new Float32Array(count * 3)
  for (let index = 0; index < count; index += 1) {
    colors.set([color.r, color.g, color.b], index * 3)
  }
  return colors
}

/** 保存 PCD 原始颜色，后续每次渲染分割前都从该快照恢复。 */
export function capturePointCloudBaseColors(points: Points) {
  const position = points.geometry.getAttribute('position')
  const color = points.geometry.getAttribute('color')
  if (!color || color.itemSize !== 3) {
    const materialColor =
      points.material instanceof PointsMaterial
        ? points.material.color
        : new Color('#7dd3fc')
    return createSolidColors(position.count, materialColor)
  }

  const colors = new Float32Array(position.count * 3)
  for (let index = 0; index < position.count; index += 1) {
    const offset = index * 3
    colors[offset] = color.getX(index)
    colors[offset + 1] = color.getY(index)
    colors[offset + 2] = color.getZ(index)
  }
  return colors
}

/** 将分割标签色写入点云 vertex color，不复制点几何。 */
export function applyPointCloudSegmentations(
  points: Points,
  baseColors: Float32Array,
  segmentations: PointCloudSegmentationAnnotation[],
  focusedId = '',
) {
  const color = new Float32BufferAttribute(new Float32Array(baseColors), 3)
  color.setUsage(DynamicDrawUsage)
  const visibleStates = focusedId
    ? segmentations.filter((state) => state.id === focusedId)
    : segmentations

  visibleStates.forEach((state) => {
    const labelColor = new Color(state.label.color)
    state.pointIndices.forEach((pointIndex) => {
      if (pointIndex < 0 || pointIndex >= color.count) return
      color.setXYZ(pointIndex, labelColor.r, labelColor.g, labelColor.b)
    })
  })
  points.geometry.setAttribute('color', color)
  if (points.material instanceof PointsMaterial) {
    points.material.color.set('#ffffff')
    points.material.vertexColors = true
    points.material.needsUpdate = true
  }
  color.needsUpdate = true
}

export function getPointerPoint(view: SegmentationView, event: PointerEvent) {
  const rect = view.renderer.domElement.getBoundingClientRect()
  return { x: event.clientX - rect.left, y: event.clientY - rect.top }
}

function projectPointToView(
  points: Points,
  view: SegmentationView,
  pointIndex: number,
): LassoPoint | null {
  const position = points.geometry.getAttribute('position')
  const rect = view.renderer.domElement.getBoundingClientRect()
  projectedPoint
    .set(
      position.getX(pointIndex),
      position.getY(pointIndex),
      position.getZ(pointIndex),
    )
    .applyMatrix4(points.matrixWorld)
    .project(view.camera)
  if (projectedPoint.z < -1 || projectedPoint.z > 1) return null

  return {
    x: (projectedPoint.x * 0.5 + 0.5) * rect.width,
    y: (-projectedPoint.y * 0.5 + 0.5) * rect.height,
  }
}

function isInsidePolygon(point: LassoPoint, polygon: LassoPoint[]) {
  let inside = false
  for (
    let index = 0, previous = polygon.length - 1;
    index < polygon.length;
    previous = index++
  ) {
    const currentPoint = polygon[index]
    const previousPoint = polygon[previous]
    if (!currentPoint || !previousPoint) continue
    const intersects =
      currentPoint.y > point.y !== previousPoint.y > point.y &&
      point.x <
        ((previousPoint.x - currentPoint.x) *
          (point.y - currentPoint.y)) /
          (previousPoint.y - currentPoint.y) +
          currentPoint.x
    if (intersects) inside = !inside
  }
  return inside
}

export function isNearLassoFinishPoint(
  point: LassoPoint,
  finishPoint: LassoPoint,
) {
  return (
    Math.hypot(point.x - finishPoint.x, point.y - finishPoint.y) <=
    CLOSE_THRESHOLD_PX
  )
}

/** 将全部点投影到当前视图，并返回套索多边形内部的点索引。 */
export function getPointIndicesInPolygon(
  points: Points,
  view: SegmentationView,
  polygon: LassoPoint[],
) {
  if (polygon.length < 3) return []
  points.updateMatrixWorld(true)
  const position = points.geometry.getAttribute('position')
  const indices: number[] = []
  for (let index = 0; index < position.count; index += 1) {
    const screenPoint = projectPointToView(points, view, index)
    if (screenPoint && isInsidePolygon(screenPoint, polygon)) {
      indices.push(index)
    }
  }
  return indices
}

/** 在已着色点附近拾取分割对象，命中半径与参照项目一致为 6px。 */
export function getSegmentationIdAtPointer(
  points: Points,
  view: SegmentationView,
  segmentations: PointCloudSegmentationAnnotation[],
  event: PointerEvent,
) {
  const pointer = getPointerPoint(view, event)
  let nearestDistance = Number.POSITIVE_INFINITY
  let nearestId = ''
  segmentations.forEach((state) => {
    state.pointIndices.forEach((pointIndex) => {
      const screenPoint = projectPointToView(points, view, pointIndex)
      if (!screenPoint) return
      const distance = Math.hypot(
        screenPoint.x - pointer.x,
        screenPoint.y - pointer.y,
      )
      if (distance <= 6 && distance < nearestDistance) {
        nearestDistance = distance
        nearestId = state.id
      }
    })
  })
  return nearestId
}
