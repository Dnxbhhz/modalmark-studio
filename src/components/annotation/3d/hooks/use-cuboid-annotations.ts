import { useCallback, useMemo, useRef, useState } from 'react'
import { interpolateCuboidTrackAtFrame } from '../utils/cuboid-track-interpolation'
import {
  mergeCuboidShapesAndTracks,
  splitCuboidTrackAtFrame,
} from '../utils/cuboid-track-operations'
import type { Cuboid3d, CuboidAnnotation, ThreeDObjectType } from '../types'
import type { TaskLabel } from '@/data/tasks'
import { createId } from '@/lib/id'

type CreateCuboidInput = {
  cuboid: Cuboid3d
  label: TaskLabel
  objectType: ThreeDObjectType
}

/**
 * 维护 3D shape 和 track 的持久状态。
 * track 数组中只保存关键帧，frameObjectStates 才包含当前帧的插值结果。
 */
export function useCuboidAnnotations(currentFrame: number) {
  const [annotations, setAnnotations] = useState<CuboidAnnotation[]>([])
  const countersRef = useRef({ shape: 0, track: 0 })

  const frameObjectStates = useMemo(() => {
    const shapes = annotations.filter(
      (annotation) =>
        annotation.objectType === 'shape' && annotation.frame === currentFrame,
    )
    const tracks = new Map<string, CuboidAnnotation[]>()

    annotations.forEach((annotation) => {
      if (annotation.objectType !== 'track') return
      tracks.set(annotation.id, [
        ...(tracks.get(annotation.id) ?? []),
        annotation,
      ])
    })

    const trackStates = [...tracks.values()]
      .map((keyframes) =>
        interpolateCuboidTrackAtFrame(keyframes, currentFrame),
      )
      .filter((state): state is CuboidAnnotation => state !== null)
    return [...shapes, ...trackStates]
  }, [annotations, currentFrame])

  const createAnnotation = useCallback(
    ({ cuboid, label, objectType }: CreateCuboidInput) => {
      countersRef.current[objectType] += 1
      const annotation: CuboidAnnotation = {
        cuboid,
        displayIndex: countersRef.current[objectType],
        firstKeyframeFrame: objectType === 'track' ? currentFrame : undefined,
        frame: currentFrame,
        id: createId(),
        keyframe: objectType === 'track' ? true : undefined,
        keyframeCount: objectType === 'track' ? 1 : undefined,
        label,
        objectType,
        outside: objectType === 'track' ? false : undefined,
      }
      setAnnotations((items) => [...items, annotation])
      return annotation
    },
    [currentFrame],
  )

  /** 编辑轨迹的插值帧时，将当前临时状态落成一个新的关键帧。 */
  const updateAnnotation = useCallback(
    (id: string, cuboid: Cuboid3d) => {
      const currentState = frameObjectStates.find((item) => item.id === id)
      if (!currentState) return

      setAnnotations((items) => {
        if (currentState.objectType === 'shape') {
          return items.map((item) =>
            item.id === id && item.frame === currentFrame
              ? { ...item, cuboid }
              : item,
          )
        }

        const keyframe = {
          ...currentState,
          cuboid,
          frame: currentFrame,
          keyframe: true,
          outside: false,
        }
        const exists = items.some(
          (item) =>
            item.objectType === 'track' &&
            item.id === id &&
            item.frame === currentFrame,
        )
        return exists
          ? items.map((item) =>
              item.objectType === 'track' &&
              item.id === id &&
              item.frame === currentFrame
                ? keyframe
                : item,
            )
          : [...items, keyframe]
      })
    },
    [currentFrame, frameObjectStates],
  )

  /** 删除轨迹时删除其全部关键帧；shape 只有当前对象这一条记录。 */
  const deleteAnnotation = useCallback((id: string) => {
    setAnnotations((items) => items.filter((item) => item.id !== id))
  }, [])

  const toggleTrackKeyframe = useCallback(
    (state: CuboidAnnotation, keyframe: boolean) => {
      if (state.objectType !== 'track') return
      setAnnotations((items) => {
        const trackFrames = items
          .filter((item) => item.objectType === 'track' && item.id === state.id)
          .sort((left, right) => left.frame - right.frame)

        if (!keyframe) {
          if (
            trackFrames.length <= 1 ||
            trackFrames[0]?.frame === currentFrame
          ) {
            return items
          }
          return items.filter(
            (item) =>
              !(
                item.objectType === 'track' &&
                item.id === state.id &&
                item.frame === currentFrame
              ),
          )
        }

        if (trackFrames.some((item) => item.frame === currentFrame)) {
          return items
        }
        return [...items, { ...state, frame: currentFrame, keyframe: true }]
      })
    },
    [currentFrame],
  )

  /** outside 本身也是关键帧，确保不可见区间有明确的起止边界。 */
  const toggleTrackOutside = useCallback(
    (state: CuboidAnnotation, outside: boolean) => {
      if (state.objectType !== 'track') return
      setAnnotations((items) => {
        const outsideKeyframe = {
          ...state,
          frame: currentFrame,
          keyframe: true,
          outside,
        }
        const exists = items.some(
          (item) =>
            item.objectType === 'track' &&
            item.id === state.id &&
            item.frame === currentFrame,
        )
        return exists
          ? items.map((item) =>
              item.objectType === 'track' &&
              item.id === state.id &&
              item.frame === currentFrame
                ? outsideKeyframe
                : item,
            )
          : [...items, outsideKeyframe]
      })
    },
    [currentFrame],
  )

  const mergeAnnotations = useCallback(
    (selectedStates: CuboidAnnotation[]) => {
      const result = mergeCuboidShapesAndTracks(annotations, selectedStates)
      if (!result) return null
      setAnnotations(result.annotations)
      countersRef.current.track = Math.max(
        countersRef.current.track,
        ...result.annotations
          .filter((item) => item.objectType === 'track')
          .map((item) => item.displayIndex),
      )
      return result.id
    },
    [annotations],
  )

  const splitTrack = useCallback(
    (state: CuboidAnnotation) => {
      const result = splitCuboidTrackAtFrame(annotations, state)
      if (!result) return null
      setAnnotations(result.annotations)
      countersRef.current.track = Math.max(
        countersRef.current.track,
        ...result.annotations
          .filter((item) => item.objectType === 'track')
          .map((item) => item.displayIndex),
      )
      return result.nextId
    },
    [annotations],
  )

  /** 恢复全部关键帧，并同步显示编号计数器，避免新对象编号重复。 */
  const replaceAnnotations = useCallback((items: CuboidAnnotation[]) => {
    setAnnotations(items)
    countersRef.current = {
      shape: Math.max(
        0,
        ...items
          .filter((item) => item.objectType === 'shape')
          .map((item) => item.displayIndex),
      ),
      track: Math.max(
        0,
        ...items
          .filter((item) => item.objectType === 'track')
          .map((item) => item.displayIndex),
      ),
    }
  }, [])

  return {
    annotations,
    createAnnotation,
    deleteAnnotation,
    frameObjectStates,
    mergeAnnotations,
    replaceAnnotations,
    splitTrack,
    toggleTrackKeyframe,
    toggleTrackOutside,
    updateAnnotation,
  }
}
