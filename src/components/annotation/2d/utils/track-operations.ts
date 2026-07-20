import { createId } from '@/lib/id'
import type { RectangleAnnotation } from '../types'

function createTrackId(prefix: 'merged' | 'split') {
  return `${prefix}-track-${createId()}`
}

function cloneAsTrackKeyframe(
  annotation: RectangleAnnotation,
  id: string,
  frame = annotation.frame,
  outside = annotation.outside ?? false,
): RectangleAnnotation {
  return {
    ...annotation,
    firstKeyframeFrame: undefined,
    frame,
    id,
    keyframe: true,
    keyframeCount: undefined,
    objectType: 'track',
    outside,
    points: [...annotation.points],
  }
}

/**
 * 将选中的 shape/track 合并为一条轨迹。
 * 单帧 shape 后会补 outside 关键帧，保持 CVAT 中离散 shape 的可见区间语义。
 */
export function mergeShapesAndTracks(
  annotations: RectangleAnnotation[],
  selectedStates: RectangleAnnotation[],
): RectangleAnnotation[] | null {
  const firstState = selectedStates[0]
  if (!firstState || selectedStates.length <= 1) return null

  const selectedFrames = new Set<number>()
  const validSelection = selectedStates.every((state) => {
    if (
      String(state.labelId) !== String(firstState.labelId) ||
      state.shapeType !== firstState.shapeType ||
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
  const mergedDisplayIndex =
    Math.max(
      0,
      ...annotations
        .filter((annotation) => annotation.objectType === 'track')
        .map((annotation) => annotation.displayIndex ?? 0),
    ) + 1
  const mergedKeyframes: RectangleAnnotation[] = []

  for (const state of selectedStates) {
    if (state.objectType === 'track') {
      const sourceKeyframes = annotations.filter(
        (annotation) =>
          annotation.objectType === 'track' && annotation.id === state.id,
      )
      mergedKeyframes.push(
        ...sourceKeyframes.map((keyframe) =>
          cloneAsTrackKeyframe(keyframe, mergedTrackId),
        ),
      )
      continue
    }

    const sourceShape = annotations.find(
      (annotation) =>
        annotation.objectType === 'shape' && annotation.id === state.id,
    )
    const keyframe = cloneAsTrackKeyframe(
      sourceShape ?? state,
      mergedTrackId,
      state.frame,
      false,
    )
    mergedKeyframes.push(keyframe)

    // 连续帧上的 shape 应保持连续；否则下一帧立即结束这一段可见区间。
    if (!selectedFrames.has(state.frame + 1)) {
      mergedKeyframes.push(
        cloneAsTrackKeyframe(keyframe, mergedTrackId, state.frame + 1, true),
      )
    }
  }

  if (mergedKeyframes.length <= 1) return null

  // 同一帧存在多个来源时，后选择的对象覆盖先选择对象，避免产生歧义关键帧。
  const keyframesByFrame = new Map<number, RectangleAnnotation>()
  for (const keyframe of mergedKeyframes) {
    keyframesByFrame.set(keyframe.frame, keyframe)
  }

  const normalizedKeyframes = [...keyframesByFrame.values()]
    .sort((left, right) => left.frame - right.frame)
    .map((keyframe) => ({
      ...keyframe,
      displayIndex: mergedDisplayIndex,
      label: firstState.label,
      labelId: firstState.labelId,
    }))

  return [
    ...annotations.filter((annotation) => !selectedIds.has(annotation.id)),
    ...normalizedKeyframes,
  ]
}

/**
 * 在当前帧把一条轨迹拆成前后两条。
 * 前段在分割帧变为 outside，后段使用当前插值状态作为首关键帧。
 */
export function splitTrackAtFrame(
  annotations: RectangleAnnotation[],
  currentState: RectangleAnnotation,
): RectangleAnnotation[] | null {
  if (currentState.objectType !== 'track') return null

  const sourceKeyframes = annotations
    .filter(
      (annotation) =>
        annotation.objectType === 'track' && annotation.id === currentState.id,
    )
    .sort((left, right) => left.frame - right.frame)
  const firstFrame = sourceKeyframes[0]?.frame
  if (firstFrame === undefined || currentState.frame <= firstFrame) return null

  // 前半段继承原轨迹身份，保证对象编号和引用在分割后保持稳定。
  const previousTrackId = currentState.id
  const nextTrackId = createTrackId('split')
  const nextTrackDisplayIndex =
    Math.max(
      0,
      ...annotations
        .filter((annotation) => annotation.objectType === 'track')
        .map((annotation) => annotation.displayIndex ?? 0),
    ) + 1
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
      displayIndex: nextTrackDisplayIndex,
    },
    ...sourceKeyframes
      .filter((keyframe) => keyframe.frame > currentState.frame)
      .map((keyframe) => ({
        ...cloneAsTrackKeyframe(keyframe, nextTrackId),
        displayIndex: nextTrackDisplayIndex,
      })),
  ]

  return [
    ...annotations.filter((annotation) => annotation.id !== currentState.id),
    ...previousKeyframes,
    ...nextKeyframes,
  ]
}
