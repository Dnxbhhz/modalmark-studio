import {
  Box3,
  Euler,
  OrthographicCamera,
  Points,
  Quaternion,
  Scene,
  Vector3,
  WebGLRenderer,
} from 'three'
import type { Cuboid3d } from '../types'

export type OrthoViewType = 'front' | 'side' | 'top'

export type OrthoViewState = {
  camera: OrthographicCamera
  container: HTMLDivElement
  points: Points | null
  renderer: WebGLRenderer
  scene: Scene
  type: OrthoViewType
}

function getViewDimensions(type: OrthoViewType, bounds: Box3) {
  const size = bounds.getSize(new Vector3())
  if (type === 'top') return { height: size.y, width: size.x }
  if (type === 'side') return { height: size.z, width: size.x }
  return { height: size.z, width: size.y }
}

/** 将三视图绑定到选中 Cuboid 的局部轴，保持与 CVAT 对象视图一致。 */
export function fitOrthographicViews(
  views: Map<OrthoViewType, OrthoViewState>,
  pointBounds: Box3 | null,
  selectedCuboid: Cuboid3d | null,
  zoomMemory?: Partial<Record<OrthoViewType, number>>,
) {
  if (!pointBounds || pointBounds.isEmpty()) return

  const center = selectedCuboid
    ? new Vector3(
        selectedCuboid.center.x,
        selectedCuboid.center.y,
        selectedCuboid.center.z,
      )
    : pointBounds.getCenter(new Vector3())
  const cuboidRotation = selectedCuboid
    ? new Quaternion().setFromEuler(
        new Euler(
          selectedCuboid.rotation.x,
          selectedCuboid.rotation.y,
          selectedCuboid.rotation.z,
          'XYZ',
        ),
      )
    : new Quaternion()
  const distance = Math.max(
    pointBounds.getSize(new Vector3()).length() * 2,
    100,
  )

  views.forEach((view) => {
    const width = Math.max(view.container.clientWidth, 1)
    const height = Math.max(view.container.clientHeight, 1)
    const aspect = width / height
    const dimensions = selectedCuboid
      ? view.type === 'top'
        ? {
            height: selectedCuboid.size.height,
            width: selectedCuboid.size.width,
          }
        : view.type === 'side'
          ? {
              height: selectedCuboid.size.depth,
              width: selectedCuboid.size.width,
            }
          : {
              height: selectedCuboid.size.depth,
              width: selectedCuboid.size.height,
            }
      : getViewDimensions(view.type, pointBounds)
    const paddedWidth = Math.max(dimensions.width * 1.25, 4)
    const paddedHeight = Math.max(dimensions.height * 1.25, 4)
    const visibleHeight = Math.max(paddedHeight, paddedWidth / aspect)
    const visibleWidth = visibleHeight * aspect
    const localOffset =
      view.type === 'top'
        ? new Vector3(0, 0, distance)
        : view.type === 'side'
          ? new Vector3(0, -distance, 0)
          : new Vector3(distance, 0, 0)
    const localUp =
      view.type === 'top' ? new Vector3(0, 1, 0) : new Vector3(0, 0, 1)
    // Cuboid 局部轴同时驱动相机位置和朝上方向，使操作面在旋转过程中保持正交稳定。
    const offset = localOffset.applyQuaternion(cuboidRotation)
    const up = localUp.applyQuaternion(cuboidRotation)
    view.camera.left = -visibleWidth / 2
    view.camera.right = visibleWidth / 2
    view.camera.top = visibleHeight / 2
    view.camera.bottom = -visibleHeight / 2
    view.camera.near = 0.01
    view.camera.far = distance * 4
    view.camera.position.copy(center.clone().add(offset))
    view.camera.up.copy(up)
    view.camera.lookAt(center)
    // 与 CVAT 一致，重新聚焦对象时恢复该对象在每个三视图中的用户缩放。
    view.camera.zoom = Math.min(
      20,
      Math.max(0.01, zoomMemory?.[view.type] ?? 1),
    )
    view.camera.updateProjectionMatrix()
    view.renderer.setSize(width, height, false)
  })
}
