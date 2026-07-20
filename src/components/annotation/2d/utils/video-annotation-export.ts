import JSZip from 'jszip'
import { getMaskBounds } from '../hooks/use-mask-tool'
import {
  downloadAnnotationBlob,
  getAnnotationExportBaseName,
  sanitizeAnnotationArchivePath,
} from '@/components/annotation/utils/annotation-export-file'
import type {
  CanvasLabel,
  RectangleAnnotation,
} from '@/components/annotation/2d/types'
import type { DemoTask } from '@/data/tasks'

export type VideoAnnotationExportFormat = 'cvat' | 'modalmark'

type ExportVideoAnnotationOptions = {
  annotations: RectangleAnnotation[]
  duration: number
  format: VideoAnnotationExportFormat
  fps: number
  height: number
  includeVideo: boolean
  labels: CanvasLabel[]
  startOffsetSeconds: number
  task: DemoTask
  totalFrames: number
  videoFilename: string
  videoSrc: string
  width: number
}

function escapeXml(value: number | string) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;')
}

function formatNumber(value: number) {
  return Number.isFinite(value) ? Number(value.toFixed(4)) : 0
}

function formatPoints(points: number[]) {
  const pairs: string[] = []
  for (let index = 0; index < points.length; index += 2) {
    pairs.push(
      `${formatNumber(points[index] ?? 0)},${formatNumber(
        points[index + 1] ?? 0,
      )}`,
    )
  }
  return pairs.join(';')
}

function getCvatShapeElement(annotation: RectangleAnnotation) {
  const common = [
    `frame="${Math.max(annotation.frame - 1, 0)}"`,
    `outside="${annotation.outside ? 1 : 0}"`,
    'occluded="0"',
    `keyframe="${annotation.keyframe === false ? 0 : 1}"`,
    'z_order="0"',
  ]
  const rotation = `rotation="${formatNumber(annotation.rotation)}"`

  if (annotation.shapeType === 'rectangle') {
    const [left = 0, top = 0, right = 0, bottom = 0] = annotation.points
    return `<box ${common.join(' ')} xtl="${formatNumber(left)}" ytl="${formatNumber(top)}" xbr="${formatNumber(right)}" ybr="${formatNumber(bottom)}" ${rotation}/>`
  }

  if (annotation.shapeType === 'ellipse') {
    const [centerX = 0, centerY = 0, right = 0, top = 0] = annotation.points
    return `<ellipse ${common.join(' ')} cx="${formatNumber(centerX)}" cy="${formatNumber(centerY)}" rx="${formatNumber(Math.abs(right - centerX))}" ry="${formatNumber(Math.abs(centerY - top))}" ${rotation}/>`
  }

  if (annotation.shapeType === 'mask') {
    const bounds = getMaskBounds(annotation.points)
    if (!bounds) return ''
    const rle = annotation.points.slice(0, -4).join(',')
    const width = bounds.right - bounds.left + 1
    const height = bounds.bottom - bounds.top + 1
    return `<mask ${common.join(' ')} rle="${escapeXml(rle)}" left="${bounds.left}" top="${bounds.top}" width="${width}" height="${height}"/>`
  }

  const elementName =
    annotation.shapeType === 'cuboid'
      ? 'cuboid'
      : annotation.shapeType === 'points'
        ? 'points'
        : annotation.shapeType
  return `<${elementName} ${common.join(' ')} points="${escapeXml(
    formatPoints(annotation.points),
  )}" ${rotation}/>`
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

function createCvatTracks(
  annotations: RectangleAnnotation[],
  totalFrames: number,
) {
  const trackGroups = new Map<string, RectangleAnnotation[]>()
  const standaloneShapes: RectangleAnnotation[][] = []

  for (const annotation of annotations) {
    if (annotation.objectType === 'track') {
      trackGroups.set(annotation.id, [
        ...(trackGroups.get(annotation.id) ?? []),
        annotation,
      ])
    } else {
      const states = [{ ...annotation, keyframe: true }]
      if (annotation.frame < totalFrames) {
        states.push({
          ...annotation,
          frame: annotation.frame + 1,
          keyframe: true,
          outside: true,
        })
      }
      standaloneShapes.push(states)
    }
  }

  return [...trackGroups.values(), ...standaloneShapes]
    .map((states) =>
      [...states].sort((left, right) => left.frame - right.frame),
    )
    .map((states, index) => {
      const firstState = states[0]
      if (!firstState) return ''
      const shapes = states
        .map((state) => getCvatShapeElement(state))
        .filter(Boolean)
        .map((shape) => `    ${shape}`)
        .join('\n')

      return `  <track id="${index}" label="${escapeXml(firstState.label.name)}" source="manual">\n${shapes}\n  </track>`
    })
    .filter(Boolean)
    .join('\n')
}

function createCvatDocument({
  annotations,
  height,
  labels,
  task,
  totalFrames,
  width,
}: Pick<
  ExportVideoAnnotationOptions,
  'annotations' | 'height' | 'labels' | 'task' | 'totalFrames' | 'width'
>) {
  const labelXml = collectLabels(labels, annotations)
    .map(
      (label) =>
        `          <label>\n            <name>${escapeXml(label.name)}</name>\n            <color>${escapeXml(label.color)}</color>\n            <type>any</type>\n            <attributes></attributes>\n          </label>`,
    )
    .join('\n')
  const tracks = createCvatTracks(annotations, totalFrames)

  return `<?xml version="1.0" encoding="utf-8"?>
<annotations>
  <version>1.1</version>
  <meta>
    <task>
      <id>${escapeXml(task.id)}</id>
      <name>${escapeXml(task.title)}</name>
      <size>${totalFrames}</size>
      <mode>interpolation</mode>
      <overlap>0</overlap>
      <bugtracker></bugtracker>
      <created>${new Date().toISOString()}</created>
      <updated>${new Date().toISOString()}</updated>
      <subset>default</subset>
      <start_frame>0</start_frame>
      <stop_frame>${Math.max(totalFrames - 1, 0)}</stop_frame>
      <frame_filter></frame_filter>
      <segments>
        <segment>
          <id>0</id>
          <start>0</start>
          <stop>${Math.max(totalFrames - 1, 0)}</stop>
          <url></url>
        </segment>
      </segments>
      <owner>
        <username></username>
        <email></email>
      </owner>
      <assignee></assignee>
      <labels>
${labelXml}
      </labels>
      <original_size>
        <width>${width}</width>
        <height>${height}</height>
      </original_size>
    </task>
    <dumped>${new Date().toISOString()}</dumped>
  </meta>
${tracks}
</annotations>
`
}

function createModalMarkDocument({
  annotations,
  duration,
  fps,
  height,
  labels,
  startOffsetSeconds,
  task,
  totalFrames,
  videoFilename,
  width,
}: Omit<ExportVideoAnnotationOptions, 'format' | 'includeVideo' | 'videoSrc'>) {
  return {
    annotations: annotations.map((annotation) => ({
      ...annotation,
      points: [...annotation.points],
      timestamp: startOffsetSeconds + Math.max(annotation.frame - 1, 0) / fps,
    })),
    exportedAt: new Date().toISOString(),
    format: 'modalmark-video-annotations',
    labels: collectLabels(labels, annotations),
    media: {
      duration,
      fileName: videoFilename,
      fps,
      frameCount: totalFrames,
      height,
      startOffsetSeconds,
      width,
    },
    schemaVersion: '1.0.0',
    task: {
      id: task.id,
      name: task.title,
      type: 'video',
    },
  }
}

/** 导出视频关键帧；可选把原始视频与标注文档一起写入 ZIP。 */
export async function exportVideoAnnotations(
  options: ExportVideoAnnotationOptions,
) {
  const { format, includeVideo, task, videoFilename, videoSrc } = options
  const safeVideoFilename = sanitizeAnnotationArchivePath(
    videoFilename,
    'video.mp4',
  )
  const extension = format === 'cvat' ? 'xml' : 'json'
  const annotationFilename = `annotations.${extension}`
  const content =
    format === 'cvat'
      ? createCvatDocument(options)
      : JSON.stringify(
          createModalMarkDocument({
            ...options,
            videoFilename: includeVideo
              ? `video/${safeVideoFilename}`
              : safeVideoFilename,
          }),
          null,
          2,
        )
  const mimeType =
    format === 'cvat'
      ? 'application/xml;charset=utf-8'
      : 'application/json;charset=utf-8'
  const formatName = format === 'cvat' ? 'cvat' : 'modalmark'
  const baseName = getAnnotationExportBaseName(task)

  if (!includeVideo) {
    downloadAnnotationBlob(
      new Blob([content], { type: mimeType }),
      `${baseName}-${formatName}.${extension}`,
    )
    return
  }

  const response = await fetch(videoSrc)
  if (!response.ok) throw new Error('读取原始视频失败')

  const zip = new JSZip()
  zip.file(annotationFilename, content)
  zip.file(
    'manifest.json',
    JSON.stringify(
      {
        annotationFile: annotationFilename,
        exportedAt: new Date().toISOString(),
        format: formatName,
        frameCount: options.totalFrames,
        taskId: task.id,
        taskName: task.title,
        videoFile: `video/${safeVideoFilename}`,
      },
      null,
      2,
    ),
  )
  zip.file(`video/${safeVideoFilename}`, await response.blob())

  const archive = await zip.generateAsync({ type: 'blob' })
  downloadAnnotationBlob(archive, `${baseName}-${formatName}.zip`)
}
