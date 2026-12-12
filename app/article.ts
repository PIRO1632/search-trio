import type { Ground } from '../seo/compose'

type Source = { id: string; text: string }
export type Job = {
  status: 'queued' | 'running' | 'done' | 'error'
  steps: { name: string; status: string }[]
  article?: {
    title: string
    body: string
    sections: { heading: string; sources: string[] }[]
  }
  evidence?: { facts: Source[]; voice: Source }[]
  error?: string
}

export function groundsOf({ article, evidence = [] }: Job): Ground[] {
  const known = new Map<string, Ground['sources'][number]>()
  for (const { facts, voice } of evidence) {
    for (const { id, text } of facts) known.set(id, { id, kind: 'fact', text })
    known.set(voice.id, { id: voice.id, kind: 'voice', text: voice.text })
  }
  return (article?.sections ?? []).map(({ heading, sources }) => ({
    heading,
    sources: sources.flatMap((id) => known.get(id) ?? []),
  }))
}
