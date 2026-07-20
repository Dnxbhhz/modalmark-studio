import JSZip from 'jszip'
import { useEffect, useState } from 'react'
import type { CanvasLabel } from '../types'
import type { DemoTask } from '@/data/tasks'
import demoVideoSrc from '@/assets/video_ds0_Test Videos_dataset_cars_cars.mp4?url'

export type TaskImageFrame = {
  filename: string
  src: string
}

type TaskMediaSource = {
  error: string
  imageFrames: TaskImageFrame[]
  labels: CanvasLabel[]
  loading: boolean
  taskId: string
  videoSrc: string
}

const demoImageModules = import.meta.glob<string>(
  '@/assets/lemons/*.{jpeg,jpg,png,webp}',
  {
    eager: true,
    import: 'default',
    query: '?url',
  },
)

const demoImageFrames = Object.entries(demoImageModules)
  .map(([path, src]) => ({
    filename: path.split('/').at(-1) ?? 'demo-image',
    src,
  }))
  .sort((left, right) =>
    left.filename.localeCompare(right.filename, undefined, { numeric: true }),
  )

const imageExtensionPattern = /\.(avif|bmp|gif|jpe?g|png|webp)$/i
const videoExtensionPattern = /\.(m4v|mov|mp4|ogg|webm)$/i

function getImageMimeType(filename: string) {
  const extension = filename.split('.').at(-1)?.toLowerCase()
  if (extension === 'jpg' || extension === 'jpeg') return 'image/jpeg'
  if (extension === 'svg') return 'image/svg+xml'
  return extension ? `image/${extension}` : 'application/octet-stream'
}

function getTaskLabels(task: DemoTask): CanvasLabel[] {
  if (task.labels?.length) {
    return task.labels.map((label) => ({ ...label, type: 'any' }))
  }

  return [
    { color: '#38bdf8', id: 'lemon', name: 'Lemon', type: 'any' },
    { color: '#fb7185', id: 'defect', name: 'Defect', type: 'any' },
  ]
}

function getDemoMedia(task: DemoTask): TaskMediaSource {
  return {
    error: '',
    imageFrames: task.kind === 'image' ? demoImageFrames : [],
    labels: getTaskLabels(task),
    loading: false,
    taskId: task.id,
    videoSrc: task.kind === 'video' ? demoVideoSrc : '',
  }
}

async function resolveUploadedMedia(
  task: DemoTask,
  objectUrls: string[],
): Promise<TaskMediaSource> {
  const files = task.files ?? []
  const labels = getTaskLabels(task)

  if (task.kind === 'video') {
    const video = files.find(
      (file) =>
        file.type.startsWith('video/') || videoExtensionPattern.test(file.name),
    )
    if (!video) {
      return {
        error: '没有找到可读取的视频文件',
        imageFrames: [],
        labels,
        loading: false,
        taskId: task.id,
        videoSrc: '',
      }
    }

    const videoSrc = URL.createObjectURL(video)
    objectUrls.push(videoSrc)
    return {
      error: '',
      imageFrames: [],
      labels,
      loading: false,
      taskId: task.id,
      videoSrc,
    }
  }

  const imageFrames: TaskImageFrame[] = []
  for (const file of files) {
    if (file.type.startsWith('image/') || imageExtensionPattern.test(file.name)) {
      const src = URL.createObjectURL(file)
      objectUrls.push(src)
      imageFrames.push({ filename: file.name, src })
      continue
    }

    if (!file.name.toLowerCase().endsWith('.zip')) continue

    const archive = await JSZip.loadAsync(file)
    const entries = Object.values(archive.files)
      .filter(
        (entry) =>
          !entry.dir &&
          !entry.name.startsWith('__MACOSX/') &&
          imageExtensionPattern.test(entry.name),
      )
      .sort((left, right) =>
        left.name.localeCompare(right.name, undefined, { numeric: true }),
      )

    for (const entry of entries) {
      const data = await entry.async('blob')
      const imageBlob = new Blob([data], {
        type: getImageMimeType(entry.name),
      })
      const src = URL.createObjectURL(imageBlob)
      objectUrls.push(src)
      imageFrames.push({ filename: entry.name, src })
    }
  }

  imageFrames.sort((left, right) =>
    left.filename.localeCompare(right.filename, undefined, { numeric: true }),
  )

  return {
    error: imageFrames.length ? '' : '上传资源中没有找到支持的图片',
    imageFrames,
    labels,
    loading: false,
    taskId: task.id,
    videoSrc: '',
  }
}

/** 将示例 assets 与用户 File/ZIP 统一解析成工作台可消费的媒体源。 */
export function useTaskMediaSource(task: DemoTask) {
  const [uploadedMedia, setUploadedMedia] = useState<TaskMediaSource | null>(
    null,
  )

  useEffect(() => {
    if (task.source !== 'upload') return

    let cancelled = false
    const objectUrls: string[] = []
    const revokeObjectUrls = () => {
      for (const objectUrl of objectUrls.splice(0)) {
        URL.revokeObjectURL(objectUrl)
      }
    }

    void resolveUploadedMedia(task, objectUrls)
      .then((media) => {
        if (cancelled) {
          revokeObjectUrls()
          return
        }

        setUploadedMedia(media)
      })
      .catch((error: unknown) => {
        if (cancelled) return

        setUploadedMedia({
          error: error instanceof Error ? error.message : '读取上传资源失败',
          imageFrames: [],
          labels: getTaskLabels(task),
          loading: false,
          taskId: task.id,
          videoSrc: '',
        })
      })

    return () => {
      cancelled = true
      revokeObjectUrls()
    }
  }, [task])

  if (task.source === 'demo') return getDemoMedia(task)
  if (uploadedMedia?.taskId === task.id) return uploadedMedia

  return {
    error: '',
    imageFrames: [],
    labels: getTaskLabels(task),
    loading: true,
    taskId: task.id,
    videoSrc: '',
  } satisfies TaskMediaSource
}
