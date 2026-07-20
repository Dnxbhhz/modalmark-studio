import textureCalibrationJson from '@/assets/3d/config.json'

export type PointCloudFrame = {
  filename: string
  imageFilename?: string
  imageSrc?: string
  src: string
}

export type PointCloudTextureCalibration = {
  camera: {
    imageSize: { height: number; width: number }
    projectionMatrix: number[][]
    rectificationMatrix: number[][]
  }
  lidarToCamera: {
    rotation: number[][]
    translation: number[]
  }
}

const pointCloudModules = import.meta.glob<string>('@/assets/3d/pcd/*.pcd', {
  eager: true,
  import: 'default',
  query: '?url',
})
const imageModules = import.meta.glob<string>(
  '@/assets/3d/img/*.{png,jpg,jpeg}',
  {
    eager: true,
    import: 'default',
    query: '?url',
  },
)
const imagesByStem = new Map(
  Object.entries(imageModules).map(([path, src]) => [
    path
      .split('/')
      .at(-1)
      ?.replace(/\.[^.]+$/, ''),
    {
      filename: path.split('/').at(-1) ?? 'reference-image',
      src,
    },
  ]),
)

export const pointCloudTextureCalibration =
  textureCalibrationJson as PointCloudTextureCalibration

/** 将 Vite 资源映射转成稳定的数字帧序列。 */
export const pointCloudFrames: PointCloudFrame[] = Object.entries(
  pointCloudModules,
)
  .map(([path, src]) => {
    const filename = path.split('/').at(-1) ?? path
    const image = imagesByStem.get(filename.replace(/\.[^.]+$/, ''))
    return {
      filename,
      imageFilename: image?.filename,
      imageSrc: image?.src,
      src,
    }
  })
  .sort((left, right) =>
    left.filename.localeCompare(right.filename, undefined, { numeric: true }),
  )
