// fetch や JSON の例外は英語なので、画面にそのまま出せる文と見分ける
export class ApiError extends Error {}

export async function call<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(path, { ...options, signal: AbortSignal.timeout(15_000) })
  const body = await response.json()
  if (!response.ok) throw new ApiError(body.error)
  return body
}

export const messageOf = (error: unknown, fallback: string) =>
  (error instanceof ApiError && error.message) || fallback
