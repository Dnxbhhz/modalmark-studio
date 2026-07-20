import type { DemoTask } from '@/data/tasks'

export function downloadAnnotationBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 0)
}

export function getAnnotationExportBaseName(task: DemoTask) {
  return (
    task.title
      .trim()
      .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-')
      .replace(/\s+/g, '-') || 'annotations'
  )
}

/** 清除绝对路径与目录穿越片段，确保文件只能落在导出 ZIP 内。 */
export function sanitizeAnnotationArchivePath(value: string, fallback: string) {
  const filename = value
    .replaceAll('\\', '/')
    .split('/')
    .filter((part) => part && part !== '.' && part !== '..')
    .join('/')

  return filename || fallback
}
