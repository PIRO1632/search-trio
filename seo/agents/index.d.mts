// TypeScript contract for the server. The implementation is directly importable by Node.js.
export type Agent<Name extends string = string> = {
  name: Name
  model: string
  system: string
  schema: Record<string, unknown>
}

export const plan: Agent<'plan'>
export const interview: Agent<'interview'>
export const outline: Agent<'outline'>
export const write: Agent<'write'>
export const review: Agent<'review'>
export const analyze: Agent<'analyze'>
export const articleAgents: readonly [
  typeof plan,
  typeof interview,
  typeof outline,
  typeof write,
  typeof review,
]

export type Article = { title: string; body: string }
export type Review = { score: number; blockers: string[]; fixes: string[] }

export function afterReview(result: Review, rewrites: number): 'human_review' | 'rewrite' | 'hold'
