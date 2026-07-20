/**
 * 生成本地数据标识。局域网 HTTP 环境没有 randomUUID 时，降级生成 UUID v4。
 * 该标识只用于区分浏览器内的任务和标注对象，不用于安全凭证。
 */
export function createId() {
  const cryptoApi = globalThis.crypto

  if (typeof cryptoApi?.randomUUID === 'function') {
    return cryptoApi.randomUUID()
  }

  const bytes = new Uint8Array(16)
  let hasSecureRandomValues = false

  if (typeof cryptoApi?.getRandomValues === 'function') {
    try {
      cryptoApi.getRandomValues(bytes)
      hasSecureRandomValues = true
    } catch {
      // 某些旧浏览器会在非安全上下文暴露方法但拒绝执行，继续使用本地降级。
    }
  }

  if (!hasSecureRandomValues) {
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256)
    }

    const timestamp = Date.now()
    for (let index = 0; index < 6; index += 1) {
      bytes[index] = (bytes[index] ?? 0) ^ ((timestamp / 256 ** index) & 0xff)
    }
  }

  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80

  const hex = Array.from(bytes, (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('')

  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join('-')
}
