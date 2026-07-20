import { useEffect, useRef, useState } from 'react'
import CameraControls from 'camera-controls'
import {
  AmbientLight,
  Box3,
  Clock,
  Color,
  GridHelper,
  MathUtils,
  OrthographicCamera,
  PerspectiveCamera,
  Points,
  PointsMaterial,
  Raycaster,
  Scene,
  Sphere,
  Vector2,
  Vector3,
  WebGLRenderer,
  type Group,
  type Object3D,
} from 'three'
import { PCDLoader } from 'three/examples/jsm/loaders/PCDLoader.js'
import * as THREE from 'three'
import {
  createCuboidGroup,
  DEFAULT_CUBOID_SIZE,
  disposeObject,
} from '../utils/cuboid-utils'
import {
  fitOrthographicViews,
  type OrthoViewState,
  type OrthoViewType,
} from '../utils/orthographic-views'
import { OrthographicViewPanel } from './orthographic-view-panel'
import { PointCloudDisplayControl } from './point-cloud-display-control'
import {
  applyClusterPointCloudColor,
  applyHeightPointCloudColor,
  applyPointCloudColorArray,
  applyPointCloudImageTexture,
  applySolidPointCloudColor,
  getPointCloudImageCameraView,
  type PointCloudDisplayMode,
} from '../utils/point-cloud-display'
import { getPointCloudClusters } from '../services/point-cloud-clustering'
import { PointCloudLassoOverlay } from './point-cloud-lasso-overlay'
import {
  applyPointCloudSegmentations,
  capturePointCloudBaseColors,
  EMPTY_LASSO_STATE,
  getPointIndicesInPolygon,
  getPointerPoint,
  getSegmentationIdAtPointer,
  isNearLassoFinishPoint,
  type LassoState,
  type SegmentationMode,
  type SegmentationView,
} from '../utils/point-cloud-segmentation'
import {
  beginOrthoCuboidDrag,
  getOrthoCuboidHit,
  updateOrthoCuboidDrag,
  type OrthoCuboidDrag,
} from '../utils/orthographic-cuboid-edit'
import type {
  Cuboid3d,
  CuboidAnnotation,
  PointCloudSegmentationAnnotation,
  ThreeDTool,
} from '../types'
import type { PointCloudTextureCalibration } from '../data/point-cloud-frames'
import type { TaskLabel } from '@/data/tasks'

CameraControls.install({ THREE })

type PointCloudCanvasProps = {
  activeTool: ThreeDTool
  annotations: CuboidAnnotation[]
  currentLabel: TaskLabel
  filename: string
  highlightedAnnotationIds: string[]
  onCreateAnnotation: (cuboid: Cuboid3d) => void
  onCreateSegmentation: (pointIndices: number[]) => void
  onEraseSegmentation: (pointIndices: number[]) => void
  onSelectAnnotation: (id: string) => void
  onToolChange: (tool: ThreeDTool) => void
  onUpdateAnnotation: (id: string, cuboid: Cuboid3d) => void
  selectedAnnotationId: string
  selectedSegmentationId: string
  segmentations: PointCloudSegmentationAnnotation[]
  src: string
  textureCalibration?: PointCloudTextureCalibration
  textureImageSrc?: string
}

type PointCloudScene = {
  camera: PerspectiveCamera
  controls: CameraControls
  grid: GridHelper
  orthoViews: Map<OrthoViewType, OrthoViewState>
  renderer: WebGLRenderer
  scene: Scene
}

type CuboidViewGroups = {
  orthographic: Record<OrthoViewType, Group>
  perspective: Group
}

type PointerIntent = {
  clientX: number
  clientY: number
  id?: string
  moved: boolean
}

const raycaster = new Raycaster()
const CONTROL_POINT_SIZE_PX = 5
const ROTATION_POINT_SCALE_FACTOR = 1.35

/** 释放切帧后不再使用的 GPU 资源，防止连续浏览时显存增长。 */
function disposePointCloud(points: Points | null) {
  if (!points) return
  points.geometry.dispose()
  const materials = Array.isArray(points.material)
    ? points.material
    : [points.material]
  materials.forEach((material) => material.dispose())
}

/** 三视图点云共享几何，仅释放各视图自己的材质，几何由透视点云统一释放。 */
function disposePointCloudView(points: Points | null) {
  if (!points) return
  const materials = Array.isArray(points.material)
    ? points.material
    : [points.material]
  materials.forEach((material) => material.dispose())
}

/** 为正交场景创建独立点云实例；共享 BufferGeometry 可同步颜色且避免四倍内存。 */
function createPointCloudView(points: Points) {
  const viewPoints = new Points(
    points.geometry,
    new PointsMaterial({
      color: '#ffffff',
      size: 0.5,
      sizeAttenuation: true,
      vertexColors: true,
    }),
  )
  viewPoints.position.copy(points.position)
  viewPoints.quaternion.copy(points.quaternion)
  viewPoints.scale.copy(points.scale)
  return viewPoints
}

/** 按点云包围球调整相机，确保不同尺寸的 PCD 首次加载时完整可见。 */
function fitPointCloud(sceneState: PointCloudScene, points: Points) {
  const bounds = new Box3().setFromObject(points)
  const sphere = bounds.getBoundingSphere(new Sphere())
  if (!Number.isFinite(sphere.radius) || sphere.radius <= 0) return bounds

  const distance = Math.max(sphere.radius * 2.2, 10)
  void sceneState.controls.setLookAt(
    sphere.center.x + distance * 0.72,
    sphere.center.y - distance,
    sphere.center.z + distance * 0.55,
    sphere.center.x,
    sphere.center.y,
    sphere.center.z,
    false,
  )
  return bounds
}

/** 使用相机标定重建照片视角，参数与参照工作台保持一致。 */
function focusImageCameraView(
  sceneState: PointCloudScene,
  calibration: PointCloudTextureCalibration,
) {
  const imageView = getPointCloudImageCameraView(calibration)
  const [positionX, positionY, positionZ] = imageView.position
  const [targetX, targetY, targetZ] = imageView.target
  const [upX, upY, upZ] = imageView.up
  const direction = new Vector3(
    targetX - positionX,
    targetY - positionY,
    targetZ - positionZ,
  ).normalize()
  const pulledBackPosition = new Vector3(
    positionX,
    positionY,
    positionZ,
  ).addScaledVector(direction, -18)

  sceneState.camera.up.set(upX, upY, upZ)
  if (imageView.fov) {
    sceneState.camera.fov = Math.min(imageView.fov * 1.9, 82)
  }
  sceneState.camera.near = 0.1
  sceneState.camera.far = 1000
  sceneState.camera.updateProjectionMatrix()
  void sceneState.controls.setLookAt(
    pulledBackPosition.x,
    pulledBackPosition.y,
    pulledBackPosition.z,
    targetX,
    targetY,
    targetZ,
    false,
  )
  sceneState.controls.update(0)
}

function getPointerNdc(
  event: { clientX: number; clientY: number },
  renderer: WebGLRenderer,
) {
  const rect = renderer.domElement.getBoundingClientRect()
  return new Vector2(
    ((event.clientX - rect.left) / rect.width) * 2 - 1,
    -((event.clientY - rect.top) / rect.height) * 2 + 1,
  )
}

/** 与 CVAT 一致，Cuboid 创建点只取透视相机射线实际命中的点云表面。 */
function getCuboidPlacementPoint(
  event: PointerEvent,
  sceneState: PointCloudScene,
  points: Points | null,
) {
  raycaster.setFromCamera(
    getPointerNdc(event, sceneState.renderer),
    sceneState.camera,
  )
  // CVAT 使用 Raycaster 默认点阈值拾取点云表面，返回值保留真实深度。
  raycaster.params.Points.threshold = 1
  const pointCloudHit = points
    ? raycaster.intersectObject(points, false)[0]?.point
    : undefined
  return pointCloudHit?.clone() ?? null
}

function findCuboidGroup(object: Object3D | null): Group | null {
  let current = object
  while (current) {
    if (current.userData.kind === 'cuboid') return current as Group
    current = current.parent
  }
  return null
}

/** 正交场景只负责调整编辑点的屏幕尺寸，不再切换共享场景对象的可见性。 */
function prepareOrthographicScene(view: OrthoViewState) {
  const worldPerPixel =
    (view.camera.top - view.camera.bottom) /
    Math.max(view.camera.zoom * view.container.clientHeight, 1)

  view.scene.traverse((object) => {
    const kind = object.userData.kind
    if (kind !== 'cuboid-resize-handle' && kind !== 'cuboid-rotation-handle')
      return

    const allowedViews = object.userData.views as string[] | undefined
    object.visible =
      kind !== 'cuboid-rotation-handle' ||
      Boolean(allowedViews?.includes(view.type))
    if (object.visible) {
      const pixelSize =
        kind === 'cuboid-rotation-handle'
          ? CONTROL_POINT_SIZE_PX * ROTATION_POINT_SCALE_FACTOR
          : CONTROL_POINT_SIZE_PX
      const worldRadius = worldPerPixel * pixelSize
      object.parent?.updateWorldMatrix(true, false)
      const parentScale =
        object.parent?.getWorldScale(new Vector3()) ?? new Vector3(1, 1, 1)

      // 编辑预览会缩放整个 Cuboid 组；反向抵消父级缩放，让控制点始终保持固定像素半径。
      object.scale.set(
        worldRadius / Math.max(Math.abs(parentScale.x), Number.EPSILON),
        worldRadius / Math.max(Math.abs(parentScale.y), Number.EPSILON),
        worldRadius / Math.max(Math.abs(parentScale.z), Number.EPSILON),
      )
    }
  })
}

/** 从四个独立场景移除同一标注的视图实例，并成组释放 GPU 资源。 */
function disposeCuboidViewGroups(
  sceneState: PointCloudScene,
  groups: CuboidViewGroups,
) {
  sceneState.scene.remove(groups.perspective)
  disposeObject(groups.perspective)
  sceneState.orthoViews.forEach((view) => {
    const group = groups.orthographic[view.type]
    view.scene.remove(group)
    disposeObject(group)
  })
}

/** 正交拖拽过程中同步四个视图实例，提交状态前也不会出现视图间跳变。 */
function syncCuboidViewGroups(
  groups: CuboidViewGroups,
  original: Cuboid3d,
  next: Cuboid3d,
) {
  const allGroups = [groups.perspective, ...Object.values(groups.orthographic)]
  allGroups.forEach((group) => {
    group.position.set(next.center.x, next.center.y, next.center.z)
    group.rotation.set(next.rotation.x, next.rotation.y, next.rotation.z, 'XYZ')
    group.scale.set(
      next.size.width / original.size.width,
      next.size.height / original.size.height,
      next.size.depth / original.size.depth,
    )
  })
}

export function PointCloudCanvas({
  activeTool,
  annotations,
  currentLabel,
  filename,
  highlightedAnnotationIds,
  onCreateAnnotation,
  onCreateSegmentation,
  onEraseSegmentation,
  onSelectAnnotation,
  onToolChange,
  onUpdateAnnotation,
  selectedAnnotationId,
  selectedSegmentationId,
  segmentations,
  src,
  textureCalibration,
  textureImageSrc,
}: PointCloudCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const topContainerRef = useRef<HTMLDivElement>(null)
  const sideContainerRef = useRef<HTMLDivElement>(null)
  const frontContainerRef = useRef<HTMLDivElement>(null)
  const sceneStateRef = useRef<PointCloudScene | null>(null)
  const pointsRef = useRef<Points | null>(null)
  const basePointColorsRef = useRef<Float32Array | null>(null)
  const pointBoundsRef = useRef<Box3 | null>(null)
  const selectedCuboidRef = useRef<Cuboid3d | null>(null)
  const selectedAnnotationIdRef = useRef(selectedAnnotationId)
  const orthoZoomMemoryRef = useRef(
    new Map<string, Partial<Record<OrthoViewType, number>>>(),
  )
  const cuboidGroupsRef = useRef(new Map<string, CuboidViewGroups>())
  const previewRef = useRef<Group | null>(null)
  const pointerIntentRef = useRef<PointerIntent | null>(null)
  const orthoDragRef = useRef<OrthoCuboidDrag | null>(null)
  const lassoRef = useRef<LassoState>(EMPTY_LASSO_STATE)
  const displayRequestRef = useRef(0)
  const segmentationsRef = useRef(segmentations)
  const selectedSegmentationIdRef = useRef(selectedSegmentationId)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [pointCount, setPointCount] = useState(0)
  const [pointCloudVersion, setPointCloudVersion] = useState(0)
  const [lasso, setLasso] = useState<LassoState>(EMPTY_LASSO_STATE)
  const [displayMode, setDisplayMode] = useState<PointCloudDisplayMode>('solid')
  const [displayMessage, setDisplayMessage] = useState('')

  useEffect(() => {
    selectedAnnotationIdRef.current = selectedAnnotationId
  }, [selectedAnnotationId])

  useEffect(() => {
    segmentationsRef.current = segmentations
    selectedSegmentationIdRef.current = selectedSegmentationId
  }, [segmentations, selectedSegmentationId])

  // 场景只初始化一次；PCD、cuboid 和交互由独立 effect 管理。
  useEffect(() => {
    const container = containerRef.current
    const orthoContainers = {
      front: frontContainerRef.current,
      side: sideContainerRef.current,
      top: topContainerRef.current,
    }
    if (
      !container ||
      !orthoContainers.front ||
      !orthoContainers.side ||
      !orthoContainers.top
    )
      return
    const resolvedOrthoContainers: Record<OrthoViewType, HTMLDivElement> = {
      front: orthoContainers.front,
      side: orthoContainers.side,
      top: orthoContainers.top,
    }

    const scene = new Scene()
    scene.background = new Color('#08111f')
    scene.add(new AmbientLight('#ffffff', 1.8))

    // 激光雷达使用 Z-up 坐标系，与参考项目保持一致。
    const camera = new PerspectiveCamera(50, 1, 0.01, 10_000)
    camera.up.set(0, 0, 1)

    const renderer = new WebGLRenderer({ antialias: true })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.domElement.className = 'block size-full'
    renderer.domElement.style.touchAction = 'none'
    container.appendChild(renderer.domElement)

    const controls = new CameraControls(camera, renderer.domElement)
    controls.mouseButtons.left = CameraControls.ACTION.ROTATE
    controls.mouseButtons.right = CameraControls.ACTION.TRUCK
    controls.mouseButtons.wheel = CameraControls.ACTION.DOLLY
    // 与参照工作台保持一致：限制穿入点云或缩放至过远的位置。
    controls.minDistance = 0.3
    controls.maxDistance = 100
    controls.touches.one = CameraControls.ACTION.TOUCH_ROTATE
    controls.touches.two = CameraControls.ACTION.TOUCH_DOLLY_TRUCK
    controls.touches.three = CameraControls.ACTION.TOUCH_TRUCK

    const grid = new GridHelper(200, 40, '#334155', '#1e293b')
    grid.rotation.x = MathUtils.degToRad(90)
    grid.position.z = -2
    scene.add(grid)

    const orthoViews = new Map<OrthoViewType, OrthoViewState>()
    Object.entries(resolvedOrthoContainers).forEach(([type, viewContainer]) => {
      const orthoScene = new Scene()
      orthoScene.background = new Color('#08111f')
      orthoScene.add(new AmbientLight('#ffffff', 1.8))
      const orthoRenderer = new WebGLRenderer({ antialias: true })
      orthoRenderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
      orthoRenderer.domElement.className = 'block size-full'
      viewContainer.appendChild(orthoRenderer.domElement)
      orthoViews.set(type as OrthoViewType, {
        camera: new OrthographicCamera(-10, 10, 10, -10, 0.01, 10_000),
        container: viewContainer,
        points: null,
        renderer: orthoRenderer,
        scene: orthoScene,
        type: type as OrthoViewType,
      })
    })

    const sceneState = {
      camera,
      controls,
      grid,
      orthoViews,
      renderer,
      scene,
    }
    sceneStateRef.current = sceneState

    const resizeObserver = new ResizeObserver(() => {
      const { height, width } = container.getBoundingClientRect()
      if (width <= 0 || height <= 0) return
      renderer.setSize(width, height, false)
      camera.aspect = width / height
      camera.updateProjectionMatrix()
      fitOrthographicViews(
        sceneState.orthoViews,
        pointBoundsRef.current,
        selectedCuboidRef.current,
        selectedAnnotationIdRef.current
          ? orthoZoomMemoryRef.current.get(selectedAnnotationIdRef.current)
          : undefined,
      )
    })
    resizeObserver.observe(container)
    Object.values(resolvedOrthoContainers).forEach((viewContainer) =>
      resizeObserver.observe(viewContainer),
    )

    const wheelHandlers = new Map<OrthoViewType, (event: WheelEvent) => void>()
    orthoViews.forEach((view) => {
      const handleWheel = (event: WheelEvent) => {
        event.preventDefault()
        view.camera.zoom = MathUtils.clamp(
          view.camera.zoom * Math.exp(-event.deltaY * 0.001),
          0.01,
          20,
        )
        view.camera.updateProjectionMatrix()
        const selectedId = selectedAnnotationIdRef.current
        if (selectedId) {
          orthoZoomMemoryRef.current.set(selectedId, {
            ...orthoZoomMemoryRef.current.get(selectedId),
            [view.type]: view.camera.zoom,
          })
        }
      }
      wheelHandlers.set(view.type, handleWheel)
      view.renderer.domElement.addEventListener('wheel', handleWheel, {
        passive: false,
      })
    })

    const clock = new Clock()
    let animationFrameId = 0
    const render = () => {
      controls.update(clock.getDelta())
      renderer.render(scene, camera)
      orthoViews.forEach((view) => {
        prepareOrthographicScene(view)
        view.renderer.render(view.scene, view.camera)
      })
      animationFrameId = window.requestAnimationFrame(render)
    }
    render()

    return () => {
      window.cancelAnimationFrame(animationFrameId)
      resizeObserver.disconnect()
      controls.dispose()
      orthoViews.forEach((view) => {
        const wheelHandler = wheelHandlers.get(view.type)
        if (wheelHandler) {
          view.renderer.domElement.removeEventListener('wheel', wheelHandler)
        }
        view.scene.remove(...view.scene.children)
        disposePointCloudView(view.points)
        view.points = null
        view.renderer.dispose()
        view.renderer.domElement.remove()
      })
      disposePointCloud(pointsRef.current)
      pointsRef.current = null
      renderer.dispose()
      renderer.domElement.remove()
      sceneStateRef.current = null
    }
  }, [])

  useEffect(() => {
    const sceneState = sceneStateRef.current
    if (!sceneState || !src) return
    const abortController = new AbortController()
    setLoading(true)
    setError('')

    async function loadPointCloud() {
      try {
        const response = await fetch(src, { signal: abortController.signal })
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        const buffer = await response.arrayBuffer()
        if (abortController.signal.aborted) return

        const loadedPoints = new PCDLoader().parse(buffer)
        disposePointCloudMaterial(loadedPoints)
        loadedPoints.material = new PointsMaterial({
          color: '#7dd3fc',
          size: 0.075,
          sizeAttenuation: true,
        })
        basePointColorsRef.current = null

        if (pointsRef.current) {
          sceneState.scene.remove(pointsRef.current)
          disposePointCloud(pointsRef.current)
        }
        sceneState.orthoViews.forEach((view) => {
          if (view.points) {
            view.scene.remove(view.points)
            disposePointCloudView(view.points)
          }
          view.points = createPointCloudView(loadedPoints)
          view.scene.add(view.points)
        })
        pointsRef.current = loadedPoints
        sceneState.scene.add(loadedPoints)
        setPointCount(loadedPoints.geometry.attributes.position?.count ?? 0)
        setPointCloudVersion((version) => version + 1)
        const bounds = fitPointCloud(sceneState, loadedPoints)
        if (bounds && Number.isFinite(bounds.min.z)) {
          pointBoundsRef.current = bounds
          sceneState.grid.position.z = bounds.min.z
          fitOrthographicViews(
            sceneState.orthoViews,
            bounds,
            selectedCuboidRef.current,
          )
        }
        setLoading(false)
      } catch (loadError) {
        if (abortController.signal.aborted) return
        setLoading(false)
        setError(
          loadError instanceof Error ? loadError.message : 'PCD 加载失败',
        )
      }
    }

    void loadPointCloud()
    return () => abortController.abort()
  }, [src])

  // 显示模式先生成基础点色，再把分割标签色覆盖在其上方。
  useEffect(() => {
    const points = pointsRef.current
    if (!points) return
    const requestId = ++displayRequestRef.current
    const abortController = new AbortController()
    basePointColorsRef.current = null

    async function refreshDisplay() {
      try {
        setDisplayMessage('')
        if (displayMode === 'height') {
          applyHeightPointCloudColor(points!)
        } else if (displayMode === 'texture') {
          if (!textureImageSrc || !textureCalibration) {
            applySolidPointCloudColor(points!)
            setDisplayMessage('当前帧没有纹理数据')
          } else {
            const sceneState = sceneStateRef.current
            if (sceneState) {
              focusImageCameraView(sceneState, textureCalibration)
            }
            setDisplayMessage('映射中')
            const result = await applyPointCloudImageTexture(
              points!,
              textureImageSrc,
              textureCalibration,
            )
            if (requestId !== displayRequestRef.current) return
            applyPointCloudColorArray(points!, result.colors)
            setDisplayMessage(
              `已映射 ${result.coloredPoints.toLocaleString()}/${result.totalPoints.toLocaleString()}`,
            )
          }
        } else if (displayMode === 'cluster') {
          const position = points!.geometry.getAttribute('position')
          if (!(position.array instanceof Float32Array)) {
            throw new Error('当前点云坐标格式不支持自动聚类')
          }
          setDisplayMessage('聚类中')
          const result = await getPointCloudClusters(
            src,
            position.array,
            abortController.signal,
          )
          if (requestId !== displayRequestRef.current) return
          applyClusterPointCloudColor(points!, result.labels)
          setDisplayMessage(
            result.clusterCount > 0
              ? `已聚类 ${result.clusterCount} 个目标 · ${result.clusteredPointCount.toLocaleString()} 点`
              : '未发现聚类目标',
          )
        } else {
          applySolidPointCloudColor(points!)
        }

        if (requestId !== displayRequestRef.current) return
        const baseColors = capturePointCloudBaseColors(points!)
        basePointColorsRef.current = baseColors
        applyPointCloudSegmentations(
          points!,
          baseColors,
          segmentationsRef.current,
          selectedSegmentationIdRef.current,
        )
      } catch (displayError) {
        if (requestId !== displayRequestRef.current) return
        applySolidPointCloudColor(points!)
        const baseColors = capturePointCloudBaseColors(points!)
        basePointColorsRef.current = baseColors
        applyPointCloudSegmentations(
          points!,
          baseColors,
          segmentationsRef.current,
          selectedSegmentationIdRef.current,
        )
        setDisplayMessage(
          displayError instanceof Error
            ? displayError.message
            : '显示模式加载失败',
        )
      }
    }

    void refreshDisplay()
    return () => {
      abortController.abort()
      displayRequestRef.current += 1
    }
  }, [displayMode, pointCloudVersion, src, textureCalibration, textureImageSrc])

  // 分割状态变化时仅更新 vertex color，不重建点云几何和材质。
  useEffect(() => {
    const points = pointsRef.current
    const baseColors = basePointColorsRef.current
    if (!points || !baseColors) return
    applyPointCloudSegmentations(
      points,
      baseColors,
      segmentations,
      selectedSegmentationId,
    )
  }, [segmentations, selectedSegmentationId])

  // 每条标注分别构建透视与三视图实例，业务数据仍只以 React 状态为准。
  useEffect(() => {
    const sceneState = sceneStateRef.current
    if (!sceneState) return
    const renderedGroups = new Map<string, CuboidViewGroups>()
    selectedCuboidRef.current =
      annotations.find((item) => item.id === selectedAnnotationId)?.cuboid ??
      null

    cuboidGroupsRef.current.forEach((groups) => {
      disposeCuboidViewGroups(sceneState, groups)
    })
    cuboidGroupsRef.current.clear()

    annotations.forEach((annotation) => {
      const selected = annotation.id === selectedAnnotationId
      const perspective = createCuboidGroup(
        annotation.cuboid,
        annotation.label.color,
        selected || highlightedAnnotationIds.includes(annotation.id),
        { editable: false },
      )
      perspective.userData.annotationId = annotation.id
      sceneState.scene.add(perspective)

      const orthographic = {} as Record<OrthoViewType, Group>
      sceneState.orthoViews.forEach((view) => {
        const group = createCuboidGroup(
          annotation.cuboid,
          annotation.label.color,
          selected,
          { editable: selected, overlay: true },
        )
        group.userData.annotationId = annotation.id
        group.visible = selected
        orthographic[view.type] = group
        view.scene.add(group)
      })
      renderedGroups.set(annotation.id, { orthographic, perspective })
    })
    cuboidGroupsRef.current = renderedGroups
    fitOrthographicViews(
      sceneState.orthoViews,
      pointBoundsRef.current,
      selectedCuboidRef.current,
      selectedAnnotationId
        ? orthoZoomMemoryRef.current.get(selectedAnnotationId)
        : undefined,
    )

    return () => {
      renderedGroups.forEach((groups) => {
        disposeCuboidViewGroups(sceneState, groups)
      })
      if (cuboidGroupsRef.current === renderedGroups) {
        cuboidGroupsRef.current = new Map()
      }
    }
  }, [annotations, highlightedAnnotationIds, selectedAnnotationId])

  // 分割与擦除共用逐点套索；点击起点附近闭合后才计算点索引。
  useEffect(() => {
    const sceneState = sceneStateRef.current
    if (
      !sceneState ||
      (activeTool !== 'pointcloud' && activeTool !== 'eraser')
    ) {
      lassoRef.current = EMPTY_LASSO_STATE
      setLasso(EMPTY_LASSO_STATE)
      return
    }

    const mode: SegmentationMode = activeTool === 'eraser' ? 'erase' : 'paint'
    const views: SegmentationView[] = [
      {
        camera: sceneState.camera,
        renderer: sceneState.renderer,
        type: 'perspective',
      },
      ...[...sceneState.orthoViews.values()].map((view) => ({
        camera: view.camera,
        renderer: view.renderer,
        type: view.type,
      })),
    ]
    const cleanups: Array<() => void> = []

    const updateLasso = (nextState: LassoState) => {
      lassoRef.current = nextState
      setLasso(nextState)
    }

    views.forEach((view) => {
      const canvas = view.renderer.domElement
      const handlePointerDown = (event: PointerEvent) => {
        if (event.button !== 0) return
        event.preventDefault()
        event.stopImmediatePropagation()
        const point = getPointerPoint(view, event)
        const current = lassoRef.current

        if (current.viewType !== view.type || current.mode !== mode) {
          updateLasso({
            cursor: point,
            mode,
            points: [point],
            viewType: view.type,
          })
          return
        }

        const finishPoint = current.points.at(-1)
        if (
          finishPoint &&
          current.points.length >= 3 &&
          isNearLassoFinishPoint(point, finishPoint)
        ) {
          const points = pointsRef.current
          const pointIndices = points
            ? getPointIndicesInPolygon(points, view, current.points)
            : []
          updateLasso(EMPTY_LASSO_STATE)
          if (mode === 'erase') onEraseSegmentation(pointIndices)
          else onCreateSegmentation(pointIndices)
          return
        }

        updateLasso({
          ...current,
          cursor: point,
          points: [...current.points, point],
        })
      }
      const handlePointerMove = (event: PointerEvent) => {
        const current = lassoRef.current
        if (current.viewType !== view.type) return
        updateLasso({
          ...current,
          cursor: getPointerPoint(view, event),
        })
      }

      canvas.addEventListener('pointerdown', handlePointerDown, true)
      canvas.addEventListener('pointermove', handlePointerMove, true)
      cleanups.push(() => {
        canvas.removeEventListener('pointerdown', handlePointerDown, true)
        canvas.removeEventListener('pointermove', handlePointerMove, true)
      })
    })

    return () => {
      cleanups.forEach((cleanup) => cleanup())
      lassoRef.current = EMPTY_LASSO_STATE
      setLasso(EMPTY_LASSO_STATE)
    }
  }, [activeTool, onCreateSegmentation, onEraseSegmentation])

  // 三视图只编辑当前选中 Cuboid：内部移动、四角缩放、绿色点旋转。
  useEffect(() => {
    const sceneState = sceneStateRef.current
    if (!sceneState) return
    const cleanups: Array<() => void> = []

    sceneState.orthoViews.forEach((view) => {
      const canvas = view.renderer.domElement
      const handlePointerDown = (event: PointerEvent) => {
        if (event.button !== 0 || !selectedAnnotationId) return
        const annotation = annotations.find(
          (item) => item.id === selectedAnnotationId,
        )
        const groups = cuboidGroupsRef.current.get(selectedAnnotationId)
        const group = groups?.orthographic[view.type]
        if (!annotation || !groups || !group) return

        const hit = getOrthoCuboidHit(event, view, annotation.cuboid)
        if (!hit) return
        orthoDragRef.current = beginOrthoCuboidDrag(
          event,
          view,
          annotation.id,
          annotation.cuboid,
          group,
          hit,
        )
        canvas.setPointerCapture(event.pointerId)
        event.preventDefault()
      }
      const handlePointerMove = (event: PointerEvent) => {
        const drag = orthoDragRef.current
        if (!drag || drag.view !== view) return
        updateOrthoCuboidDrag(event, drag)
        const groups = cuboidGroupsRef.current.get(drag.id)
        if (groups) {
          syncCuboidViewGroups(groups, drag.original, drag.nextCuboid)
        }
        if (drag.mode === 'rotate') {
          // CVAT 在旋转 Cuboid 的同时让三视图相机跟随其局部轴，操作面不会在屏幕中倾斜。
          fitOrthographicViews(
            sceneState.orthoViews,
            pointBoundsRef.current,
            drag.nextCuboid,
            orthoZoomMemoryRef.current.get(drag.id),
          )
        }
        event.preventDefault()
      }
      const finishDrag = (event: PointerEvent) => {
        const drag = orthoDragRef.current
        if (!drag || drag.view !== view) return
        onUpdateAnnotation(drag.id, drag.nextCuboid)
        if (canvas.hasPointerCapture(event.pointerId)) {
          canvas.releasePointerCapture(event.pointerId)
        }
        orthoDragRef.current = null
      }

      canvas.addEventListener('pointerdown', handlePointerDown)
      canvas.addEventListener('pointermove', handlePointerMove)
      canvas.addEventListener('pointerup', finishDrag)
      canvas.addEventListener('pointercancel', finishDrag)
      cleanups.push(() => {
        canvas.removeEventListener('pointerdown', handlePointerDown)
        canvas.removeEventListener('pointermove', handlePointerMove)
        canvas.removeEventListener('pointerup', finishDrag)
        canvas.removeEventListener('pointercancel', finishDrag)
      })
    })

    return () => cleanups.forEach((cleanup) => cleanup())
  }, [annotations, onUpdateAnnotation, selectedAnnotationId])

  // 绘制工具使用跟随光标的预览盒；离开绘制模式立即释放。
  useEffect(() => {
    const sceneState = sceneStateRef.current
    if (!sceneState) return
    sceneState.controls.enabled = activeTool === 'move'

    if (previewRef.current) {
      sceneState.scene.remove(previewRef.current)
      disposeObject(previewRef.current)
      previewRef.current = null
    }
    if (activeTool !== 'cuboid') return

    const initialCenter =
      pointBoundsRef.current?.getCenter(new Vector3()) ??
      sceneState.controls.getTarget(new Vector3())
    const cuboid: Cuboid3d = {
      center: {
        x: initialCenter.x,
        y: initialCenter.y,
        z: initialCenter.z,
      },
      rotation: { x: 0, y: 0, z: 0 },
      size: {
        depth: DEFAULT_CUBOID_SIZE,
        height: DEFAULT_CUBOID_SIZE,
        width: DEFAULT_CUBOID_SIZE,
      },
    }
    const preview = createCuboidGroup(cuboid, currentLabel.color, false)
    preview.userData.kind = 'cuboid-preview'
    // 未命中点云前不展示预览，避免用虚构深度误导创建位置。
    preview.visible = false
    previewRef.current = preview
    sceneState.scene.add(preview)

    return () => {
      sceneState.scene.remove(preview)
      disposeObject(preview)
      if (previewRef.current === preview) previewRef.current = null
    }
  }, [activeTool, currentLabel])

  useEffect(() => {
    const sceneState = sceneStateRef.current
    if (!sceneState) return
    const { camera, renderer } = sceneState
    const canvas = renderer.domElement

    function getIntersections(event: PointerEvent) {
      raycaster.setFromCamera(getPointerNdc(event, renderer), camera)
      return raycaster.intersectObjects(
        [...cuboidGroupsRef.current.values()].map(
          (groups) => groups.perspective,
        ),
        true,
      )
    }

    function handlePointerDown(event: PointerEvent) {
      if (event.button !== 0) return
      pointerIntentRef.current = {
        clientX: event.clientX,
        clientY: event.clientY,
        moved: false,
      }

      if (activeTool === 'cuboid') {
        canvas.setPointerCapture(event.pointerId)
        event.preventDefault()
        event.stopImmediatePropagation()
        return
      }

      const intersection = getIntersections(event)[0]
      const group = findCuboidGroup(intersection?.object ?? null)
      const points = pointsRef.current
      const segmentationId = points
        ? getSegmentationIdAtPointer(
            points,
            {
              camera: sceneState!.camera,
              renderer: sceneState!.renderer,
              type: 'perspective',
            },
            segmentations,
            event,
          )
        : ''
      const id = segmentationId || String(group?.userData.annotationId ?? '')
      pointerIntentRef.current.id = id
    }

    function handlePointerMove(event: PointerEvent) {
      const intent = pointerIntentRef.current
      if (
        intent &&
        activeTool !== 'cuboid' &&
        Math.hypot(
          event.clientX - intent.clientX,
          event.clientY - intent.clientY,
        ) > 4
      )
        intent.moved = true

      if (activeTool === 'cuboid' && previewRef.current) {
        const point = getCuboidPlacementPoint(
          event,
          sceneState!,
          pointsRef.current,
        )
        previewRef.current.visible = Boolean(point)
        if (point) previewRef.current.position.copy(point)
      }
    }

    function handlePointerUp(event: PointerEvent) {
      const intent = pointerIntentRef.current
      let createdCuboid = false

      if (activeTool === 'cuboid' && intent) {
        const point = getCuboidPlacementPoint(
          event,
          sceneState!,
          pointsRef.current,
        )
        if (point) {
          onCreateAnnotation({
            center: { x: point.x, y: point.y, z: point.z },
            rotation: { x: 0, y: 0, z: 0 },
            size: {
              depth: DEFAULT_CUBOID_SIZE,
              height: DEFAULT_CUBOID_SIZE,
              width: DEFAULT_CUBOID_SIZE,
            },
          })
          onToolChange('move')
          createdCuboid = true
        }
      } else if (activeTool === 'move' && intent && !intent.moved) {
        onSelectAnnotation(intent.id ?? '')
      }

      if (canvas.hasPointerCapture(event.pointerId)) {
        canvas.releasePointerCapture(event.pointerId)
      }
      pointerIntentRef.current = null
      // 创建完成后父组件会切回 move；立即恢复控制器可避免 React 提交前的短暂锁死。
      sceneState!.controls.enabled = createdCuboid || activeTool === 'move'
    }

    function handlePointerCancel(event: PointerEvent) {
      if (canvas.hasPointerCapture(event.pointerId)) {
        canvas.releasePointerCapture(event.pointerId)
      }
      pointerIntentRef.current = null
      sceneState!.controls.enabled = activeTool === 'move'
    }

    canvas.addEventListener('pointerdown', handlePointerDown, true)
    canvas.addEventListener('pointermove', handlePointerMove, true)
    canvas.addEventListener('pointerup', handlePointerUp, true)
    canvas.addEventListener('pointercancel', handlePointerCancel, true)
    return () => {
      canvas.removeEventListener('pointerdown', handlePointerDown, true)
      canvas.removeEventListener('pointermove', handlePointerMove, true)
      canvas.removeEventListener('pointerup', handlePointerUp, true)
      canvas.removeEventListener('pointercancel', handlePointerCancel, true)
    }
  }, [
    activeTool,
    onCreateAnnotation,
    onSelectAnnotation,
    onToolChange,
    selectedAnnotationId,
    segmentations,
  ])

  /** 将透视相机对齐到对应三视图，同时保留当前透视缩放距离。 */
  function applyOrthographicViewToPerspective(viewType: OrthoViewType) {
    const sceneState = sceneStateRef.current
    const orthoView = sceneState?.orthoViews.get(viewType)
    if (!sceneState || !orthoView) return

    const target = selectedCuboidRef.current
      ? new Vector3(
          selectedCuboidRef.current.center.x,
          selectedCuboidRef.current.center.y,
          selectedCuboidRef.current.center.z,
        )
      : (pointBoundsRef.current?.getCenter(new Vector3()) ??
        sceneState.controls.getTarget(new Vector3()))
    const direction = orthoView.camera.getWorldDirection(new Vector3())
    const distance = MathUtils.clamp(sceneState.controls.distance, 0.3, 100)
    const position = target.clone().addScaledVector(direction, -distance)

    // 纹理视角可能修改过投影参数，切回三视图方向时恢复常规点云透视参数。
    sceneState.camera.up.copy(orthoView.camera.up)
    sceneState.camera.fov = 50
    sceneState.camera.near = 0.01
    sceneState.camera.far = 10_000
    sceneState.camera.updateProjectionMatrix()
    void sceneState.controls.setLookAt(
      position.x,
      position.y,
      position.z,
      target.x,
      target.y,
      target.z,
      false,
    )
    sceneState.controls.update(0)
  }

  return (
    <div className="flex size-full min-h-0 flex-col overflow-hidden bg-[#08111f]">
      <div className="relative min-h-0 flex-[3_1_0%]">
        <div ref={containerRef} className="absolute inset-0" />
        <PointCloudLassoOverlay
          color={currentLabel.color}
          lasso={lasso}
          viewType="perspective"
        />
        <PointCloudDisplayControl
          message={displayMessage}
          mode={displayMode}
          textureAvailable={Boolean(textureImageSrc && textureCalibration)}
          onModeChange={setDisplayMode}
        />
        <div className="pointer-events-none absolute bottom-3 left-3 max-w-[calc(100%-1.5rem)] truncate rounded bg-black/55 px-2 py-1 text-xs text-slate-200">
          透视图 · {filename}
          {!loading && !error && ` · ${pointCount.toLocaleString()} points`}
        </div>
        {loading && (
          <div className="pointer-events-none absolute inset-0 grid place-items-center text-sm text-slate-300">
            正在加载点云…
          </div>
        )}
        {error && (
          <div className="pointer-events-none absolute inset-0 grid place-items-center px-6 text-center text-sm text-red-300">
            PCD 加载失败：{error}
          </div>
        )}
      </div>

      <div className="grid min-h-32 flex-[1_1_0%] grid-cols-3 border-t border-primary/40">
        <OrthographicViewPanel
          label="俯视图"
          containerRef={topContainerRef}
          onApplyView={() => applyOrthographicViewToPerspective('top')}
          overlay={
            <PointCloudLassoOverlay
              color={currentLabel.color}
              lasso={lasso}
              viewType="top"
            />
          }
        />
        <OrthographicViewPanel
          label="侧视图"
          containerRef={sideContainerRef}
          onApplyView={() => applyOrthographicViewToPerspective('side')}
          overlay={
            <PointCloudLassoOverlay
              color={currentLabel.color}
              lasso={lasso}
              viewType="side"
            />
          }
        />
        <OrthographicViewPanel
          label="正视图"
          containerRef={frontContainerRef}
          onApplyView={() => applyOrthographicViewToPerspective('front')}
          overlay={
            <PointCloudLassoOverlay
              color={currentLabel.color}
              lasso={lasso}
              viewType="front"
            />
          }
        />
      </div>
    </div>
  )
}

/** 替换 PCDLoader 默认材质前先释放它，避免留下孤立的 GPU 资源。 */
function disposePointCloudMaterial(points: Points) {
  const materials = Array.isArray(points.material)
    ? points.material
    : [points.material]
  materials.forEach((material) => material.dispose())
}
