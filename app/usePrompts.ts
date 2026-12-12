import { useEffect, useState } from 'react'
import { call } from './api'
import { offline } from './useArticleJob'

export type Prompt = { name: string; system: string; edited: boolean }

export function usePrompts() {
  const [prompts, setPrompts] = useState<Prompt[]>()
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (offline) return
    let left = false
    call<Prompt[]>('/api/agents').then(
      (list) => !left && setPrompts(list),
      () => !left && setFailed(true),
    )
    return () => {
      left = true
    }
  }, [])

  async function change(name: string, system?: string) {
    const saved = await call<Prompt>('/api/agents/' + name, {
      method: system === undefined ? 'DELETE' : 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(system === undefined ? {} : { system }),
    })
    setPrompts((list) => list?.map((prompt) => (prompt.name === name ? saved : prompt)))
    return saved
  }
  return { of: (name: string) => prompts?.find((prompt) => prompt.name === name), failed, change }
}
export type Prompts = ReturnType<typeof usePrompts>
