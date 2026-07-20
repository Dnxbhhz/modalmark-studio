import {
  ArrowHelper,
  BoxGeometry,
  Color,
  EdgesGeometry,
  Euler,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  SphereGeometry,
  Vector3,
} from 'three'
import type { Cuboid3d } from '../types'

export const DEFAULT_CUBOID_SIZE = 1
export const MIN_CUBOID_SIZE = 0.1

type CuboidGroupOptions = {
  editable?: boolean
  overlay?: boolean
}

export function cloneCuboid(cuboid: Cuboid3d): Cuboid3d {
  return {
    center: { ...cuboid.center },
    rotation: { ...cuboid.rotation },
    size: { ...cuboid.size },
  }
}

/**
 * 创建可拾取的立方体组。
 * 半透明面负责射线拾取，边框和方向箭头负责表达几何与朝向。
 */
export function createCuboidGroup(
  cuboid: Cuboid3d,
  color: string,
  selected: boolean,
  options: CuboidGroupOptions = {},
) {
  const editable = options.editable ?? selected
  const overlay = options.overlay ?? false
  const group = new Group()
  const geometry = new BoxGeometry(
    cuboid.size.width,
    cuboid.size.height,
    cuboid.size.depth,
  )
  const mesh = new Mesh(
    geometry,
    new MeshBasicMaterial({
      color,
      depthTest: !overlay,
      depthWrite: !overlay,
      opacity: selected ? (overlay ? 0.4 : 0.18) : 0.06,
      transparent: true,
    }),
  )
  mesh.userData.kind = 'cuboid-face'
  mesh.renderOrder = overlay ? 10 : 0

  const edges = new LineSegments(
    new EdgesGeometry(geometry),
    new LineBasicMaterial({
      color: selected ? '#ffcc00' : color,
      depthTest: !overlay,
      depthWrite: !overlay,
    }),
  )
  edges.renderOrder = overlay ? 11 : 0
  const arrow = new ArrowHelper(
    new Vector3(1, 0, 0),
    new Vector3(cuboid.size.width / 2, 0, 0),
    Math.max(cuboid.size.width * 0.35, 0.5),
    new Color(selected ? '#ffcc00' : color),
  )
  if (overlay) {
    // 三视图方向箭头也作为编辑覆盖层，避免其线段和箭头被密集点云截断。
    arrow.line.material.depthTest = false
    arrow.line.material.depthWrite = false
    arrow.cone.material.depthTest = false
    arrow.cone.material.depthWrite = false
    arrow.line.renderOrder = 11
    arrow.cone.renderOrder = 11
  }

  group.position.set(cuboid.center.x, cuboid.center.y, cuboid.center.z)
  group.rotation.copy(
    new Euler(cuboid.rotation.x, cuboid.rotation.y, cuboid.rotation.z, 'XYZ'),
  )
  group.userData.kind = 'cuboid'
  group.add(mesh, edges, arrow)

  if (editable) addEditHandles(group, cuboid, overlay)
  return group
}

const ROTATION_HANDLE_FACTOR = 0.75

/** 参考项目使用八个角点缩放，以及两个分别服务于正交视图的旋转点。 */
function addEditHandles(group: Group, cuboid: Cuboid3d, overlay: boolean) {
  // 使用单位球体，渲染时再换算为固定屏幕像素半径。
  const handleGeometry = new SphereGeometry(1, 12, 12)
  const handleMaterial = new MeshBasicMaterial({
    color: '#ffffff',
    depthTest: !overlay,
    depthWrite: !overlay,
  })
  const halfWidth = cuboid.size.width / 2
  const halfHeight = cuboid.size.height / 2
  const halfDepth = cuboid.size.depth / 2

  ;[-halfWidth, halfWidth].forEach((x) => {
    ;[-halfHeight, halfHeight].forEach((y) => {
      ;[-halfDepth, halfDepth].forEach((z) => {
        const handle = new Mesh(handleGeometry.clone(), handleMaterial.clone())
        handle.position.set(x, y, z)
        handle.renderOrder = overlay ? 12 : 0
        handle.userData.kind = 'cuboid-resize-handle'
        group.add(handle)
      })
    })
  })

  const rotationMaterial = new MeshBasicMaterial({
    color: '#33b864',
    depthTest: !overlay,
    depthWrite: !overlay,
  })
  ;[
    {
      position: new Vector3(0, cuboid.size.height * ROTATION_HANDLE_FACTOR, 0),
      views: ['top'],
    },
    {
      position: new Vector3(0, 0, cuboid.size.depth * ROTATION_HANDLE_FACTOR),
      views: ['front', 'side'],
    },
  ].forEach(({ position, views }) => {
    const handle = new Mesh(handleGeometry.clone(), rotationMaterial.clone())
    handle.position.copy(position)
    handle.renderOrder = overlay ? 12 : 0
    handle.userData = { kind: 'cuboid-rotation-handle', views }
    group.add(handle)
  })
}

/** 递归释放立方体及辅助点创建的几何和材质。 */
export function disposeObject(root: Object3D) {
  root.traverse((object) => {
    if (!(object instanceof Mesh || object instanceof LineSegments)) return
    object.geometry.dispose()
    const materials = Array.isArray(object.material)
      ? object.material
      : [object.material]
    materials.forEach((material) => material.dispose())
  })
}
