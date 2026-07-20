import JSZip from 'jszip'
import { useEffect, useState } from 'react'
import {
  pointCloudFrames,
  pointCloudTextureCalibration,
  type PointCloudFrame,
  type PointCloudTextureCalibration,
} from '../data/point-cloud-frames'
import { taskFilePatterns } from '@/components/tasks/utils/task-file-analysis'
import type { DemoTask } from '@/data/tasks'

type PointCloudMediaSource = {
  calibration?: PointCloudTextureCalibration
  error: string
  frames: PointCloudFrame[]
  loading: boolean
  taskId: string
}

type UploadedResource = {
  blob: Blob
  filename: string
}

function getFilename(path: string) {
  return path.split('/').at(-1) ?? path
}

function getStem(path: string) {
  return getFilename(path).replace(/\.[^.]+$/, '')
}

function isTextureCalibration(
  value: unknown,
): value is PointCloudTextureCalibration {
  if (!value || typeof value !== 'object') return false
  const calibration = value as Partial<PointCloudTextureCalibration>
  return Boolean(
    calibration.camera?.imageSize &&
    Array.isArray(calibration.camera.projectionMatrix) &&
    Array.isArray(calibration.camera.rectificationMatrix) &&
    Array.isArray(calibration.lidarToCamera?.rotation) &&
    Array.isArray(calibration.lidarToCamera?.translation),
  )
}

async function readCalibration(candidates: UploadedResource[]) {
  // ZIP 中可能还有普通元数据 JSON，只采用结构符合纹理投影要求的配置。
  for (const candidate of candidates) {
    try {
      const parsed: unknown = JSON.parse(await candidate.blob.text())
      if (isTextureCalibration(parsed)) return parsed
    } catch {
      // 单个无效 JSON 不影响 PCD 与图片继续加载。
    }
  }
  return undefined
}

async function resolveUploadedPointCloudMedia(
  task: DemoTask,
  objectUrls: string[],
): Promise<PointCloudMediaSource> {
  const pointClouds: UploadedResource[] = []
  const images: UploadedResource[] = []
  const configurations: UploadedResource[] = []

  async function collect(filename: string, blob: Blob) {
    if (taskFilePatterns.pointCloud.test(filename)) {
      pointClouds.push({ blob, filename })
    } else if (taskFilePatterns.image.test(filename)) {
      images.push({ blob, filename })
    } else if (filename.toLowerCase().endsWith('.json')) {
      configurations.push({ blob, filename })
    }
  }

  for (const file of task.files ?? []) {
    if (!file.name.toLowerCase().endsWith('.zip')) {
      await collect(file.name, file)
      continue
    }

    const archive = await JSZip.loadAsync(file)
    for (const entry of Object.values(archive.files)) {
      if (entry.dir || entry.name.startsWith('__MACOSX/')) continue
      if (
        !taskFilePatterns.pointCloud.test(entry.name) &&
        !taskFilePatterns.image.test(entry.name) &&
        !entry.name.toLowerCase().endsWith('.json')
      ) {
        continue
      }
      await collect(entry.name, await entry.async('blob'))
    }
  }

  const imagesByStem = new Map(
    images.map((image) => [getStem(image.filename), image]),
  )
  const frames = pointClouds
    .map((pointCloud) => {
      const image = imagesByStem.get(getStem(pointCloud.filename))
      const src = URL.createObjectURL(pointCloud.blob)
      objectUrls.push(src)
      let imageSrc: string | undefined
      if (image) {
        imageSrc = URL.createObjectURL(image.blob)
        objectUrls.push(imageSrc)
      }
      return {
        filename: getFilename(pointCloud.filename),
        imageFilename: image ? getFilename(image.filename) : undefined,
        imageSrc,
        src,
      }
    })
    .sort((left, right) =>
      left.filename.localeCompare(right.filename, undefined, { numeric: true }),
    )

  return {
    calibration: await readCalibration(configurations),
    error: frames.length ? '' : '上传资源中没有找到 PCD 点云文件',
    frames,
    loading: false,
    taskId: task.id,
  }
}

/** 将静态示例与用户上传的 PCD/ZIP 统一成 3D 工作区帧数据。 */
export function usePointCloudMediaSource(task: DemoTask) {
  const [uploadedMedia, setUploadedMedia] =
    useState<PointCloudMediaSource | null>(null)

  useEffect(() => {
    if (task.source !== 'upload') return
    let cancelled = false
    const objectUrls: string[] = []
    const revokeObjectUrls = () => {
      for (const url of objectUrls.splice(0)) URL.revokeObjectURL(url)
    }

    void resolveUploadedPointCloudMedia(task, objectUrls)
      .then((media) => {
        if (cancelled) {
          revokeObjectUrls()
          return
        }
        setUploadedMedia(media)
      })
      .catch((error: unknown) => {
        if (cancelled) return
        revokeObjectUrls()
        setUploadedMedia({
          error: error instanceof Error ? error.message : '读取点云数据失败',
          frames: [],
          loading: false,
          taskId: task.id,
        })
      })

    return () => {
      cancelled = true
      revokeObjectUrls()
    }
  }, [task])

  if (task.source === 'demo') {
    return {
      calibration: pointCloudTextureCalibration,
      error: '',
      frames: pointCloudFrames,
      loading: false,
      taskId: task.id,
    } satisfies PointCloudMediaSource
  }
  if (uploadedMedia?.taskId === task.id) return uploadedMedia
  return {
    error: '',
    frames: [],
    loading: true,
    taskId: task.id,
  } satisfies PointCloudMediaSource
}
