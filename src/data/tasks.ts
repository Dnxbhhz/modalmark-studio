import {
  Activity,
  Box,
  Image,
  Video,
  type LucideIcon,
} from 'lucide-react'

export type TaskKind = 'image' | 'video' | 'series' | 'pointcloud'

export type TaskLabel = {
  color: string
  id: string
  name: string
}

export type DemoTask = {
  id: string
  title: string
  type: string
  kind: TaskKind
  description: string
  stats: string
  meta: string
  tools: string[]
  icon: LucideIcon
  accent: string
  bg: string
  files?: File[]
  labels?: TaskLabel[]
  source: 'demo' | 'upload'
}

export const demoTasks: DemoTask[] = [
  {
    id: 'street-image-detection',
    title: '柠檬图片目标标注',
    type: '2D 图片',
    kind: 'image',
    description: '使用 6 张水果图片标注柠檬目标及其表面缺陷。',
    stats: '6 images',
    meta: '2 labels',
    tools: ['BBox', 'Polygon', 'Mask'],
    labels: [
      { color: '#38bdf8', id: 'lemon', name: 'Lemon' },
      { color: '#fb7185', id: 'defect', name: 'Defect' },
    ],
    icon: Image,
    accent: 'text-sky-500',
    bg: 'bg-sky-500/10',
    source: 'demo',
  },
  {
    id: 'traffic-video-keyframes',
    title: '车辆视频轨迹标注',
    type: '2D 视频',
    kind: 'video',
    description: '使用车辆行驶视频进行逐帧形状、关键帧和轨迹标注。',
    stats: '1 MP4 video',
    meta: 'Cars dataset',
    tools: ['Shape', 'Track', 'Keyframe'],
    icon: Video,
    accent: 'text-rose-500',
    bg: 'bg-rose-500/10',
    source: 'demo',
  },
  {
    id: 'equipment-series-events',
    title: '设备时序异常片段',
    type: '时序数据',
    kind: 'series',
    description: '面向多通道信号曲线，支持区间选择、事件标注和游标检查。',
    stats: '15 records',
    meta: '2 ranges',
    tools: ['Range', 'Zoom', 'Export'],
    icon: Activity,
    accent: 'text-emerald-500',
    bg: 'bg-emerald-500/10',
    source: 'demo',
  },
  {
    id: 'autonomous-pointcloud-boxes',
    title: '自动驾驶点云框选',
    type: '3D 点云',
    kind: 'pointcloud',
    description: '用于展示点云视图、三维框、视角切换和对象属性面板。',
    stats: '10 PCD frames',
    meta: '121k points/frame',
    tools: ['Cuboid', 'Track', 'Segmentation'],
    icon: Box,
    accent: 'text-amber-500',
    bg: 'bg-amber-500/10',
    source: 'demo',
  },
]

export function getDemoTask(taskId: string) {
  return demoTasks.find((task) => task.id === taskId)
}
