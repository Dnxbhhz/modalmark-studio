import { useCallback, useEffect, useRef, useState } from 'react'
import type {
  CanvasLabel,
  CanvasPoint,
  CanvasSize,
  RectangleAnnotation,
} from '../types'

export type MaskBrushForm = 'circle' | 'square'
export type MaskBrushTool = 'brush' | 'eraser' | 'polygon-minus' | 'polygon-plus'
export type MaskMode = 'draw' | 'edit'

type UseMaskToolOptions = {
  currentLabel: CanvasLabel | null
  imageSize: CanvasSize
}

const defaultBrushSize = 20
const drawingOpacity = 0.5
const minPolygonPoints = 3

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max)
}

function getCanvasContext(canvas: HTMLCanvasElement | null) {
  return canvas?.getContext('2d', { willReadFrequently: true }) ?? null
}

function hexToRgb(color: string): [number, number, number] {
  const normalized = color.replace('#', '')
  const full =
    normalized.length === 3
      ? normalized
          .split('')
          .map((char) => `${char}${char}`)
          .join('')
      : normalized
  const value = Number.parseInt(full, 16)

  if (Number.isNaN(value)) {
    return [22, 119, 255]
  }

  return [(value >> 16) & 255, (value >> 8) & 255, value & 255]
}

export function getMaskBounds(points: number[]) {
  if (points.length < 6) return null

  const [left, top, right, bottom] = points.slice(-4)
  if (
    left === undefined ||
    top === undefined ||
    right === undefined ||
    bottom === undefined ||
    right < left ||
    bottom < top
  ) {
    return null
  }

  return { bottom, left, right, top }
}

export function imageDataToRLE(imageData: Uint8ClampedArray) {
  const rle: number[] = []
  let prev = 0
  let sum = 0

  for (let index = 3; index < imageData.length; index += 4) {
    const alpha = (imageData[index] ?? 0) > 0 ? 1 : 0
    if (prev !== alpha) {
      rle.push(sum)
      prev = alpha
      sum = 1
    } else {
      sum += 1
    }
  }

  rle.push(sum)
  return rle
}

function rleToImageData(
  r: number,
  g: number,
  b: number,
  encoded: ArrayLike<number>,
  opacity = 1,
) {
  const bounds = getMaskBounds(Array.from(encoded))
  if (!bounds) return null

  const width = bounds.right - bounds.left + 1
  const height = bounds.bottom - bounds.top + 1
  const decoded = new Uint8ClampedArray(width * height * 4)
  let decodedIndex = 0
  let value = 0

  for (let index = 0; index < encoded.length - 4; index += 1) {
    let count = encoded[index] ?? 0
    while (count > 0 && decodedIndex < decoded.length) {
      decoded[decodedIndex] = r
      decoded[decodedIndex + 1] = g
      decoded[decodedIndex + 2] = b
      decoded[decodedIndex + 3] = value * 255 * opacity
      decodedIndex += 4
      count -= 1
    }
    value = Math.abs(value - 1)
  }

  return new ImageData(decoded, width, height)
}

export function maskPointsToFullAlpha(
  points: number[],
  imageWidth: number,
  imageHeight: number,
) {
  const fullAlpha = new Uint8ClampedArray(imageWidth * imageHeight)
  const bounds = getMaskBounds(points)
  if (!bounds) return fullAlpha

  const maskWidth = bounds.right - bounds.left + 1
  let decodedIndex = 0
  let value = 0

  for (let index = 0; index < points.length - 4; index += 1) {
    let count = points[index] ?? 0
    while (count > 0) {
      const localX = decodedIndex % maskWidth
      const localY = Math.floor(decodedIndex / maskWidth)
      const x = bounds.left + localX
      const y = bounds.top + localY
      if (x >= 0 && x < imageWidth && y >= 0 && y < imageHeight && value > 0) {
        fullAlpha[y * imageWidth + x] = 255
      }
      decodedIndex += 1
      count -= 1
    }
    value = Math.abs(value - 1)
  }

  return fullAlpha
}

export function fullAlphaToMaskPoints(
  alpha: Uint8ClampedArray,
  imageWidth: number,
  imageHeight: number,
) {
  let left = imageWidth
  let top = imageHeight
  let right = -1
  let bottom = -1

  for (let y = 0; y < imageHeight; y += 1) {
    for (let x = 0; x < imageWidth; x += 1) {
      if ((alpha[y * imageWidth + x] ?? 0) > 0) {
        left = Math.min(left, x)
        top = Math.min(top, y)
        right = Math.max(right, x)
        bottom = Math.max(bottom, y)
      }
    }
  }

  if (right < left || bottom < top) return null

  const width = right - left + 1
  const height = bottom - top + 1
  const imageData = new Uint8ClampedArray(width * height * 4)

  for (let y = top; y <= bottom; y += 1) {
    for (let x = left; x <= right; x += 1) {
      const targetIndex = ((y - top) * width + (x - left)) * 4
      imageData[targetIndex + 3] =
        (alpha[y * imageWidth + x] ?? 0) > 0 ? 255 : 0
    }
  }

  return [...imageDataToRLE(imageData), left, top, right, bottom]
}

export function maskPointsToCanvas(
  points: number[],
  color: string,
  opacity = drawingOpacity,
) {
  const bounds = getMaskBounds(points)
  if (!bounds) return null

  const [r, g, b] = hexToRgb(color)
  const imageData = rleToImageData(r, g, b, points, opacity)
  if (!imageData) return null

  const canvas = document.createElement('canvas')
  canvas.width = bounds.right - bounds.left + 1
  canvas.height = bounds.bottom - bounds.top + 1
  canvas.getContext('2d')?.putImageData(imageData, 0, 0)
  return {
    bounds,
    canvas,
  }
}

export function subtractMaskPoints(
  basePoints: number[],
  cutPoints: number[],
  imageSize: CanvasSize,
) {
  const baseAlpha = maskPointsToFullAlpha(
    basePoints,
    imageSize.width,
    imageSize.height,
  )
  const cutAlpha = maskPointsToFullAlpha(
    cutPoints,
    imageSize.width,
    imageSize.height,
  )

  for (let index = 0; index < baseAlpha.length; index += 1) {
    if ((cutAlpha[index] ?? 0) > 0) {
      baseAlpha[index] = 0
    }
  }

  return fullAlphaToMaskPoints(baseAlpha, imageSize.width, imageSize.height)
}

export function useMaskTool({ currentLabel, imageSize }: UseMaskToolOptions) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const maskCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const mouseDownRef = useRef(false)
  const latestPointRef = useRef<CanvasPoint | null>(null)
  const polygonPointsRef = useRef<CanvasPoint[]>([])
  const polygonPreviewPointRef = useRef<CanvasPoint | null>(null)
  const [brushForm, setBrushFormState] = useState<MaskBrushForm>('circle')
  const [brushSize, setBrushSizeState] = useState(defaultBrushSize)
  const [currentTool, setCurrentTool] = useState<MaskBrushTool>('brush')
  const [hidden, setHiddenState] = useState(false)
  const [mode, setMode] = useState<MaskMode | null>(null)
  const [removeUnderlyingPixels, setRemoveUnderlyingPixels] = useState(false)
  const [blockedTools, setBlockedTools] = useState({
    eraser: true,
    'polygon-minus': true,
  })
  const [visible, setVisible] = useState(false)

  const ensureMaskCanvas = useCallback(() => {
    if (!imageSize.width || !imageSize.height) return null

    if (!maskCanvasRef.current) {
      maskCanvasRef.current = document.createElement('canvas')
    }

    const maskCanvas = maskCanvasRef.current
    if (
      maskCanvas.width !== imageSize.width ||
      maskCanvas.height !== imageSize.height
    ) {
      maskCanvas.width = imageSize.width
      maskCanvas.height = imageSize.height
    }

    const displayCanvas = canvasRef.current
    if (
      displayCanvas &&
      (displayCanvas.width !== imageSize.width ||
        displayCanvas.height !== imageSize.height)
    ) {
      displayCanvas.width = imageSize.width
      displayCanvas.height = imageSize.height
    }

    return maskCanvas
  }, [imageSize.height, imageSize.width])

  const render = useCallback(() => {
    const maskCanvas = ensureMaskCanvas()
    const displayCanvas = canvasRef.current
    const context = getCanvasContext(displayCanvas)
    if (!maskCanvas || !displayCanvas || !context) return

    context.clearRect(0, 0, displayCanvas.width, displayCanvas.height)
    if (hidden) return

    // 参考项目先在离屏 canvas 中维护 alpha，再用当前标签颜色给预览层着色。
    context.save()
    context.globalAlpha = drawingOpacity
    context.drawImage(maskCanvas, 0, 0)
    context.globalCompositeOperation = 'source-in'
    context.fillStyle = currentLabel?.color ?? '#1677ff'
    context.fillRect(0, 0, displayCanvas.width, displayCanvas.height)
    context.restore()

    const polygonPoints = polygonPointsRef.current
    const previewPoint = polygonPreviewPointRef.current
    const previewPoints = previewPoint
      ? [...polygonPoints, previewPoint]
      : polygonPoints

    if (previewPoints.length > 0) {
      context.save()
      context.strokeStyle = currentLabel?.color ?? '#1677ff'
      context.fillStyle = `${currentLabel?.color ?? '#1677ff'}33`
      context.lineWidth = 3
      context.setLineDash([6, 4])
      context.beginPath()
      context.moveTo(previewPoints[0]?.x ?? 0, previewPoints[0]?.y ?? 0)
      for (const point of previewPoints.slice(1)) {
        context.lineTo(point.x, point.y)
      }
      if (polygonPoints.length >= minPolygonPoints) {
        context.closePath()
        context.fill()
      }
      context.stroke()
      context.restore()
    }
  }, [currentLabel?.color, ensureMaskCanvas, hidden])

  const clearMaskCanvas = useCallback(() => {
    const canvas = ensureMaskCanvas()
    const context = getCanvasContext(canvas)
    if (!canvas || !context) return

    context.clearRect(0, 0, canvas.width, canvas.height)
    setBlockedTools({ eraser: true, 'polygon-minus': true })
    render()
  }, [ensureMaskCanvas, render])

  useEffect(() => {
    ensureMaskCanvas()
    render()
  }, [ensureMaskCanvas, render])

  const setMaskPoints = useCallback((points: number[]) => {
    const canvas = ensureMaskCanvas()
    const context = getCanvasContext(canvas)
    if (!canvas || !context) return

    const alpha = maskPointsToFullAlpha(points, canvas.width, canvas.height)
    const imageData = context.createImageData(canvas.width, canvas.height)
    for (let index = 0; index < alpha.length; index += 1) {
      imageData.data[index * 4 + 3] = alpha[index] ?? 0
    }
    context.putImageData(imageData, 0, 0)
    const isEmpty = !alpha.some((value) => value > 0)
    setBlockedTools({ eraser: isEmpty, 'polygon-minus': isEmpty })
    render()
  }, [ensureMaskCanvas, render])

  const startDrawing = useCallback(() => {
    if (!currentLabel) return

    setMode('draw')
    setVisible(true)
    setHiddenState(false)
    setCurrentTool('brush')
    polygonPointsRef.current = []
    polygonPreviewPointRef.current = null
    clearMaskCanvas()
  }, [clearMaskCanvas, currentLabel])

  const startEditing = useCallback(
    (annotation: RectangleAnnotation) => {
      setMode('edit')
      setVisible(true)
      setHiddenState(false)
      setCurrentTool('brush')
      polygonPointsRef.current = []
      polygonPreviewPointRef.current = null
      clearMaskCanvas()
      setMaskPoints(annotation.points)
    },
    [clearMaskCanvas, setMaskPoints],
  )

  const cancel = useCallback(() => {
    mouseDownRef.current = false
    latestPointRef.current = null
    polygonPointsRef.current = []
    polygonPreviewPointRef.current = null
    setMode(null)
    setVisible(false)
    clearMaskCanvas()
  }, [clearMaskCanvas])

  function getFullAlpha() {
    const canvas = ensureMaskCanvas()
    const context = getCanvasContext(canvas)
    if (!canvas || !context) return null

    const imageData = context.getImageData(0, 0, canvas.width, canvas.height).data
    const alpha = new Uint8ClampedArray(canvas.width * canvas.height)
    for (let index = 0; index < alpha.length; index += 1) {
      alpha[index] = (imageData[index * 4 + 3] ?? 0) > 0 ? 255 : 0
    }
    return alpha
  }

  function updateBlockedTools() {
    const alpha = getFullAlpha()
    const isEmpty = !alpha || !alpha.some((value) => value > 0)

    setBlockedTools({
      eraser: isEmpty,
      'polygon-minus': isEmpty,
    })

    if (isEmpty && (currentTool === 'eraser' || currentTool === 'polygon-minus')) {
      setCurrentTool('brush')
    }
  }

  function finish() {
    const canvas = ensureMaskCanvas()
    if (currentTool.startsWith('polygon-') && polygonPointsRef.current.length > 0) {
      drawPolygonToMask()
    }
    const alpha = getFullAlpha()
    if (!canvas || !alpha) return null

    const points = fullAlphaToMaskPoints(alpha, canvas.width, canvas.height)
    cancel()
    return { mode, points }
  }

  function drawPolygonToMask() {
    if (hidden || polygonPointsRef.current.length < minPolygonPoints) return

    const canvas = ensureMaskCanvas()
    const context = getCanvasContext(canvas)
    if (!canvas || !context) return

    context.save()
    context.fillStyle = '#000'
    context.globalCompositeOperation =
      currentTool === 'polygon-minus' ? 'destination-out' : 'source-over'
    context.beginPath()
    const [firstPoint, ...restPoints] = polygonPointsRef.current
    if (firstPoint) {
      context.moveTo(firstPoint.x, firstPoint.y)
      for (const point of restPoints) {
        context.lineTo(point.x, point.y)
      }
      context.closePath()
      context.fill()
    }
    context.restore()

    // 多边形增减提交到离屏 mask 后，清空预览点，保持下一次多边形绘制干净。
    polygonPointsRef.current = []
    polygonPreviewPointRef.current = null
    updateBlockedTools()
    render()
  }

  function drawBrushStamp(point: CanvasPoint, previousPoint: CanvasPoint | null) {
    const canvas = ensureMaskCanvas()
    const context = getCanvasContext(canvas)
    if (!canvas || !context || hidden) return

    const size = Math.max(1, brushSize)
    context.save()
    context.fillStyle = '#000'
    context.strokeStyle = '#000'
    context.lineWidth = size
    context.lineCap = brushForm === 'circle' ? 'round' : 'square'
    context.globalCompositeOperation =
      currentTool === 'eraser' ? 'destination-out' : 'source-over'

    if (brushForm === 'circle') {
      context.beginPath()
      context.arc(point.x, point.y, size / 2, 0, Math.PI * 2)
      context.fill()
    } else {
      context.fillRect(point.x - size / 2, point.y - size / 2, size, size)
    }

    if (previousPoint) {
      context.beginPath()
      context.moveTo(previousPoint.x, previousPoint.y)
      context.lineTo(point.x, point.y)
      context.stroke()
    }

    context.restore()
    updateBlockedTools()
    render()
  }

  function clampPoint(point: CanvasPoint): CanvasPoint {
    return {
      x: clamp(point.x, 0, imageSize.width),
      y: clamp(point.y, 0, imageSize.height),
    }
  }

  function handlePointerDown(point: CanvasPoint, button = 0) {
    if (!visible || hidden || button !== 0) return

    const clampedPoint = clampPoint(point)
    if (currentTool.startsWith('polygon-')) {
      polygonPointsRef.current = [...polygonPointsRef.current, clampedPoint]
      polygonPreviewPointRef.current = clampedPoint
      render()
      return
    }

    mouseDownRef.current = true
    latestPointRef.current = clampedPoint
    drawBrushStamp(clampedPoint, null)
  }

  function handlePointerMove(point: CanvasPoint) {
    if (!visible) return

    const clampedPoint = clampPoint(point)
    if (currentTool.startsWith('polygon-')) {
      polygonPreviewPointRef.current = clampedPoint
      render()
      return
    }

    if (mouseDownRef.current) {
      drawBrushStamp(clampedPoint, latestPointRef.current)
      latestPointRef.current = clampedPoint
    }
  }

  function handlePointerUp() {
    mouseDownRef.current = false
    latestPointRef.current = null
  }

  function setBrushSize(size: number) {
    setBrushSizeState(Math.max(1, Math.trunc(size)))
  }

  function setBrushForm(form: MaskBrushForm) {
    setBrushFormState(form)
  }

  function setTool(tool: MaskBrushTool) {
    if (
      (tool === 'eraser' && blockedTools.eraser) ||
      (tool === 'polygon-minus' && blockedTools['polygon-minus'])
    ) {
      return
    }

    if (currentTool.startsWith('polygon-') && polygonPointsRef.current.length > 0) {
      drawPolygonToMask()
    }
    setCurrentTool(tool)
  }

  function setHidden(value: boolean) {
    setHiddenState(value)
  }

  return {
    blockedTools,
    brushForm,
    brushSize,
    cancel,
    canvasRef,
    currentTool,
    drawPolygonToMask,
    finish,
    handlePointerDown,
    handlePointerMove,
    handlePointerUp,
    hidden,
    mode,
    polygonCanFinish: polygonPointsRef.current.length >= minPolygonPoints,
    removeUnderlyingPixels,
    render,
    setBrushForm,
    setBrushSize,
    setCurrentTool: setTool,
    setHidden,
    setRemoveUnderlyingPixels,
    startDrawing,
    startEditing,
    visible,
  }
}
