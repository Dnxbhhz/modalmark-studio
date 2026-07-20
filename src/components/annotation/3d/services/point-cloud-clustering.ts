export type PointCloudClusterResult = {
  clusterCount: number
  clusteredPointCount: number
  labels: Int32Array
}

const clusterCache = new Map<string, PointCloudClusterResult>()
const MAX_CACHED_FRAMES = 12

function readCachedResult(cacheKey: string) {
  const cached = clusterCache.get(cacheKey)
  if (!cached) return undefined
  // Map 的插入顺序用作轻量 LRU，最近访问的帧移动到末尾。
  clusterCache.delete(cacheKey)
  clusterCache.set(cacheKey, cached)
  return cached
}

function cacheResult(cacheKey: string, result: PointCloudClusterResult) {
  clusterCache.set(cacheKey, result)
  while (clusterCache.size > MAX_CACHED_FRAMES) {
    const oldestKey = clusterCache.keys().next().value
    if (oldestKey === undefined) break
    clusterCache.delete(oldestKey)
  }
}

/**
 * 聚类运行在独立 Worker 中。positions 会先复制再转移，避免 Three.js 几何体的
 * ArrayBuffer 被转移后失效；成功结果按帧缓存，切回该帧时直接复用。
 */
export function getPointCloudClusters(
  cacheKey: string,
  positions: Float32Array,
  signal: AbortSignal,
) {
  const cached = readCachedResult(cacheKey)
  if (cached && cached.labels.length === positions.length / 3) {
    return Promise.resolve(cached)
  }

  return new Promise<PointCloudClusterResult>((resolve, reject) => {
    const worker = new Worker(
      new URL('../workers/point-cloud-cluster.worker.ts', import.meta.url),
      { type: 'module' },
    )
    const copiedPositions = positions.slice()
    let settled = false

    const finish = () => {
      signal.removeEventListener('abort', handleAbort)
      worker.terminate()
    }
    const handleAbort = () => {
      if (settled) return
      settled = true
      finish()
      reject(new DOMException('聚类已取消', 'AbortError'))
    }

    worker.addEventListener(
      'message',
      (event: MessageEvent<PointCloudClusterResult>) => {
        if (settled) return
        settled = true
        const result = event.data
        cacheResult(cacheKey, result)
        finish()
        resolve(result)
      },
    )
    worker.addEventListener('error', (event) => {
      if (settled) return
      settled = true
      finish()
      reject(new Error(event.message || '自动聚类计算失败'))
    })
    signal.addEventListener('abort', handleAbort, { once: true })
    try {
      worker.postMessage({ positions: copiedPositions }, [
        copiedPositions.buffer,
      ])
    } catch (error) {
      settled = true
      finish()
      reject(error)
    }
  })
}
