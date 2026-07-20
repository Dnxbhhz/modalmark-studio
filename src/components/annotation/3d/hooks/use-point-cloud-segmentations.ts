import { useCallback, useMemo, useRef, useState } from 'react'
import type { PointCloudSegmentationAnnotation } from '../types'
import type { TaskLabel } from '@/data/tasks'
import { createId } from '@/lib/id'

type CreateSegmentationInput = {
  label: TaskLabel
  pointIndices: number[]
  selectedId: string
}

/** 管理逐帧点云分割；同一个点在当前帧只能属于一个分割对象。 */
export function usePointCloudSegmentations(currentFrame: number) {
  const [segmentations, setSegmentations] = useState<
    PointCloudSegmentationAnnotation[]
  >([])
  const counterRef = useRef(0)
  const frameSegmentations = useMemo(
    () =>
      segmentations.filter(
        (segmentation) => segmentation.frame === currentFrame,
      ),
    [currentFrame, segmentations],
  )

  const createSegmentation = useCallback(
    ({ label, pointIndices, selectedId }: CreateSegmentationInput) => {
      const selectedPoints = new Set(pointIndices)
      if (selectedPoints.size === 0) return ''

      const appendTarget = frameSegmentations.find(
        (segmentation) =>
          segmentation.id === selectedId &&
          String(segmentation.label.id) === String(label.id),
      )
      const nextId = appendTarget?.id ?? createId()
      if (!appendTarget) counterRef.current += 1

      setSegmentations((items) => {
        const withoutUnderlyingPoints = items
          .map((segmentation) => {
            if (
              segmentation.frame !== currentFrame ||
              segmentation.id === appendTarget?.id
            ) {
              return segmentation
            }
            return {
              ...segmentation,
              pointIndices: segmentation.pointIndices.filter(
                (index) => !selectedPoints.has(index),
              ),
            }
          })
          .filter((segmentation) => segmentation.pointIndices.length > 0)

        if (appendTarget) {
          return withoutUnderlyingPoints.map((segmentation) =>
            segmentation.id === appendTarget.id
              ? {
                  ...segmentation,
                  pointIndices: [
                    ...new Set([
                      ...segmentation.pointIndices,
                      ...selectedPoints,
                    ]),
                  ],
                }
              : segmentation,
          )
        }

        return [
          ...withoutUnderlyingPoints,
          {
            displayIndex: counterRef.current,
            frame: currentFrame,
            id: nextId,
            label,
            pointIndices: [...selectedPoints],
          },
        ]
      })
      return nextId
    },
    [currentFrame, frameSegmentations],
  )

  /** 擦除只作用于已选分割；点集为空时删除该对象。 */
  const eraseSegmentation = useCallback(
    (id: string, pointIndices: number[]) => {
      const erasedPoints = new Set(pointIndices)
      if (!id || erasedPoints.size === 0) return
      setSegmentations((items) =>
        items
          .map((segmentation) =>
            segmentation.id === id
              ? {
                  ...segmentation,
                  pointIndices: segmentation.pointIndices.filter(
                    (index) => !erasedPoints.has(index),
                  ),
                }
              : segmentation,
          )
          .filter((segmentation) => segmentation.pointIndices.length > 0),
      )
    },
    [],
  )

  const deleteSegmentation = useCallback((id: string) => {
    setSegmentations((items) => items.filter((item) => item.id !== id))
  }, [])

  /** 恢复所有帧的分割索引，并延续对象显示编号。 */
  const replaceSegmentations = useCallback(
    (items: PointCloudSegmentationAnnotation[]) => {
      setSegmentations(items)
      counterRef.current = Math.max(
        0,
        ...items.map((item) => item.displayIndex),
      )
    },
    [],
  )

  return {
    createSegmentation,
    deleteSegmentation,
    eraseSegmentation,
    frameSegmentations,
    replaceSegmentations,
    segmentations,
  }
}
