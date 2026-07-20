import {
  Color,
  Float32BufferAttribute,
  Points,
  PointsMaterial,
  SRGBColorSpace,
} from 'three'
import type { PointCloudTextureCalibration } from '../data/point-cloud-frames'

export type PointCloudDisplayMode =
  | 'cluster'
  | 'height'
  | 'solid'
  | 'texture'

export type TextureMappingResult = {
  coloredPoints: number
  colors: Float32Array
  totalPoints: number
}

export type PointCloudImageCameraView = {
  fov?: number
  position: [number, number, number]
  target: [number, number, number]
  up: [number, number, number]
}

const CLUSTER_BASE_COLOR = '#5f6b7a'
const CLUSTER_COLORS = [
  '#00e5ff',
  '#ffcc00',
  '#ff6b6b',
  '#73d13d',
  '#b37feb',
  '#ff85c0',
  '#40a9ff',
  '#ffa940',
]

const EPSILON = 1e-6

function enableVertexColors(points: Points) {
  if (!(points.material instanceof PointsMaterial)) return
  points.material.color.set('#ffffff')
  points.material.vertexColors = true
  points.material.needsUpdate = true
}

function setColorAttribute(points: Points, colors: Float32Array) {
  const attribute = new Float32BufferAttribute(colors, 3)
  points.geometry.setAttribute('color', attribute)
  attribute.needsUpdate = true
  enableVertexColors(points)
}

export function applyPointCloudColorArray(
  points: Points,
  colors: Float32Array,
) {
  setColorAttribute(points, colors)
}

/** 当前纯色模式：保持工作台原有的浅蓝色点云外观。 */
export function applySolidPointCloudColor(
  points: Points,
  colorValue = '#7dd3fc',
) {
  const count = points.geometry.getAttribute('position').count
  const color = new Color(colorValue)
  const colors = new Float32Array(count * 3)
  for (let index = 0; index < count; index += 1) {
    colors.set([color.r, color.g, color.b], index * 3)
  }
  setColorAttribute(points, colors)
}

/** 地面与噪声使用中性灰，每个有效聚类循环使用参照项目的高对比色板。 */
export function applyClusterPointCloudColor(
  points: Points,
  labels: Int32Array,
) {
  const count = points.geometry.getAttribute('position').count
  if (labels.length !== count) throw new Error('聚类结果与当前点云不匹配')
  const colors = new Float32Array(count * 3)
  const baseColor = new Color(CLUSTER_BASE_COLOR)
  const palette = CLUSTER_COLORS.map((value) => new Color(value))
  for (let index = 0; index < count; index += 1) {
    const label = labels[index]!
    const color =
      label >= 0 ? palette[label % palette.length]! : baseColor
    colors.set([color.r, color.g, color.b], index * 3)
  }
  setColorAttribute(points, colors)
}

/** Jet 色带与参照项目一致：点云从低到高依次显示蓝、青、绿、黄、红。 */
function jetColorMap(value: number): [number, number, number] {
  const normalized = Math.min(Math.max(value, 0), 1)
  return [
    Math.min(Math.max(1.5 - Math.abs(4 * normalized - 3), 0), 1),
    Math.min(Math.max(1.5 - Math.abs(4 * normalized - 2), 0), 1),
    Math.min(Math.max(1.5 - Math.abs(4 * normalized - 1), 0), 1),
  ]
}

export function applyHeightPointCloudColor(points: Points) {
  const position = points.geometry.getAttribute('position')
  const heights = new Float32Array(position.count)
  let min = Number.POSITIVE_INFINITY
  let max = Number.NEGATIVE_INFINITY
  for (let index = 0; index < position.count; index += 1) {
    const height = position.getZ(index)
    heights[index] = height
    min = Math.min(min, height)
    max = Math.max(max, height)
  }

  const range = max - min > EPSILON ? max - min : 1
  const colors = new Float32Array(position.count * 3)
  const color = new Color()
  for (let index = 0; index < position.count; index += 1) {
    const [red, green, blue] = jetColorMap(
      ((heights[index] ?? min) - min) / range,
    )
    color.setRGB(red, green, blue, SRGBColorSpace)
    colors.set([color.r, color.g, color.b], index * 3)
  }
  setColorAttribute(points, colors)
}

function flattenMatrix(
  matrix: number[] | number[][] | undefined,
  expectedLength: number,
) {
  const values = matrix?.flat() ?? []
  return values.length >= expectedLength && values.every(Number.isFinite)
    ? values
    : undefined
}

function getCalibrationMatrices(calibration: PointCloudTextureCalibration) {
  const projection = flattenMatrix(calibration.camera.projectionMatrix, 12)
  const rectification = flattenMatrix(
    calibration.camera.rectificationMatrix,
    9,
  )
  const rotation = flattenMatrix(calibration.lidarToCamera.rotation, 9)
  const translation = calibration.lidarToCamera.translation
  if (!projection) throw new Error('缺少相机投影矩阵')
  if (!rectification) throw new Error('缺少相机矫正矩阵')
  if (!rotation || translation.length < 3) {
    throw new Error('缺少 LiDAR 到相机的外参')
  }
  return {
    projection,
    rectification,
    veloToCam: [
      rotation[0]!,
      rotation[1]!,
      rotation[2]!,
      translation[0]!,
      rotation[3]!,
      rotation[4]!,
      rotation[5]!,
      translation[1]!,
      rotation[6]!,
      rotation[7]!,
      rotation[8]!,
      translation[2]!,
    ],
  }
}

function multiply3x4(matrix: number[], x: number, y: number, z: number) {
  return [
    matrix[0]! * x + matrix[1]! * y + matrix[2]! * z + matrix[3]!,
    matrix[4]! * x + matrix[5]! * y + matrix[6]! * z + matrix[7]!,
    matrix[8]! * x + matrix[9]! * y + matrix[10]! * z + matrix[11]!,
  ] as const
}

function multiply3x3(matrix: number[], x: number, y: number, z: number) {
  return [
    matrix[0]! * x + matrix[1]! * y + matrix[2]! * z,
    matrix[3]! * x + matrix[4]! * y + matrix[5]! * z,
    matrix[6]! * x + matrix[7]! * y + matrix[8]! * z,
  ] as const
}

function normalizeVector(
  vector: [number, number, number],
): [number, number, number] {
  const length = Math.hypot(...vector)
  return length === 0
    ? [0, 0, 1]
    : [vector[0] / length, vector[1] / length, vector[2] / length]
}

/** 从 LiDAR 到相机的外参反推出相机在点云坐标系中的观察位置。 */
export function getPointCloudImageCameraView(
  calibration: PointCloudTextureCalibration,
  distance = 55,
): PointCloudImageCameraView {
  const matrices = getCalibrationMatrices(calibration)
  const transform = matrices.veloToCam
  const [r00, r01, r02, tx, r10, r11, r12, ty, r20, r21, r22, tz] =
    transform as [
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
    ]
  const position: [number, number, number] = [
    -(r00 * tx + r10 * ty + r20 * tz),
    -(r01 * tx + r11 * ty + r21 * tz),
    -(r02 * tx + r12 * ty + r22 * tz),
  ]
  const forward = normalizeVector([r20, r21, r22])
  const up = normalizeVector([-r10, -r11, -r12])
  const target: [number, number, number] = [
    position[0] + forward[0] * distance,
    position[1] + forward[1] * distance,
    position[2] + forward[2] * distance,
  ]
  const projection = matrices.projection
  const fy = projection[5]
  const imageHeight = calibration.camera.imageSize.height
  const fov =
    fy && imageHeight
      ? (2 * Math.atan(imageHeight / (2 * fy)) * 180) / Math.PI
      : undefined

  return { fov, position, target, up }
}

function projectPoint(
  matrices: ReturnType<typeof getCalibrationMatrices>,
  x: number,
  y: number,
  z: number,
) {
  const [cameraX, cameraY, cameraZ] = multiply3x4(
    matrices.veloToCam,
    x,
    y,
    z,
  )
  if (cameraZ <= 0) return null
  const [rectX, rectY, rectZ] = multiply3x3(
    matrices.rectification,
    cameraX,
    cameraY,
    cameraZ,
  )
  if (rectZ <= 0) return null
  const [projectedX, projectedY, projectedZ] = multiply3x4(
    matrices.projection,
    rectX,
    rectY,
    rectZ,
  )
  if (projectedZ <= 0) return null
  return { u: projectedX / projectedZ, v: projectedY / projectedZ }
}

async function readImagePixels(imageUrl: string) {
  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const target = new Image()
    target.addEventListener('load', () => resolve(target), { once: true })
    target.addEventListener(
      'error',
      () => reject(new Error('参考图片加载失败')),
      { once: true },
    )
    target.src = imageUrl
  })
  const canvas = document.createElement('canvas')
  canvas.width = image.naturalWidth || image.width
  canvas.height = image.naturalHeight || image.height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('无法读取参考图片像素')
  context.drawImage(image, 0, 0, canvas.width, canvas.height)
  return {
    data: context.getImageData(0, 0, canvas.width, canvas.height).data,
    height: canvas.height,
    width: canvas.width,
  }
}

/** 按标定矩阵将 LiDAR 点投影到照片，并采样对应像素颜色。 */
export async function applyPointCloudImageTexture(
  points: Points,
  imageUrl: string,
  calibration: PointCloudTextureCalibration,
): Promise<TextureMappingResult> {
  const position = points.geometry.getAttribute('position')
  const matrices = getCalibrationMatrices(calibration)
  const image = await readImagePixels(imageUrl)
  const colors = new Float32Array(position.count * 3)
  colors.fill(0.35)
  const color = new Color()
  let coloredPoints = 0

  for (let index = 0; index < position.count; index += 1) {
    const projected = projectPoint(
      matrices,
      position.getX(index),
      position.getY(index),
      position.getZ(index),
    )
    if (!projected) continue
    const u = Math.round(projected.u)
    const v = Math.round(projected.v)
    if (u < 0 || v < 0 || u >= image.width || v >= image.height) continue
    const offset = (v * image.width + u) * 4
    color.setRGB(
      (image.data[offset] ?? 0) / 255,
      (image.data[offset + 1] ?? 0) / 255,
      (image.data[offset + 2] ?? 0) / 255,
      SRGBColorSpace,
    )
    colors.set([color.r, color.g, color.b], index * 3)
    coloredPoints += 1
  }
  return { coloredPoints, colors, totalPoints: position.count }
}
