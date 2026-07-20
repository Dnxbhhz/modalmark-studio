import JSZip from 'jszip'
import {
  downloadAnnotationBlob,
  getAnnotationExportBaseName,
  sanitizeAnnotationArchivePath,
} from '@/components/annotation/utils/annotation-export-file'
import type {
  PointCloudFrame,
  PointCloudTextureCalibration,
} from '@/components/annotation/3d/data/point-cloud-frames'
import type {
  CuboidAnnotation,
  PointCloudSegmentationAnnotation,
} from '@/components/annotation/3d/types'
import type { TaskLabel, DemoTask } from '@/data/tasks'

export type PointCloudAnnotationExportFormat = 'modalmark' | 'openlabel'

type ExportPointCloudAnnotationOptions = {
  calibration?: PointCloudTextureCalibration
  cuboids: CuboidAnnotation[]
  format: PointCloudAnnotationExportFormat
  frames: PointCloudFrame[]
  includeResources: boolean
  labels: TaskLabel[]
  segmentations: PointCloudSegmentationAnnotation[]
  task: DemoTask
}

function eulerToQuaternion(rotation: { x: number; y: number; z: number }) {
  const halfX = rotation.x / 2
  const halfY = rotation.y / 2
  const halfZ = rotation.z / 2
  const sinX = Math.sin(halfX)
  const cosX = Math.cos(halfX)
  const sinY = Math.sin(halfY)
  const cosY = Math.cos(halfY)
  const sinZ = Math.sin(halfZ)
  const cosZ = Math.cos(halfZ)

  return {
    w: cosX * cosY * cosZ + sinX * sinY * sinZ,
    x: sinX * cosY * cosZ - cosX * sinY * sinZ,
    y: cosX * sinY * cosZ + sinX * cosY * sinZ,
    z: cosX * cosY * sinZ - sinX * sinY * cosZ,
  }
}

function collectLabels(
  labels: TaskLabel[],
  cuboids: CuboidAnnotation[],
  segmentations: PointCloudSegmentationAnnotation[],
) {
  const collected = new Map<string, TaskLabel>()
  for (const label of labels) collected.set(String(label.id), label)
  for (const annotation of [...cuboids, ...segmentations]) {
    collected.set(String(annotation.label.id), annotation.label)
  }
  return [...collected.values()]
}

function getResourcePaths(
  frames: PointCloudFrame[],
  includeResources: boolean,
) {
  return frames.map((frame, index) => {
    const pointCloudName = sanitizeAnnotationArchivePath(
      frame.filename,
      `frame-${String(index + 1).padStart(4, '0')}.pcd`,
    )
    const imageName = frame.imageFilename
      ? sanitizeAnnotationArchivePath(
          frame.imageFilename,
          `frame-${String(index + 1).padStart(4, '0')}.png`,
        )
      : undefined

    return {
      image: imageName
        ? includeResources
          ? `data/images/${imageName}`
          : imageName
        : undefined,
      pointCloud: includeResources
        ? `data/pointclouds/${pointCloudName}`
        : pointCloudName,
    }
  })
}

function getCalibrationMatrix(calibration: PointCloudTextureCalibration) {
  const rotation = calibration.lidarToCamera.rotation
  const translation = calibration.lidarToCamera.translation

  return [
    rotation[0]?.[0] ?? 1,
    rotation[0]?.[1] ?? 0,
    rotation[0]?.[2] ?? 0,
    translation[0] ?? 0,
    rotation[1]?.[0] ?? 0,
    rotation[1]?.[1] ?? 1,
    rotation[1]?.[2] ?? 0,
    translation[1] ?? 0,
    rotation[2]?.[0] ?? 0,
    rotation[2]?.[1] ?? 0,
    rotation[2]?.[2] ?? 1,
    translation[2] ?? 0,
    0,
    0,
    0,
    1,
  ]
}

function getOpenLabelCuboid(annotation: CuboidAnnotation) {
  const quaternion = eulerToQuaternion(annotation.cuboid.rotation)
  return {
    coordinate_system: 'lidar',
    name: 'cuboid',
    val: [
      annotation.cuboid.center.x,
      annotation.cuboid.center.y,
      annotation.cuboid.center.z,
      quaternion.x,
      quaternion.y,
      quaternion.z,
      quaternion.w,
      annotation.cuboid.size.width,
      annotation.cuboid.size.height,
      annotation.cuboid.size.depth,
    ],
  }
}

function createOpenLabelDocument({
  calibration,
  cuboids,
  frames,
  includeResources,
  segmentations,
  task,
}: ExportPointCloudAnnotationOptions) {
  const resourcePaths = getResourcePaths(frames, includeResources)
  const objects: Record<string, unknown> = {}
  const objectIds = new Map<string, string>()
  const frameData: Record<
    string,
    {
      frame_properties: Record<string, unknown>
      objects: Record<string, unknown>
    }
  > = {}

  function getObjectId(key: string) {
    const existingId = objectIds.get(key)
    if (existingId !== undefined) return existingId

    const objectId = String(objectIds.size)
    objectIds.set(key, objectId)
    return objectId
  }

  function ensureFrame(frame: number) {
    const frameKey = String(Math.max(frame - 1, 0))
    frameData[frameKey] ??= {
      frame_properties: {
        point_cloud_file: resourcePaths[frame - 1]?.pointCloud,
        reference_image_file: resourcePaths[frame - 1]?.image,
      },
      objects: {},
    }
    return frameData[frameKey]
  }

  for (const annotation of cuboids) {
    const objectId = getObjectId(`cuboid:${annotation.id}`)
    objects[objectId] ??= {
      name: `${annotation.objectType}_${annotation.displayIndex}`,
      type: annotation.label.name,
    }
    const objectData = annotation.outside
      ? {
          boolean: [{ name: 'outside', val: true }],
        }
      : {
          boolean: [
            { name: 'outside', val: false },
            { name: 'keyframe', val: annotation.keyframe ?? true },
          ],
          cuboid: [getOpenLabelCuboid(annotation)],
        }
    ensureFrame(annotation.frame).objects[objectId] = {
      object_data: objectData,
    }
  }

  for (const annotation of segmentations) {
    const objectId = getObjectId(`segmentation:${annotation.id}`)
    objects[objectId] = {
      name: `segmentation_${annotation.displayIndex}`,
      type: annotation.label.name,
    }
    ensureFrame(annotation.frame).objects[objectId] = {
      object_data: {
        vec: [
          {
            name: 'point_indices',
            val: annotation.pointIndices,
          },
        ],
      },
    }
  }

  return {
    openlabel: {
      coordinate_systems: {
        camera: {
          parent: 'lidar',
          pose_wrt_parent: {
            matrix4x4: calibration
              ? getCalibrationMatrix(calibration)
              : [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
          },
          type: 'sensor',
        },
        lidar: {
          parent: '',
          type: 'sensor',
        },
      },
      frame_intervals: [
        {
          frame_end: Math.max(frames.length - 1, 0),
          frame_start: 0,
        },
      ],
      frames: frameData,
      metadata: {
        name: task.title,
        schema_version: '1.0.0',
        source: 'ModalMark Studio',
      },
      objects,
      streams: {
        camera: {
          type: 'camera',
          uri: resourcePaths[0]?.image ?? '',
        },
        lidar: {
          type: 'lidar',
          uri: resourcePaths[0]?.pointCloud ?? '',
        },
      },
    },
  }
}

function createModalMarkDocument({
  calibration,
  cuboids,
  frames,
  includeResources,
  labels,
  segmentations,
  task,
}: ExportPointCloudAnnotationOptions) {
  const resourcePaths = getResourcePaths(frames, includeResources)

  return {
    annotations: {
      cuboids: cuboids.map((annotation) => ({
        ...annotation,
        cuboid: {
          center: { ...annotation.cuboid.center },
          rotation: { ...annotation.cuboid.rotation },
          size: { ...annotation.cuboid.size },
        },
      })),
      segmentations: segmentations.map((annotation) => ({
        ...annotation,
        pointIndices: [...annotation.pointIndices],
      })),
    },
    calibration,
    exportedAt: new Date().toISOString(),
    format: 'modalmark-point-cloud-annotations',
    frames: frames.map((frame, index) => ({
      frame: index + 1,
      imageFile: resourcePaths[index]?.image,
      originalImageFile: frame.imageFilename,
      originalPointCloudFile: frame.filename,
      pointCloudFile: resourcePaths[index]?.pointCloud,
    })),
    labels: collectLabels(labels, cuboids, segmentations),
    schemaVersion: '1.0.0',
    task: {
      id: task.id,
      name: task.title,
      type: 'pointcloud',
    },
  }
}

async function addResourcesToArchive(
  zip: JSZip,
  frames: PointCloudFrame[],
  calibration?: PointCloudTextureCalibration,
) {
  const resourcePaths = getResourcePaths(frames, true)

  await Promise.all(
    frames.flatMap((frame, index) => {
      const jobs = [
        fetch(frame.src).then(async (response) => {
          if (!response.ok) {
            throw new Error(`读取点云失败：${frame.filename}`)
          }
          zip.file(
            resourcePaths[index]?.pointCloud ?? `data/pointclouds/${index}.pcd`,
            await response.blob(),
          )
        }),
      ]

      if (frame.imageSrc && resourcePaths[index]?.image) {
        jobs.push(
          fetch(frame.imageSrc).then(async (response) => {
            if (!response.ok) {
              throw new Error(
                `读取参考图片失败：${frame.imageFilename ?? index + 1}`,
              )
            }
            zip.file(resourcePaths[index]!.image!, await response.blob())
          }),
        )
      }

      return jobs
    }),
  )

  if (calibration) {
    zip.file('config/calibration.json', JSON.stringify(calibration, null, 2))
  }
}

/** 导出 3D 标注；资源模式会把 PCD、参考图与标定参数一并打入 ZIP。 */
export async function exportPointCloudAnnotations(
  options: ExportPointCloudAnnotationOptions,
) {
  const document =
    options.format === 'openlabel'
      ? createOpenLabelDocument(options)
      : createModalMarkDocument(options)
  const content = JSON.stringify(document, null, 2)
  const formatName = options.format === 'openlabel' ? 'openlabel' : 'modalmark'
  const baseName = getAnnotationExportBaseName(options.task)

  if (!options.includeResources) {
    downloadAnnotationBlob(
      new Blob([content], { type: 'application/json;charset=utf-8' }),
      `${baseName}-${formatName}.json`,
    )
    return
  }

  const zip = new JSZip()
  zip.file('annotations.json', content)
  zip.file(
    'manifest.json',
    JSON.stringify(
      {
        annotationFile: 'annotations.json',
        calibrationFile: options.calibration
          ? 'config/calibration.json'
          : undefined,
        exportedAt: new Date().toISOString(),
        format: formatName,
        frameCount: options.frames.length,
        pointCloudDirectory: 'data/pointclouds/',
        referenceImageDirectory: 'data/images/',
        taskId: options.task.id,
        taskName: options.task.title,
      },
      null,
      2,
    ),
  )
  await addResourcesToArchive(zip, options.frames, options.calibration)

  const archive = await zip.generateAsync({ type: 'blob' })
  downloadAnnotationBlob(archive, `${baseName}-${formatName}.zip`)
}
