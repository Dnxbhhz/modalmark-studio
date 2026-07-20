import type { TaskLabel } from '@/data/tasks'

export type ThreeDTool = 'cuboid' | 'eraser' | 'move' | 'pointcloud'
export type ThreeDObjectType = 'shape' | 'track'

export type Cuboid3d = {
  center: { x: number; y: number; z: number }
  rotation: { x: number; y: number; z: number }
  size: { depth: number; height: number; width: number }
}

export type CuboidAnnotation = {
  cuboid: Cuboid3d
  displayIndex: number
  firstKeyframeFrame?: number
  frame: number
  id: string
  keyframe?: boolean
  keyframeCount?: number
  label: TaskLabel
  objectType: ThreeDObjectType
  outside?: boolean
}

export type PointCloudSegmentationAnnotation = {
  displayIndex: number
  frame: number
  id: string
  label: TaskLabel
  pointIndices: number[]
}
