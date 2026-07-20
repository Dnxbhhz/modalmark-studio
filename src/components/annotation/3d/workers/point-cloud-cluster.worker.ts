/// <reference lib="webworker" />

type ClusterRequest = {
  positions: Float32Array
}

type ClusterResponse = {
  clusterCount: number
  clusteredPointCount: number
  labels: Int32Array
}

type VoxelCloud = {
  originalToVoxel: Int32Array
  positions: Float32Array
}

const VOXEL_SIZE = 0.15
const PLANE_DISTANCE = 0.2
const RANSAC_ITERATIONS = 200
const DBSCAN_EPSILON = 0.5
const DBSCAN_MIN_POINTS = 20
const MIN_CLUSTER_POINTS = 30
const UNVISITED = -2
const NOISE = -1

/** 固定随机种子让同一帧每次得到一致的地面分割结果。 */
function createRandom(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 0x1_0000_0000
  }
}

function getCellKey(x: number, y: number, z: number, size: number) {
  return `${Math.floor(x / size)},${Math.floor(y / size)},${Math.floor(z / size)}`
}

/**
 * Open3D 的 voxel_down_sample 使用体素内质心；同时保留原始点到体素的映射，
 * 聚类完成后可以给全部原始点着色，而不是只着色后端抽样返回的点。
 */
function voxelDownsample(positions: Float32Array): VoxelCloud {
  const pointCount = Math.floor(positions.length / 3)
  const originalToVoxel = new Int32Array(pointCount)
  const voxelByCell = new Map<string, number>()
  const sums: number[] = []
  const counts: number[] = []

  for (let index = 0; index < pointCount; index += 1) {
    const offset = index * 3
    const x = positions[offset]!
    const y = positions[offset + 1]!
    const z = positions[offset + 2]!
    const key = getCellKey(x, y, z, VOXEL_SIZE)
    let voxelIndex = voxelByCell.get(key)
    if (voxelIndex === undefined) {
      voxelIndex = counts.length
      voxelByCell.set(key, voxelIndex)
      counts.push(0)
      sums.push(0, 0, 0)
    }
    const voxelOffset = voxelIndex * 3
    sums[voxelOffset] = (sums[voxelOffset] ?? 0) + x
    sums[voxelOffset + 1] = (sums[voxelOffset + 1] ?? 0) + y
    sums[voxelOffset + 2] = (sums[voxelOffset + 2] ?? 0) + z
    counts[voxelIndex] = (counts[voxelIndex] ?? 0) + 1
    originalToVoxel[index] = voxelIndex
  }

  const voxelPositions = new Float32Array(counts.length * 3)
  counts.forEach((count, voxelIndex) => {
    const offset = voxelIndex * 3
    voxelPositions[offset] = sums[offset]! / count
    voxelPositions[offset + 1] = sums[offset + 1]! / count
    voxelPositions[offset + 2] = sums[offset + 2]! / count
  })
  return { originalToVoxel, positions: voxelPositions }
}

/** 使用与参照后端一致的 3 点、200 次 RANSAC，找出最大平面作为地面。 */
function findGroundMask(positions: Float32Array) {
  const pointCount = Math.floor(positions.length / 3)
  const bestMask = new Uint8Array(pointCount)
  if (pointCount < 3) return bestMask
  const candidateMask = new Uint8Array(pointCount)
  const random = createRandom(pointCount ^ 0x9e3779b9)
  let bestCount = 0

  for (let iteration = 0; iteration < RANSAC_ITERATIONS; iteration += 1) {
    const first = Math.floor(random() * pointCount)
    let second = Math.floor(random() * pointCount)
    let third = Math.floor(random() * pointCount)
    if (second === first) second = (second + 1) % pointCount
    while (third === first || third === second) {
      third = (third + 1) % pointCount
    }

    const firstOffset = first * 3
    const secondOffset = second * 3
    const thirdOffset = third * 3
    const abX = positions[secondOffset]! - positions[firstOffset]!
    const abY = positions[secondOffset + 1]! - positions[firstOffset + 1]!
    const abZ = positions[secondOffset + 2]! - positions[firstOffset + 2]!
    const acX = positions[thirdOffset]! - positions[firstOffset]!
    const acY = positions[thirdOffset + 1]! - positions[firstOffset + 1]!
    const acZ = positions[thirdOffset + 2]! - positions[firstOffset + 2]!
    const normalX = abY * acZ - abZ * acY
    const normalY = abZ * acX - abX * acZ
    const normalZ = abX * acY - abY * acX
    const normalLength = Math.hypot(normalX, normalY, normalZ)
    if (normalLength < 1e-8) continue
    const inverseLength = 1 / normalLength
    const unitX = normalX * inverseLength
    const unitY = normalY * inverseLength
    const unitZ = normalZ * inverseLength
    const planeOffset = -(
      unitX * positions[firstOffset]! +
      unitY * positions[firstOffset + 1]! +
      unitZ * positions[firstOffset + 2]!
    )
    let inlierCount = 0

    for (let index = 0; index < pointCount; index += 1) {
      const offset = index * 3
      const distance = Math.abs(
        unitX * positions[offset]! +
          unitY * positions[offset + 1]! +
          unitZ * positions[offset + 2]! +
          planeOffset,
      )
      const inlier = distance <= PLANE_DISTANCE ? 1 : 0
      candidateMask[index] = inlier
      inlierCount += inlier
    }
    if (inlierCount > bestCount) {
      bestCount = inlierCount
      bestMask.set(candidateMask)
    }
  }
  return bestMask
}

function createSpatialIndex(positions: Float32Array) {
  const cells = new Map<string, number[]>()
  const pointCount = Math.floor(positions.length / 3)
  for (let index = 0; index < pointCount; index += 1) {
    const offset = index * 3
    const key = getCellKey(
      positions[offset]!,
      positions[offset + 1]!,
      positions[offset + 2]!,
      DBSCAN_EPSILON,
    )
    const indices = cells.get(key)
    if (indices) indices.push(index)
    else cells.set(key, [index])
  }
  return cells
}

/** 空间哈希把 DBSCAN 邻域查询限制在周围 27 个网格，避免 O(n²) 扫描。 */
function getNeighbors(
  index: number,
  positions: Float32Array,
  cells: Map<string, number[]>,
) {
  const offset = index * 3
  const x = positions[offset]!
  const y = positions[offset + 1]!
  const z = positions[offset + 2]!
  const cellX = Math.floor(x / DBSCAN_EPSILON)
  const cellY = Math.floor(y / DBSCAN_EPSILON)
  const cellZ = Math.floor(z / DBSCAN_EPSILON)
  const squaredEpsilon = DBSCAN_EPSILON * DBSCAN_EPSILON
  const neighbors: number[] = []

  for (let dx = -1; dx <= 1; dx += 1) {
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dz = -1; dz <= 1; dz += 1) {
        const candidates = cells.get(
          `${cellX + dx},${cellY + dy},${cellZ + dz}`,
        )
        if (!candidates) continue
        candidates.forEach((candidate) => {
          const candidateOffset = candidate * 3
          const differenceX = positions[candidateOffset]! - x
          const differenceY = positions[candidateOffset + 1]! - y
          const differenceZ = positions[candidateOffset + 2]! - z
          if (
            differenceX * differenceX +
              differenceY * differenceY +
              differenceZ * differenceZ <=
            squaredEpsilon
          ) {
            neighbors.push(candidate)
          }
        })
      }
    }
  }
  return neighbors
}

function runDbscan(positions: Float32Array) {
  const pointCount = Math.floor(positions.length / 3)
  const labels = new Int32Array(pointCount)
  labels.fill(UNVISITED)
  const cells = createSpatialIndex(positions)
  const queuedForCluster = new Int32Array(pointCount)
  let clusterCount = 0

  for (let index = 0; index < pointCount; index += 1) {
    if (labels[index] !== UNVISITED) continue
    const neighbors = getNeighbors(index, positions, cells)
    if (neighbors.length < DBSCAN_MIN_POINTS) {
      labels[index] = NOISE
      continue
    }

    const clusterId = clusterCount
    const queueMarker = clusterId + 1
    clusterCount += 1
    labels[index] = clusterId
    const queue = neighbors.slice()
    queue.forEach((neighbor) => {
      queuedForCluster[neighbor] = queueMarker
    })

    for (let cursor = 0; cursor < queue.length; cursor += 1) {
      const candidate = queue[cursor]!
      if (labels[candidate] === NOISE) labels[candidate] = clusterId
      if (labels[candidate] !== UNVISITED) continue
      labels[candidate] = clusterId
      const candidateNeighbors = getNeighbors(candidate, positions, cells)
      if (candidateNeighbors.length < DBSCAN_MIN_POINTS) continue
      candidateNeighbors.forEach((neighbor) => {
        if (queuedForCluster[neighbor] === queueMarker) return
        queuedForCluster[neighbor] = queueMarker
        queue.push(neighbor)
      })
    }
  }
  return { clusterCount, labels }
}

function clusterPointCloud(positions: Float32Array): ClusterResponse {
  const voxelCloud = voxelDownsample(positions)
  const groundMask = findGroundMask(voxelCloud.positions)
  const nonGroundVoxelIndices: number[] = []
  for (let index = 0; index < groundMask.length; index += 1) {
    if (!groundMask[index]) nonGroundVoxelIndices.push(index)
  }

  const nonGroundPositions = new Float32Array(
    nonGroundVoxelIndices.length * 3,
  )
  nonGroundVoxelIndices.forEach((voxelIndex, index) => {
    const sourceOffset = voxelIndex * 3
    nonGroundPositions.set(
      voxelCloud.positions.subarray(sourceOffset, sourceOffset + 3),
      index * 3,
    )
  })

  const dbscan = runDbscan(nonGroundPositions)
  const clusterSizes = new Int32Array(dbscan.clusterCount)
  dbscan.labels.forEach((label) => {
    if (label >= 0) clusterSizes[label] += 1
  })
  const remappedClusterIds = new Int32Array(dbscan.clusterCount)
  remappedClusterIds.fill(NOISE)
  let clusterCount = 0
  clusterSizes.forEach((size, clusterId) => {
    if (size >= MIN_CLUSTER_POINTS) {
      remappedClusterIds[clusterId] = clusterCount
      clusterCount += 1
    }
  })

  const voxelLabels = new Int32Array(groundMask.length)
  voxelLabels.fill(NOISE)
  nonGroundVoxelIndices.forEach((voxelIndex, index) => {
    const label = dbscan.labels[index]!
    voxelLabels[voxelIndex] =
      label >= 0 ? remappedClusterIds[label]! : NOISE
  })

  const labels = new Int32Array(voxelCloud.originalToVoxel.length)
  let clusteredPointCount = 0
  voxelCloud.originalToVoxel.forEach((voxelIndex, index) => {
    const label = voxelLabels[voxelIndex]!
    labels[index] = label
    if (label >= 0) clusteredPointCount += 1
  })
  return { clusterCount, clusteredPointCount, labels }
}

self.onmessage = (event: MessageEvent<ClusterRequest>) => {
  const result = clusterPointCloud(event.data.positions)
  self.postMessage(result, { transfer: [result.labels.buffer] })
}

