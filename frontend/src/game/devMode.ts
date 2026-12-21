export function isDevToolsEnabled(search: string, isDevBuild: boolean, devSecret?: string): boolean {
  if (isDevBuild) return true
  if (!search || !devSecret || !devSecret.trim()) return false
  try {
    return new URLSearchParams(search).get('dev') === devSecret.trim()
  } catch {
    return false
  }
}
