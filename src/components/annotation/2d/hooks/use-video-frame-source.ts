import { useEffect, useMemo, useRef, useState } from 'react'
import type { CanvasSize } from '../types'

/** 视频帧数据源配置 */
type UseVideoFrameSourceOptions = {
  /** 当前帧，从 1 开始计数 */
  currentFrame: number
  /** 是否自动跳过视频开头尚未解码出的纯黑帧 */
  detectStartOffset?: boolean
  /** 是否启用视频数据源 */
  enabled: boolean
  /** 用于时间与帧序号互转的目标帧率 */
  fps: number
  isPlaying: boolean
  onFrameChange: (frame: number) => void
  onPlaybackEnd: () => void
  src: string
  /** 第一帧允许跳过的视频开头时长 */
  startOffsetSeconds?: number
}

/** 视频元数据尚未就绪时使用的默认画面尺寸 */
const fallbackVideoSize = {
  height: 720,
  width: 1280,
}

export function getVideoFrameTime(
  frame: number,
  fps: number,
  startOffsetSeconds: number,
) {
  // 标注帧序号从 1 开始；如果跳过片头黑屏，整条标注时间轴都从 offset 开始。
  return startOffsetSeconds + (frame - 1) / fps
}

function frameToTime(
  frame: number,
  fps: number,
  duration: number,
  startOffsetSeconds: number,
) {
  const time = getVideoFrameTime(frame, fps, startOffsetSeconds)

  // 略微避开 duration 终点，防止浏览器把定位识别为播放结束。
  return Math.min(time, Math.max(duration - 0.001, 0))
}

/** 将视频播放时间换算为从 1 开始、且不超出范围的帧序号 */
function timeToFrame(
  time: number,
  fps: number,
  totalFrames: number,
  startOffsetSeconds: number,
) {
  const offsetTime = Math.max(time - startOffsetSeconds, 0)

  return Math.min(Math.max(Math.floor(offsetTime * fps) + 1, 1), totalFrames)
}

function waitForEvent<T extends Event>(
  target: EventTarget,
  eventName: string,
  signal: AbortSignal,
) {
  // 将一次性 DOM 事件包装成可取消的 Promise，便于串行等待 seek 完成。
  return new Promise<T>((resolve, reject) => {
    function cleanup() {
      target.removeEventListener(eventName, handleEvent)
      signal.removeEventListener('abort', handleAbort)
    }

    function handleEvent(event: Event) {
      cleanup()
      resolve(event as T)
    }

    function handleAbort() {
      cleanup()
      reject(new DOMException('Video frame request aborted', 'AbortError'))
    }

    target.addEventListener(eventName, handleEvent, { once: true })
    signal.addEventListener('abort', handleAbort, { once: true })
  })
}

async function seekVideo(
  video: HTMLVideoElement,
  time: number,
  signal: AbortSignal,
) {
  // 已处于目标时间时不重复 seek，否则部分浏览器不会再次触发 seeked。
  if (Math.abs(video.currentTime - time) < 0.001) {
    return
  }

  const seeked = waitForEvent(video, 'seeked', signal)
  video.currentTime = time
  await seeked
}

function hasVisibleVideoPixels(video: HTMLVideoElement) {
  const canvas = document.createElement('canvas')
  canvas.width = 32
  canvas.height = 18
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) return true
  context.drawImage(video, 0, 0, canvas.width, canvas.height)
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data
  let visiblePixels = 0
  for (let index = 0; index < pixels.length; index += 4) {
    const brightness =
      (pixels[index] ?? 0) +
      (pixels[index + 1] ?? 0) +
      (pixels[index + 2] ?? 0)
    if (brightness > 24) visiblePixels += 1
  }
  return visiblePixels / (pixels.length / 4) > 0.01
}

/** 只扫描开头半秒，找到解码器实际产出的第一张非黑画面。 */
async function detectFirstVisibleFrameTime(
  video: HTMLVideoElement,
  fps: number,
  duration: number,
  signal: AbortSignal,
) {
  if (hasVisibleVideoPixels(video)) return 0
  const maxScanTime = Math.min(0.5, Math.max(duration - 0.001, 0))
  const frameDuration = 1 / fps
  for (let time = frameDuration; time <= maxScanTime; time += frameDuration) {
    await seekVideo(video, time, signal)
    if (hasVisibleVideoPixels(video)) return time
  }
  return 0
}

function canvasToImage(canvas: HTMLCanvasElement, signal: AbortSignal) {
  // 把临时 canvas 固化成图片，暂停状态下可稳定交给 Konva 渲染。
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image()

    function cleanup() {
      image.onload = null
      image.onerror = null
    }

    signal.addEventListener(
      'abort',
      () => {
        cleanup()
        reject(new DOMException('Canvas image request aborted', 'AbortError'))
      },
      { once: true },
    )

    image.onload = () => {
      cleanup()
      resolve(image)
    }
    image.onerror = () => {
      cleanup()
      reject(new Error('Failed to create image from video frame'))
    }
    image.src = canvas.toDataURL('image/jpeg', 0.9)
  })
}

async function extractStillFrame(
  video: HTMLVideoElement,
  frame: number,
  fps: number,
  duration: number,
  startOffsetSeconds: number,
  signal: AbortSignal,
) {
  // 跳转到指定帧，再把视频画面复制到离屏 canvas。
  const canvas = document.createElement('canvas')
  const width = video.videoWidth || fallbackVideoSize.width
  const height = video.videoHeight || fallbackVideoSize.height
  const time = frameToTime(frame, fps, duration, startOffsetSeconds)

  await seekVideo(video, time, signal)

  canvas.width = width
  canvas.height = height
  canvas.getContext('2d')?.drawImage(video, 0, 0, width, height)

  return {
    image: await canvasToImage(canvas, signal),
    size: { height, width },
  }
}

function captureCurrentVideoFrame(
  video: HTMLVideoElement,
  signal: AbortSignal,
) {
  // 不改变 currentTime，直接截取视频当前正在显示的画面。
  const canvas = document.createElement('canvas')
  const width = video.videoWidth || fallbackVideoSize.width
  const height = video.videoHeight || fallbackVideoSize.height

  canvas.width = width
  canvas.height = height
  canvas.getContext('2d')?.drawImage(video, 0, 0, width, height)

  return {
    imagePromise: canvasToImage(canvas, signal),
    size: { height, width },
  }
}

/**
 * 将视频封装为按帧访问的数据源。
 *
 * 播放时直接返回 HTMLVideoElement；暂停或手动选帧时返回截图，
 * 同时负责播放时间、帧序号、加载状态和画面尺寸之间的同步。
 */
export function useVideoFrameSource({
  currentFrame,
  detectStartOffset = false,
  enabled,
  fps,
  isPlaying,
  onFrameChange,
  onPlaybackEnd,
  src,
  startOffsetSeconds = 0,
}: UseVideoFrameSourceOptions) {
  // videoRef 保存命令式控制对象，不触发渲染。
  const videoRef = useRef<HTMLVideoElement | null>(null)
  // 避免播放同步循环捕获过期的 currentFrame。
  const frameRef = useRef(currentFrame)
  // 防止暂停状态下重复提取同一帧。
  const lastStillFrameRef = useRef(0)
  // 标记本次暂停是否由播放状态切换而来。
  const wasPlayingRef = useRef(false)
  const [duration, setDuration] = useState(0)
  const [resolvedStartOffset, setResolvedStartOffset] =
    useState(startOffsetSeconds)
  const [imageElement, setImageElement] = useState<HTMLImageElement | null>(
    null,
  )
  const [imageSize, setImageSize] = useState<CanvasSize>(fallbackVideoSize)
  const [loading, setLoading] = useState(false)
  const [videoElement, setVideoElement] = useState<HTMLVideoElement | null>(
    null,
  )
  const [renderVideoElement, setRenderVideoElement] = useState(false)

  // duration 在元数据加载后才可用，因此总帧数需要动态计算。
  const totalFrames = useMemo(
    () =>
      Math.max(
        1,
        Math.floor(Math.max(duration - resolvedStartOffset, 0) * fps),
      ),
    [duration, fps, resolvedStartOffset],
  )
  // 播放阶段直接渲染视频；暂停后切回已固化的静态图片。
  const displayElement = isPlaying || renderVideoElement
    ? videoElement
    : imageElement

  // 始终让异步播放循环读取到最新帧，且不因此重建循环。
  useEffect(() => {
    frameRef.current = currentFrame
  }, [currentFrame])

  // 创建并管理独立的 HTMLVideoElement，以及它的元数据和生命周期事件。
  useEffect(() => {
    if (!enabled) return

    const video = document.createElement('video')
    const abortController = new AbortController()
    let initialized = false
    video.muted = true
    video.playsInline = true
    video.preload = 'auto'
    video.src = src
    videoRef.current = video

    function handleLoadedMetadata() {
      setImageSize({
        height: video.videoHeight || fallbackVideoSize.height,
        width: video.videoWidth || fallbackVideoSize.width,
      })
    }

    async function handleLoadedData() {
      if (initialized) return
      initialized = true
      const videoDuration = video.duration || 0
      try {
        const offset = detectStartOffset
          ? await detectFirstVisibleFrameTime(
              video,
              fps,
              videoDuration,
              abortController.signal,
            )
          : startOffsetSeconds
        if (abortController.signal.aborted) return
        setResolvedStartOffset(offset)
        setDuration(videoDuration)
        setVideoElement(video)
      } catch (error) {
        if (!(error instanceof DOMException && error.name === 'AbortError')) {
          setResolvedStartOffset(startOffsetSeconds)
          setDuration(videoDuration)
          setVideoElement(video)
        }
      }
    }

    function handleEnded() {
      onPlaybackEnd()
    }

    function handlePlaying() {
      setRenderVideoElement(true)
    }

    video.addEventListener('loadedmetadata', handleLoadedMetadata)
    video.addEventListener('loadeddata', handleLoadedData)
    video.addEventListener('ended', handleEnded)
    video.addEventListener('playing', handlePlaying)
    video.load()

    return () => {
      // 释放媒体资源和监听器，避免切换视频后继续下载或触发旧回调。
      video.pause()
      abortController.abort()
      video.removeEventListener('loadedmetadata', handleLoadedMetadata)
      video.removeEventListener('loadeddata', handleLoadedData)
      video.removeEventListener('ended', handleEnded)
      video.removeEventListener('playing', handlePlaying)
      video.removeAttribute('src')
      video.load()
      videoRef.current = null
      setVideoElement(null)
      setRenderVideoElement(false)
    }
  }, [detectStartOffset, enabled, fps, onPlaybackEnd, src, startOffsetSeconds])

  // 暂停且由用户切帧时，seek 到目标时间并提取一张静态画面。
  useEffect(() => {
    if (!enabled) return
    if (isPlaying) return

    const video = videoRef.current
    if (!video || duration === 0) return
    if (wasPlayingRef.current) return
    if (lastStillFrameRef.current === currentFrame) return

    const abortController = new AbortController()

    async function extractFrame() {
      setLoading(true)

      try {
        const { image, size } = await extractStillFrame(
          video,
          currentFrame,
          fps,
          duration,
          resolvedStartOffset,
          abortController.signal,
        )

        if (!abortController.signal.aborted) {
          setImageElement(image)
          setImageSize(size)
          lastStillFrameRef.current = currentFrame
        }
      } catch (error) {
        if (
          error instanceof DOMException &&
          error.name === 'AbortError'
        ) {
          return
        }

        setImageElement(null)
      } finally {
        if (!abortController.signal.aborted) {
          setLoading(false)
        }
      }
    }

    void extractFrame()

    // 快速连续切帧时取消旧任务，避免较慢的旧截图覆盖最新帧。
    return () => abortController.abort()
  }, [currentFrame, duration, enabled, fps, isPlaying, resolvedStartOffset])

  // 从播放切换为暂停时，固定当前实际视频帧并同步 UI 帧序号。
  useEffect(() => {
    if (!enabled) return

    const video = videoRef.current
    if (!video || duration === 0) return

    if (isPlaying) {
      wasPlayingRef.current = true
      return
    }

    if (!wasPlayingRef.current) return

    video.pause()

    const pausedFrame = timeToFrame(
      video.currentTime,
      fps,
      totalFrames,
      resolvedStartOffset,
    )
    const abortController = new AbortController()
    const { imagePromise, size } = captureCurrentVideoFrame(
      video,
      abortController.signal,
    )

    frameRef.current = pausedFrame
    onFrameChange(pausedFrame)

    async function freezeCurrentFrame() {
      try {
        const image = await imagePromise

        if (!abortController.signal.aborted) {
          wasPlayingRef.current = false
          setImageElement(image)
          setImageSize(size)
          lastStillFrameRef.current = pausedFrame
          setRenderVideoElement(false)
        }
      } catch (error) {
        if (
          error instanceof DOMException &&
          error.name === 'AbortError'
        ) {
          return
        }

        wasPlayingRef.current = false
        lastStillFrameRef.current = pausedFrame
        setLoading(false)
        setRenderVideoElement(false)
      }
    }

    void freezeCurrentFrame()

    return () => abortController.abort()
  }, [
    duration,
    enabled,
    fps,
    isPlaying,
    onFrameChange,
    resolvedStartOffset,
    totalFrames,
  ])

  // 根据外部播放状态控制 video.play/pause，并从当前选中帧开始播放。
  useEffect(() => {
    if (!enabled) return

    const video = videoRef.current
    if (!video || duration === 0) return

    if (!isPlaying) {
      video.pause()
      return
    }

    const targetTime = frameToTime(
      currentFrame,
      fps,
      duration,
      resolvedStartOffset,
    )
    // 小误差无需 seek，避免播放过程中因状态更新产生画面抖动。
    if (Math.abs(video.currentTime - targetTime) > 0.08) {
      video.currentTime = targetTime
    }

    void video.play()
  }, [currentFrame, duration, enabled, fps, isPlaying, resolvedStartOffset])

  // 播放期间按浏览器绘制节奏，把 currentTime 持续同步为 UI 帧序号。
  useEffect(() => {
    if (!enabled) return
    if (!isPlaying) return

    const video = videoRef.current
    if (!video || duration === 0) return

    let animationFrameId = 0

    function syncFrame() {
      const nextFrame = timeToFrame(
        video.currentTime,
        fps,
        totalFrames,
        resolvedStartOffset,
      )

      if (nextFrame !== frameRef.current) {
        // 只有跨帧时才通知上层，避免每个动画帧都触发 React 更新。
        frameRef.current = nextFrame
        onFrameChange(nextFrame)
      }

      animationFrameId = window.requestAnimationFrame(syncFrame)
    }

    animationFrameId = window.requestAnimationFrame(syncFrame)

    return () => window.cancelAnimationFrame(animationFrameId)
  }, [
    duration,
    enabled,
    fps,
    isPlaying,
    onFrameChange,
    resolvedStartOffset,
    totalFrames,
  ])

  return {
    duration,
    imageElement: displayElement,
    imageSize,
    loading,
    startOffsetSeconds: resolvedStartOffset,
    totalFrames,
  }
}
