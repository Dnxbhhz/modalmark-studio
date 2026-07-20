import type { Cuboid3d, CuboidAnnotation } from '../types'

function interpolateNumber(start: number, end: number, ratio: number) {
  return start + (end - start) * ratio
}

/** Cuboid 的中心、尺寸和欧拉角与参照项目一样逐项进行线性插值。 */
function interpolateCuboid(
  previous: Cuboid3d,
  next: Cuboid3d,
  ratio: number,
): Cuboid3d {
  return {
    center: {
      x: interpolateNumber(previous.center.x, next.center.x, ratio),
      y: interpolateNumber(previous.center.y, next.center.y, ratio),
      z: interpolateNumber(previous.center.z, next.center.z, ratio),
    },
    rotation: {
      x: interpolateNumber(previous.rotation.x, next.rotation.x, ratio),
      y: interpolateNumber(previous.rotation.y, next.rotation.y, ratio),
      z: interpolateNumber(previous.rotation.z, next.rotation.z, ratio),
    },
    size: {
      depth: interpolateNumber(
        previous.size.depth,
        next.size.depth,
        ratio,
      ),
      height: interpolateNumber(
        previous.size.height,
        next.size.height,
        ratio,
      ),
      width: interpolateNumber(previous.size.width, next.size.width, ratio),
    },
  }
}

/**
 * 轨迹只持久化关键帧；普通帧由相邻关键帧产生临时 Cuboid。
 * outside 关键帧仍返回给对象侧栏，但它之后的区间不再产生可见对象。
 */
export function interpolateCuboidTrackAtFrame(
  keyframes: CuboidAnnotation[],
  frame: number,
): CuboidAnnotation | null {
  const sorted = [...keyframes].sort((left, right) => left.frame - right.frame)
  const exact = sorted.find((keyframe) => keyframe.frame === frame)
  const sharedState = {
    firstKeyframeFrame: sorted[0]?.frame,
    keyframeCount: sorted.length,
  }

  if (exact) {
    return {
      ...exact,
      ...sharedState,
      cuboid: structuredClone(exact.cuboid),
      keyframe: true,
    }
  }

  const previous = sorted.findLast((keyframe) => keyframe.frame < frame)
  const next = sorted.find((keyframe) => keyframe.frame > frame)
  if (!previous || previous.outside) return null

  // 最后一个关键帧会保持当前位置，直到后续写入 outside 关键帧。
  if (!next) {
    return {
      ...previous,
      ...sharedState,
      cuboid: structuredClone(previous.cuboid),
      frame,
      keyframe: false,
    }
  }

  const frameSpan = next.frame - previous.frame
  const ratio = frameSpan > 0 ? (frame - previous.frame) / frameSpan : 0
  return {
    ...previous,
    ...sharedState,
    cuboid: interpolateCuboid(previous.cuboid, next.cuboid, ratio),
    frame,
    keyframe: false,
  }
}
