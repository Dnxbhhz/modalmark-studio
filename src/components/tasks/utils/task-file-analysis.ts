import JSZip from 'jszip'
import type { TaskKind } from '@/data/tasks'

const imageExtensionPattern = /\.(avif|bmp|gif|jpe?g|png|webp)$/i
const videoExtensionPattern = /\.(m4v|mov|mp4|ogg|webm)$/i
const pointCloudExtensionPattern = /\.pcd$/i
const jsonExtensionPattern = /\.json$/i
const annotationVideoFps = 30

export type TaskFileAnalysis = {
  configCount: number
  imageCount: number
  kind: TaskKind
  pointCloudCount: number
  timeseriesCount: number
  videoCount: number
}

type FileCounts = Omit<TaskFileAnalysis, 'kind'>

function createEmptyCounts(): FileCounts {
  return {
    configCount: 0,
    imageCount: 0,
    pointCloudCount: 0,
    timeseriesCount: 0,
    videoCount: 0,
  }
}

function countFilename(filename: string, counts: FileCounts) {
  if (pointCloudExtensionPattern.test(filename)) {
    counts.pointCloudCount += 1
  } else if (imageExtensionPattern.test(filename)) {
    counts.imageCount += 1
  } else if (videoExtensionPattern.test(filename)) {
    counts.videoCount += 1
  } else if (jsonExtensionPattern.test(filename)) {
    // JSON 与 PCD 同包时视为相机/点云配置；只有纯 JSON 数据才是时序任务。
    counts.timeseriesCount += 1
  }
}

/**
 * 分析直接上传文件以及 ZIP 目录，不解压具体资源内容。
 * PCD 的优先级最高，因此“点云 + 图片 + 标定配置”会稳定识别为 3D。
 */
export async function analyzeTaskFiles(
  files: File[],
): Promise<TaskFileAnalysis> {
  const counts = createEmptyCounts()

  for (const file of files) {
    if (!file.name.toLowerCase().endsWith('.zip')) {
      countFilename(file.name, counts)
      continue
    }

    const archive = await JSZip.loadAsync(file)
    for (const entry of Object.values(archive.files)) {
      if (entry.dir || entry.name.startsWith('__MACOSX/')) continue
      countFilename(entry.name, counts)
    }
  }

  if (counts.pointCloudCount > 0) {
    counts.configCount = counts.timeseriesCount
    counts.timeseriesCount = 0
    return { ...counts, kind: 'pointcloud' }
  }
  if (
    counts.timeseriesCount > 0 &&
    counts.imageCount === 0 &&
    counts.videoCount === 0
  ) {
    return { ...counts, kind: 'series' }
  }
  if (counts.videoCount > 0 && counts.imageCount === 0) {
    return { ...counts, kind: 'video' }
  }
  if (counts.imageCount > 0) return { ...counts, kind: 'image' }

  throw new Error('没有找到支持的图片、视频、PCD 或时序 JSON 数据')
}

export const taskFilePatterns = {
  image: imageExtensionPattern,
  pointCloud: pointCloudExtensionPattern,
  video: videoExtensionPattern,
}

/** 读取本地视频时长，并按标注工作台的 30 FPS 时间轴换算数据帧数。 */
export async function getVideoFrameCount(files: File[]) {
  const videoFile = files.find(
    (file) =>
      file.type.startsWith('video/') || videoExtensionPattern.test(file.name),
  )
  if (!videoFile) return 0

  return new Promise<number>((resolve) => {
    const video = document.createElement('video')
    const sourceUrl = URL.createObjectURL(videoFile)
    let settled = false

    function finish(frameCount: number) {
      if (settled) return
      settled = true
      video.removeEventListener('loadedmetadata', handleLoadedMetadata)
      video.removeEventListener('error', handleError)
      video.removeAttribute('src')
      video.load()
      URL.revokeObjectURL(sourceUrl)
      resolve(frameCount)
    }

    function handleLoadedMetadata() {
      const duration = Number.isFinite(video.duration) ? video.duration : 0
      finish(Math.max(Math.floor(duration * annotationVideoFps), 1))
    }

    function handleError() {
      finish(0)
    }

    video.preload = 'metadata'
    video.addEventListener('loadedmetadata', handleLoadedMetadata, {
      once: true,
    })
    video.addEventListener('error', handleError, { once: true })
    video.src = sourceUrl
  })
}
