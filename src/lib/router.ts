export function taskWorkspacePath(taskId: string) {
  return `/tasks/${encodeURIComponent(taskId)}/annotate`
}
