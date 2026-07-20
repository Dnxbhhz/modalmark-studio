import {
  Euler,
  Plane,
  Quaternion,
  Raycaster,
  Vector2,
  Vector3,
  type Group,
} from 'three'
import { cloneCuboid, MIN_CUBOID_SIZE } from './cuboid-utils'
import type { OrthoViewState, OrthoViewType } from './orthographic-views'
import type { Cuboid3d } from '../types'

type Axis = 'x' | 'y' | 'z'

export type OrthoCuboidHit = {
  mode: 'move' | 'resize' | 'rotate'
  resizeAxes: Partial<Record<Axis, -1 | 1>>
  rotationAxis?: Axis
}

export type OrthoCuboidDrag = OrthoCuboidHit & {
  group: Group
  id: string
  nextCuboid: Cuboid3d
  original: Cuboid3d
  rotationCenter: Vector2
  rotationStart: Vector2
  translationOffset: Vector3
  view: OrthoViewState
}

const raycaster = new Raycaster()
const ROTATION_HANDLE_FACTOR = 0.75
const CUBOID_RESIZE_HANDLE_SIZE_PX = 8
const HANDLE_HIT_FACTOR = 1.5

function getPointerNdc(event: PointerEvent, view: OrthoViewState) {
  const rect = view.renderer.domElement.getBoundingClientRect()
  return new Vector2(
    ((event.clientX - rect.left) / rect.width) * 2 - 1,
    -((event.clientY - rect.top) / rect.height) * 2 + 1,
  )
}

function getPointerWorldPoint(
  event: PointerEvent,
  view: OrthoViewState,
  cuboid: Cuboid3d,
) {
  raycaster.setFromCamera(getPointerNdc(event, view), view.camera)
  const center = new Vector3(cuboid.center.x, cuboid.center.y, cuboid.center.z)
  const normal = view.camera.getWorldDirection(new Vector3())
  return (
    raycaster.ray.intersectPlane(
      new Plane().setFromNormalAndCoplanarPoint(normal, center),
      new Vector3(),
    ) ?? center
  )
}

function getCuboidQuaternion(cuboid: Cuboid3d) {
  return new Quaternion().setFromEuler(
    new Euler(cuboid.rotation.x, cuboid.rotation.y, cuboid.rotation.z, 'XYZ'),
  )
}

function worldToLocal(point: Vector3, cuboid: Cuboid3d) {
  return point
    .clone()
    .sub(new Vector3(cuboid.center.x, cuboid.center.y, cuboid.center.z))
    .applyQuaternion(getCuboidQuaternion(cuboid).invert())
}

function localToWorld(point: Vector3, cuboid: Cuboid3d) {
  return point
    .clone()
    .applyQuaternion(getCuboidQuaternion(cuboid))
    .add(new Vector3(cuboid.center.x, cuboid.center.y, cuboid.center.z))
}

function getViewMetrics(type: OrthoViewType, cuboid: Cuboid3d) {
  if (type === 'top') {
    return {
      horizontalAxis: 'x' as const,
      horizontalSize: cuboid.size.width,
      verticalAxis: 'y' as const,
      verticalSize: cuboid.size.height,
    }
  }
  if (type === 'side') {
    return {
      horizontalAxis: 'x' as const,
      horizontalSize: cuboid.size.width,
      verticalAxis: 'z' as const,
      verticalSize: cuboid.size.depth,
    }
  }
  return {
    horizontalAxis: 'y' as const,
    horizontalSize: cuboid.size.height,
    verticalAxis: 'z' as const,
    verticalSize: cuboid.size.depth,
  }
}

function getViewCoordinates(type: OrthoViewType, point: Vector3) {
  if (type === 'top') return { horizontal: point.x, vertical: point.y }
  if (type === 'side') return { horizontal: point.x, vertical: point.z }
  return { horizontal: point.y, vertical: point.z }
}

function getRotationAxis(type: OrthoViewType): Axis {
  if (type === 'top') return 'z'
  if (type === 'side') return 'y'
  return 'x'
}

/** 按参考项目的命中顺序：旋转点、四角缩放点、Cuboid 内部。 */
export function getOrthoCuboidHit(
  event: PointerEvent,
  view: OrthoViewState,
  cuboid: Cuboid3d,
): OrthoCuboidHit | null {
  const localPoint = worldToLocal(
    getPointerWorldPoint(event, view, cuboid),
    cuboid,
  )
  const pointer = getViewCoordinates(view.type, localPoint)
  const metrics = getViewMetrics(view.type, cuboid)
  const threshold =
    ((view.camera.top - view.camera.bottom) /
      Math.max(view.camera.zoom * view.container.clientHeight, 1)) *
    CUBOID_RESIZE_HANDLE_SIZE_PX

  if (
    Math.abs(pointer.horizontal) <= threshold * HANDLE_HIT_FACTOR &&
    Math.abs(
      pointer.vertical - metrics.verticalSize * ROTATION_HANDLE_FACTOR,
    ) <=
      threshold * HANDLE_HIT_FACTOR
  ) {
    return {
      mode: 'rotate',
      resizeAxes: {},
      rotationAxis: getRotationAxis(view.type),
    }
  }

  const halfHorizontal = metrics.horizontalSize / 2
  const halfVertical = metrics.verticalSize / 2
  const nearHorizontal =
    Math.abs(Math.abs(pointer.horizontal) - halfHorizontal) <=
    threshold * HANDLE_HIT_FACTOR
  const nearVertical =
    Math.abs(Math.abs(pointer.vertical) - halfVertical) <=
    threshold * HANDLE_HIT_FACTOR
  if (nearHorizontal && nearVertical) {
    return {
      mode: 'resize',
      resizeAxes: {
        [metrics.horizontalAxis]: pointer.horizontal >= 0 ? 1 : -1,
        [metrics.verticalAxis]: pointer.vertical >= 0 ? 1 : -1,
      },
    }
  }

  if (
    Math.abs(pointer.horizontal) <= halfHorizontal + threshold &&
    Math.abs(pointer.vertical) <= halfVertical + threshold
  ) {
    return { mode: 'move', resizeAxes: {} }
  }
  return null
}

function getScreenPoint(event: PointerEvent, view: OrthoViewState) {
  const rect = view.renderer.domElement.getBoundingClientRect()
  return new Vector2(event.clientX - rect.left, event.clientY - rect.top)
}

function projectCenter(cuboid: Cuboid3d, view: OrthoViewState) {
  const rect = view.renderer.domElement.getBoundingClientRect()
  const point = new Vector3(
    cuboid.center.x,
    cuboid.center.y,
    cuboid.center.z,
  ).project(view.camera)
  return new Vector2(
    (point.x + 1) * rect.width * 0.5,
    (1 - point.y) * rect.height * 0.5,
  )
}

export function beginOrthoCuboidDrag(
  event: PointerEvent,
  view: OrthoViewState,
  id: string,
  cuboid: Cuboid3d,
  group: Group,
  hit: OrthoCuboidHit,
): OrthoCuboidDrag {
  const pointer = getPointerWorldPoint(event, view, cuboid)
  return {
    ...hit,
    group,
    id,
    nextCuboid: cloneCuboid(cuboid),
    original: cloneCuboid(cuboid),
    rotationCenter: projectCenter(cuboid, view),
    rotationStart: getScreenPoint(event, view),
    translationOffset: pointer.sub(
      new Vector3(cuboid.center.x, cuboid.center.y, cuboid.center.z),
    ),
    view,
  }
}

function getSizeKey(axis: Axis) {
  if (axis === 'x') return 'width'
  if (axis === 'y') return 'height'
  return 'depth'
}

/** 更新本地预览；React 状态只在 pointerup 时提交。 */
export function updateOrthoCuboidDrag(
  event: PointerEvent,
  drag: OrthoCuboidDrag,
) {
  const next = cloneCuboid(drag.original)

  if (drag.mode === 'move') {
    const point = getPointerWorldPoint(event, drag.view, drag.original).sub(
      drag.translationOffset,
    )
    next.center = { x: point.x, y: point.y, z: point.z }
  } else if (drag.mode === 'rotate' && drag.rotationAxis) {
    const start = drag.rotationStart.clone().sub(drag.rotationCenter)
    const current = getScreenPoint(event, drag.view).sub(drag.rotationCenter)
    const cross = start.x * current.y - start.y * current.x
    const dot = start.dot(current)
    const angleDelta = -Math.atan2(cross, dot)
    const localAxis = new Vector3(
      drag.rotationAxis === 'x' ? 1 : 0,
      drag.rotationAxis === 'y' ? 1 : 0,
      drag.rotationAxis === 'z' ? 1 : 0,
    )
    // CVAT 的 Object3D.rotateX/Y/Z 绕局部轴右乘；已有旋转后操作其他面也必须保持该顺序。
    const nextQuaternion = getCuboidQuaternion(drag.original).multiply(
      new Quaternion().setFromAxisAngle(localAxis, angleDelta),
    )
    const nextEuler = new Euler().setFromQuaternion(nextQuaternion, 'XYZ')
    next.rotation = {
      x: nextEuler.x,
      y: nextEuler.y,
      z: nextEuler.z,
    }
  } else {
    const localPoint = worldToLocal(
      getPointerWorldPoint(event, drag.view, drag.original),
      drag.original,
    )
    const localCenter = new Vector3()

    Object.entries(drag.resizeAxes).forEach(([axisValue, signValue]) => {
      const axis = axisValue as Axis
      const sign = signValue as -1 | 1
      const sizeKey = getSizeKey(axis)
      const opposite = (-sign * drag.original.size[sizeKey]) / 2
      const current = localPoint[axis]
      const nextSize = Math.abs(current - opposite)
      if ((current - opposite) * sign <= 0 || nextSize < MIN_CUBOID_SIZE) return
      next.size[sizeKey] = nextSize
      localCenter[axis] = (current + opposite) / 2
    })

    const worldCenter = localToWorld(localCenter, drag.original)
    next.center = {
      x: worldCenter.x,
      y: worldCenter.y,
      z: worldCenter.z,
    }
  }

  drag.nextCuboid = next
  drag.group.position.set(next.center.x, next.center.y, next.center.z)
  drag.group.rotation.copy(
    new Euler(next.rotation.x, next.rotation.y, next.rotation.z, 'XYZ'),
  )
  drag.group.scale.set(
    next.size.width / drag.original.size.width,
    next.size.height / drag.original.size.height,
    next.size.depth / drag.original.size.depth,
  )
}
