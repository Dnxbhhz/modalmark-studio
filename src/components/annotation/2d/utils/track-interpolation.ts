import type { RectangleAnnotation } from '../types'

function interpolateNumber(start: number, end: number, ratio: number) {
  return start + (end - start) * ratio
}

/**
 * 在两个关键帧之间逐项插值形状坐标。
 * 多边形等形状理论上应保持相同点数；数据异常时缺失项沿用前一关键帧，
 * 避免画布因为无效坐标而无法渲染。
 */
function interpolatePoints(
  previous: RectangleAnnotation,
  next: RectangleAnnotation,
  ratio: number,
) {
  return previous.points.map((point, index) =>
    interpolateNumber(point, next.points[index] ?? point, ratio),
  )
}

/**
 * 根据当前帧前后的关键帧计算轨迹状态。
 * 轨迹数据只保存关键帧，返回值是供画布展示的临时帧状态，不会写回标注集合。
 */
export function interpolateTrackAtFrame(
  keyframes: RectangleAnnotation[],
  frame: number,
): RectangleAnnotation | null {
  const sortedKeyframes = [...keyframes].sort(
    (left, right) => left.frame - right.frame,
  )
  const exactKeyframe = sortedKeyframes.find(
    (keyframe) => keyframe.frame === frame,
  )
  const firstKeyframeFrame = sortedKeyframes[0]?.frame
  const sharedState = {
    firstKeyframeFrame,
    keyframeCount: sortedKeyframes.length,
  }

  // outside 关键帧仍返回给侧栏展示；画布层会单独过滤不可见对象。
  if (exactKeyframe) {
    return {
      ...exactKeyframe,
      ...sharedState,
      keyframe: true,
      points: [...exactKeyframe.points],
    }
  }

  const previousKeyframe = sortedKeyframes.findLast(
    (keyframe) => keyframe.frame < frame,
  )
  const nextKeyframe = sortedKeyframes.find(
    (keyframe) => keyframe.frame > frame,
  )

  if (!previousKeyframe || previousKeyframe.outside) return null

  // 最后一个关键帧之后，目标保持最后状态，直到后续 outside 关键帧终止轨迹。
  if (!nextKeyframe) {
    return {
      ...previousKeyframe,
      ...sharedState,
      frame,
      keyframe: false,
      points: [...previousKeyframe.points],
    }
  }

  const frameSpan = nextKeyframe.frame - previousKeyframe.frame
  const ratio =
    frameSpan > 0 ? (frame - previousKeyframe.frame) / frameSpan : 0

  return {
    ...previousKeyframe,
    ...sharedState,
    frame,
    keyframe: false,
    points: interpolatePoints(previousKeyframe, nextKeyframe, ratio),
    rotation: interpolateNumber(
      previousKeyframe.rotation,
      nextKeyframe.rotation,
      ratio,
    ),
  }
}
