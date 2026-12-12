import type { Agent } from '../server/nebius.ts'
import { rejection } from '../server/review.ts'
import { plan, interview, outline, write, review } from '../seo/agents/definitions.ts'

// Weekly analysis is independent of article creation.
export { analyze, write, review } from '../seo/agents/definitions.ts'
export const agents = [plan, interview, outline, write, review]
// 作成中の画面に出す名前
export const labels: Record<string, string> = {
  plan: '企画',
  interview: '取材',
  outline: '構成',
  write: '執筆',
  review: '校閲',
}

export function afterReview(result: unknown, rewrites: number) {
  const { score, blockers, fixes } = result as { score: number; blockers: string[]; fixes: string[] }
  if (
    !Number.isInteger(score) ||
    score < 0 ||
    score > 100 ||
    !Array.isArray(blockers) ||
    !Array.isArray(fixes)
  ) {
    throw new TypeError('校閲結果が不正です')
  }
  if (score >= 95 && blockers.length === 0) return 'human_review'
  return rewrites === 0 ? 'rewrite' : 'hold'
}

type RunStep = (agent: Agent, outputs: Record<string, unknown>) => Promise<unknown>

export async function runArticleAgents(runStep: RunStep) {
  const outputs: Record<string, unknown> = {}
  for (const agent of agents) outputs[agent.name] = await runStep(agent, outputs)
  // Save the actual draft the reviewer saw. A model can change a fact while copying its verdict.
  if (afterReview(outputs.review, 0) === 'human_review') return outputs.write

  // Give the writer its first draft and the feedback. Grade the new draft independently.
  outputs.write = await runStep(write, outputs)
  delete outputs.review
  outputs.review = await runStep(review, outputs)
  if (afterReview(outputs.review, 1) === 'hold') {
    throw rejection(outputs.review)
  }
  return outputs.write
}
