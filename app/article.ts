type Job = {
  status: 'running' | 'done' | 'error'
  steps: { name: string; status: string }[]
  article?: { title: string; body: string }
  error?: string
}

// fetch や JSON の例外は英語なので、画面にそのまま出せる文と見分ける
class ApiError extends Error {}

async function call<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(path, { ...options, signal: AbortSignal.timeout(15_000) })
  const body = await response.json()
  if (!response.ok) throw new ApiError(body.error)
  return body
}

export async function writeArticle(queryId: string, onStep: (name?: string) => void) {
  try {
    const { id } = await call<{ id: string }>('/api/articles', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ queryId }),
    })
    for (;;) {
      const job = await call<Job>('/api/articles/' + id)
      if (job.status === 'error') throw new ApiError(job.error)
      if (job.status === 'done' && job.article) return job.article
      onStep(job.steps.find((step) => step.status === 'running')?.name)
      await new Promise((resolve) => setTimeout(resolve, 1000))
    }
  } catch (error) {
    throw new Error(
      (error instanceof ApiError && error.message) || 'AIのサーバーにつながりませんでした。',
    )
  }
}
