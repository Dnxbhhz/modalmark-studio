import { createId } from '@/lib/id'
import { cloneCuboid } from './cuboid-utils'
import type { CuboidAnnotation } from '../types'

function createTrackId(prefix: 'merged' | 'split') {
  return `${prefix}-track-${createId()}`
}

function cloneAsTrackKeyframe(
  annotation: CuboidAnnotation,
  id: string,
  frame = annotation.frame,
  outside = annotation.outside ?? false,
): CuboidAnnotation {
  return {
    ...annotation,
    cuboid: cloneCuboid(annotation.cuboid),
    firstKeyframeFrame: undefined,
    frame,
    id,
    keyframe: true,
    keyframeCount: undefined,
    objectType: 'track',
    outside,
  }
}

function getNextTrackDisplayIndex(annotations: CuboidAnnotation[]) {
  return (
    Math.max(
      0,
      ...annotations
        .filter((annotation) => annotation.objectType === 'track')
        .map((annotation) => annotation.displayIndex),
    ) + 1
  )
}

/**
 * 将不同帧上的同标签 Cuboid shape/track 合并为一条轨迹。
 * 离散 shape 后补 outside 关键帧，避免它被无限延续到后续帧。
 */
export function mergeCuboidShapesAndTracks(
  annotations: CuboidAnnotation[],
  selectedStates: CuboidAnnotation[],
): { annotations: CuboidAnnotation[]; id: string } | null {
  const firstState = selectedStates[0]
  if (!firstState || selectedStates.length <= 1) return null

  const selectedFrames = new Set<number>()
  const validSelection = selectedStates.every((state) => {
    if (
      String(state.label.id) !== String(firstState.label.id) ||
      selectedFrames.has(state.frame)
    ) {
      return false
    }
    selectedFrames.add(state.frame)
    return true
  })
  if (!validSelection) return null

  const selectedIds = new Set(selectedStates.map((state) => state.id))
  const mergedTrackId = createTrackId('merged')
  const displayIndex = getNextTrackDisplayIndex(annotations)
  const mergedKeyframes: CuboidAnnotation[] = []

  selectedStates.forEach((state) => {
    if (state.objectType === 'track') {
      annotations
        .filter(
          (annotation) =>
            annotation.objectType === 'track' && annotation.id === state.id,
        )
        .forEach((keyframe) => {
          mergedKeyframes.push(cloneAsTrackKeyframe(keyframe, mergedTrackId))
        })
      return
    }

    const sourceShape =
      annotations.find(
        (annotation) =>
          annotation.objectType === 'shape' && annotation.id === state.id,
      ) ?? state
    const keyframe = cloneAsTrackKeyframe(
      sourceShape,
      mergedTrackId,
      state.frame,
      false,
    )
    mergedKeyframes.push(keyframe)

    // 连续帧 shape 直接连接；不连续时下一帧立即结束当前可见片段。
    if (!selectedFrames.has(state.frame + 1)) {
      mergedKeyframes.push(
        cloneAsTrackKeyframe(keyframe, mergedTrackId, state.frame + 1, true),
      )
    }
  })

  if (mergedKeyframes.length <= 1) return null
  const keyframesByFrame = new Map<number, CuboidAnnotation>()
  mergedKeyframes.forEach((keyframe) => {
    keyframesByFrame.set(keyframe.frame, keyframe)
  })
  const normalizedKeyframes = [...keyframesByFrame.values()]
    .sort((left, right) => left.frame - right.frame)
    .map((keyframe) => ({
      ...keyframe,
      displayIndex,
      label: firstState.label,
    }))

  return {
    annotations: [
      ...annotations.filter((annotation) => !selectedIds.has(annotation.id)),
      ...normalizedKeyframes,
    ],
    id: mergedTrackId,
  }
}

/** 在当前帧将轨迹拆为前后两段，分割帧同时是前段 outside 和后段首帧。 */
export function splitCuboidTrackAtFrame(
  annotations: CuboidAnnotation[],
  currentState: CuboidAnnotation,
): { annotations: CuboidAnnotation[]; nextId: string } | null {
  if (currentState.objectType !== 'track') return null

  const sourceKeyframes = annotations
    .filter(
      (annotation) =>
        annotation.objectType === 'track' && annotation.id === currentState.id,
    )
    .sort((left, right) => left.frame - right.frame)
  const firstFrame = sourceKeyframes[0]?.frame
  if (firstFrame === undefined || currentState.frame <= firstFrame) return null

  const previousTrackId = currentState.id
  const nextTrackId = createTrackId('split')
  const nextDisplayIndex = getNextTrackDisplayIndex(annotations)
  const previousKeyframes = sourceKeyframes
    .filter((keyframe) => keyframe.frame < currentState.frame)
    .map((keyframe) => cloneAsTrackKeyframe(keyframe, previousTrackId))
  previousKeyframes.push(
    cloneAsTrackKeyframe(
      currentState,
      previousTrackId,
      currentState.frame,
      true,
    ),
  )

  const nextKeyframes = [
    {
      ...cloneAsTrackKeyframe(
        currentState,
        nextTrackId,
        currentState.frame,
        false,
      ),
      displayIndex: nextDisplayIndex,
    },
    ...sourceKeyframes
      .filter((keyframe) => keyframe.frame > currentState.frame)
      .map((keyframe) => ({
        ...cloneAsTrackKeyframe(keyframe, nextTrackId),
        displayIndex: nextDisplayIndex,
      })),
  ]

  return {
    annotations: [
      ...annotations.filter((annotation) => annotation.id !== currentState.id),
      ...previousKeyframes,
      ...nextKeyframes,
    ],
    nextId: nextTrackId,
  }
}
