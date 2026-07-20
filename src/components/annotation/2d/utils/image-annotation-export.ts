import JSZip from 'jszip'
import { maskPointsToFullAlpha } from '../hooks/use-mask-tool'
import {
  downloadAnnotationBlob,
  getAnnotationExportBaseName,
  sanitizeAnnotationArchivePath,
} from '@/components/annotation/utils/annotation-export-file'
import type {
  CanvasLabel,
  RectangleAnnotation,
} from '@/components/annotation/2d/types'
import type { TaskImageFrame } from '@/components/annotation/2d/hooks/use-task-media-source'
import type { DemoTask } from '@/data/tasks'

export type ImageAnnotationExportFormat = 'coco' | 'modalmark'

type ExportImageAnnotationOptions = {
  annotations: RectangleAnnotation[]
  format: ImageAnnotationExportFormat
  frames: TaskImageFrame[]
  includeImages: boolean
  labels: CanvasLabel[]
  task: DemoTask
}

type PreparedImage = {
  blob: Blob
  exportName: string
  filename: string
  frame: number
  height: number
  id: number
  width: number
}

type CocoAnnotation = {
  area: number
  attributes?: {
    keyframe?: boolean
    object_type: RectangleAnnotation['objectType']
    rotation: number
    source_id: string
    track_id?: string
  }
  bbox: number[]
  category_id: number
  id: number
  image_id: number
  iscrowd: number
  segmentation: number[][] | { counts: number[]; size: number[] }
}

const unsupportedCocoShapes = new Set<RectangleAnnotation['shapeType']>([
  'cuboid',
  'points',
  'polyline',
])

function getUniqueImageNames(frames: TaskImageFrame[]) {
  const names = new Set<string>()

  return frames.map((frame, index) => {
    const fallback = `image-${String(index + 1).padStart(4, '0')}.jpg`
    const sanitized = sanitizeAnnotationArchivePath(frame.filename, fallback)
    let candidate = sanitized
    let suffix = 2

    while (names.has(candidate.toLowerCase())) {
      const dotIndex = sanitized.lastIndexOf('.')
      const stem = dotIndex > 0 ? sanitized.slice(0, dotIndex) : sanitized
      const extension = dotIndex > 0 ? sanitized.slice(dotIndex) : ''
      candidate = `${stem}-${suffix}${extension}`
      suffix += 1
    }

    names.add(candidate.toLowerCase())
    return candidate
  })
}

async function getBlobDimensions(blob: Blob, src: string) {
  if ('createImageBitmap' in window) {
    try {
      const bitmap = await createImageBitmap(blob)
      const dimensions = { height: bitmap.height, width: bitmap.width }
      bitmap.close()
      return dimensions
    } catch {
      // 部分浏览器无法通过 createImageBitmap 解码 GIF/SVG，继续使用 Image。
    }
  }

  return new Promise<{ height: number; width: number }>((resolve, reject) => {
    const image = new Image()
    image.onload = () =>
      resolve({
        height: image.naturalHeight,
        width: image.naturalWidth,
      })
    image.onerror = () => reject(new Error('无法读取图片尺寸'))
    image.src = src
  })
}

async function prepareImages(frames: TaskImageFrame[]) {
  const exportNames = getUniqueImageNames(frames)

  return Promise.all(
    frames.map(async (frame, index): Promise<PreparedImage> => {
      const response = await fetch(frame.src)
      if (!response.ok) {
        throw new Error(`读取图片失败：${frame.filename}`)
      }

      const blob = await response.blob()
      const dimensions = await getBlobDimensions(blob, frame.src)

      return {
        blob,
        exportName: exportNames[index] ?? `image-${index + 1}.jpg`,
        filename: frame.filename,
        frame: index + 1,
        height: dimensions.height,
        id: index + 1,
        width: dimensions.width,
      }
    }),
  )
}

function rotatePoint(
  x: number,
  y: number,
  originX: number,
  originY: number,
  rotation: number,
) {
  const radians = (rotation * Math.PI) / 180
  const cosine = Math.cos(radians)
  const sine = Math.sin(radians)
  const offsetX = x - originX
  const offsetY = y - originY

  return [
    originX + offsetX * cosine - offsetY * sine,
    originY + offsetX * sine + offsetY * cosine,
  ]
}

function getRectanglePolygon(annotation: RectangleAnnotation) {
  const [left = 0, top = 0, right = 0, bottom = 0] = annotation.points
  const corners = [
    [left, top],
    [right, top],
    [right, bottom],
    [left, bottom],
  ]

  return corners.flatMap(([x, y]) =>
    rotatePoint(x, y, left, top, annotation.rotation),
  )
}

/** COCO 没有椭圆原语，使用足够平滑的 32 边形近似。 */
function getEllipsePolygon(annotation: RectangleAnnotation) {
  const [centerX = 0, centerY = 0, right = 0, top = 0] = annotation.points
  const radiusX = Math.abs(right - centerX)
  const radiusY = Math.abs(centerY - top)
  const polygon: number[] = []

  for (let index = 0; index < 32; index += 1) {
    const radians = (index / 32) * Math.PI * 2
    const x = centerX + Math.cos(radians) * radiusX
    const y = centerY + Math.sin(radians) * radiusY
    polygon.push(...rotatePoint(x, y, centerX, centerY, annotation.rotation))
  }

  return polygon
}

function getBounds(points: number[]) {
  const xValues = points.filter((_, index) => index % 2 === 0)
  const yValues = points.filter((_, index) => index % 2 === 1)
  const left = Math.min(...xValues)
  const top = Math.min(...yValues)
  const right = Math.max(...xValues)
  const bottom = Math.max(...yValues)

  return {
    bbox: [left, top, right - left, bottom - top],
    height: bottom - top,
    width: right - left,
  }
}

function getPolygonArea(points: number[]) {
  let area = 0
  const pointCount = Math.floor(points.length / 2)

  for (let index = 0; index < pointCount; index += 1) {
    const nextIndex = (index + 1) % pointCount
    const x = points[index * 2] ?? 0
    const y = points[index * 2 + 1] ?? 0
    const nextX = points[nextIndex * 2] ?? 0
    const nextY = points[nextIndex * 2 + 1] ?? 0
    area += x * nextY - nextX * y
  }

  return Math.abs(area) / 2
}

/** COCO 的未压缩 RLE 按列优先编码，并且第一段始终表示背景像素。 */
function getCocoMask(annotation: RectangleAnnotation, image: PreparedImage) {
  const alpha = maskPointsToFullAlpha(
    annotation.points,
    image.width,
    image.height,
  )
  const counts: number[] = []
  let area = 0
  let previous = 0
  let runLength = 0
  let left = image.width
  let top = image.height
  let right = -1
  let bottom = -1

  for (let x = 0; x < image.width; x += 1) {
    for (let y = 0; y < image.height; y += 1) {
      const foreground = (alpha[y * image.width + x] ?? 0) > 0 ? 1 : 0
      if (foreground !== previous) {
        counts.push(runLength)
        runLength = 1
        previous = foreground
      } else {
        runLength += 1
      }

      if (foreground) {
        area += 1
        left = Math.min(left, x)
        top = Math.min(top, y)
        right = Math.max(right, x)
        bottom = Math.max(bottom, y)
      }
    }
  }
  counts.push(runLength)

  return {
    area,
    bbox:
      right >= left && bottom >= top
        ? [left, top, right - left + 1, bottom - top + 1]
        : [0, 0, 0, 0],
    segmentation: {
      counts,
      size: [image.height, image.width],
    },
  }
}

function collectLabels(
  labels: CanvasLabel[],
  annotations: RectangleAnnotation[],
) {
  const collected = new Map<string, CanvasLabel>()
  for (const label of labels) collected.set(String(label.id), label)
  for (const annotation of annotations) {
    collected.set(String(annotation.labelId), annotation.label)
  }
  return [...collected.values()]
}

function createCocoDocument(
  task: DemoTask,
  images: PreparedImage[],
  labels: CanvasLabel[],
  annotations: RectangleAnnotation[],
) {
  const allLabels = collectLabels(labels, annotations)
  const categoryIds = new Map(
    allLabels.map((label, index) => [String(label.id), index + 1]),
  )
  const imagesByFrame = new Map(images.map((image) => [image.frame, image]))
  const cocoAnnotations: CocoAnnotation[] = []

  for (const annotation of annotations) {
    if (annotation.outside || unsupportedCocoShapes.has(annotation.shapeType)) {
      continue
    }

    const image = imagesByFrame.get(annotation.frame)
    const categoryId = categoryIds.get(String(annotation.labelId))
    if (!image || categoryId === undefined) continue

    let area = 0
    let bbox: number[] = []
    let segmentation: CocoAnnotation['segmentation'] = []
    let iscrowd = 0

    if (annotation.shapeType === 'mask') {
      const mask = getCocoMask(annotation, image)
      area = mask.area
      bbox = mask.bbox
      segmentation = mask.segmentation
      iscrowd = 1
    } else {
      const polygon =
        annotation.shapeType === 'ellipse'
          ? getEllipsePolygon(annotation)
          : annotation.shapeType === 'rectangle'
            ? getRectanglePolygon(annotation)
            : annotation.points
      const bounds = getBounds(polygon)
      area = getPolygonArea(polygon)
      bbox = bounds.bbox
      segmentation = [polygon]
    }

    cocoAnnotations.push({
      area,
      attributes: {
        keyframe: annotation.keyframe,
        object_type: annotation.objectType,
        rotation: annotation.rotation,
        source_id: annotation.id,
        track_id: annotation.objectType === 'track' ? annotation.id : undefined,
      },
      bbox,
      category_id: categoryId,
      id: cocoAnnotations.length + 1,
      image_id: image.id,
      iscrowd,
      segmentation,
    })
  }

  return {
    annotations: cocoAnnotations,
    categories: allLabels.map((label, index) => ({
      id: index + 1,
      name: label.name,
      supercategory: 'object',
    })),
    images: images.map((image) => ({
      file_name: image.exportName,
      height: image.height,
      id: image.id,
      width: image.width,
    })),
    info: {
      contributor: 'ModalMark Studio',
      date_created: new Date().toISOString(),
      description: task.title,
      version: '1.0',
    },
    licenses: [],
  }
}

function createModalMarkDocument(
  task: DemoTask,
  images: PreparedImage[],
  labels: CanvasLabel[],
  annotations: RectangleAnnotation[],
) {
  return {
    annotations: annotations.map((annotation) => ({
      ...annotation,
      imageId: images[annotation.frame - 1]?.id,
      points: [...annotation.points],
    })),
    exportedAt: new Date().toISOString(),
    format: 'modalmark-image-annotations',
    images: images.map((image) => ({
      fileName: image.exportName,
      frame: image.frame,
      height: image.height,
      id: image.id,
      originalFileName: image.filename,
      width: image.width,
    })),
    labels: collectLabels(labels, annotations),
    schemaVersion: '1.0.0',
    task: {
      id: task.id,
      name: task.title,
      type: 'image',
    },
  }
}

export function getUnsupportedCocoAnnotationCount(
  annotations: RectangleAnnotation[],
) {
  return annotations.filter(
    (annotation) =>
      !annotation.outside && unsupportedCocoShapes.has(annotation.shapeType),
  ).length
}

/** 生成标注文档；勾选原图时再把文档、manifest 和图片统一打入 ZIP。 */
export async function exportImageAnnotations({
  annotations,
  format,
  frames,
  includeImages,
  labels,
  task,
}: ExportImageAnnotationOptions) {
  const images = await prepareImages(frames)
  // ZIP 中图片位于 images/，标注文档必须记录解压后的真实相对路径。
  const documentImages = includeImages
    ? images.map((image) => ({
        ...image,
        exportName: `images/${image.exportName}`,
      }))
    : images
  const document =
    format === 'coco'
      ? createCocoDocument(task, documentImages, labels, annotations)
      : createModalMarkDocument(task, documentImages, labels, annotations)
  const annotationJson = JSON.stringify(document, null, 2)
  const baseName = getAnnotationExportBaseName(task)
  const formatName = format === 'coco' ? 'coco' : 'modalmark'

  if (!includeImages) {
    downloadAnnotationBlob(
      new Blob([annotationJson], { type: 'application/json;charset=utf-8' }),
      `${baseName}-${formatName}.json`,
    )
    return
  }

  const zip = new JSZip()
  zip.file('annotations.json', annotationJson)
  zip.file(
    'manifest.json',
    JSON.stringify(
      {
        annotationFile: 'annotations.json',
        exportedAt: new Date().toISOString(),
        format: formatName,
        imageCount: images.length,
        imageDirectory: 'images/',
        taskId: task.id,
        taskName: task.title,
      },
      null,
      2,
    ),
  )
  for (const image of images) {
    zip.file(`images/${image.exportName}`, image.blob)
  }

  const archive = await zip.generateAsync({ type: 'blob' })
  downloadAnnotationBlob(archive, `${baseName}-${formatName}.zip`)
}
