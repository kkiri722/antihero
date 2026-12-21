export function isDevToolsEnabled(search: string, isDevBuild: boolean): boolean {
  if (isDevBuild) return true
  if (!search) return false
  try {
    return new URLSearchParams(search).get('dev') === '1'
  } catch {
    return false
  }
}
