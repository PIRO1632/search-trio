import { rejection } from '../server/review.ts'
import type { Agent } from '../server/nebius.ts'
import { manager, plan, interview, outline, write, seo, geo, review } from '../seo/agents/definitions.ts'

export { analyze, manager, write, review, seo, geo } from '../seo/agents/definitions.ts'
export const agents = [manager, plan, interview, outline, write, seo, geo, review]
export const retrySteps = [write, review]
// 作成中の画面に出す名前
export const labels: Record<string, string> = {
  manager: '全体統括マネージャー',
  plan: '企画',
  seo: 'SEO対策',
  geo: 'GEO対策',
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

type Section = { heading: string; text: string; sources: string[] }
type Article = { title: string; sections: Section[] }
type Outputs = Record<string, unknown>
const present = (text: unknown): text is string => typeof text === 'string' && !!text.trim()

function assertArticle(value: unknown): asserts value is Article {
  const draft = value as Article
  if (
    !present(draft?.title) ||
    !Array.isArray(draft.sections) ||
    !draft.sections.length ||
    draft.sections.some(
      (s) =>
        !present(s?.heading) ||
        !present(s.text) ||
        !Array.isArray(s.sources) ||
        !s.sources.every(present),
    )
  ) {
    throw new TypeError('執筆結果の形式が不正です')
  }
}

// Assemble the exact candidate reviewed and saved. Never let SEO replace body text or citations.
export function assemble(outputs: Outputs, factIds?: ReadonlySet<string>): Article {
  const { write } = outputs
  assertArticle(write)
  const seo = outputs.seo as { title: string; headings: string[] }
  const geo = outputs.geo as { question: string; answer: string; sources: string[] }
  if (
    !present(seo?.title) ||
    !Array.isArray(seo.headings) ||
    seo.headings.length !== write.sections.length ||
    !seo.headings.every(present)
  ) {
    throw new TypeError('SEO対策の見出しと本文の節が一致しません')
  }
  if (
    !present(geo?.question) ||
    !present(geo.answer) ||
    !Array.isArray(geo.sources) ||
    geo.sources.some((id) => !present(id) || (factIds && !factIds.has(id)))
  )
    throw new TypeError('GEO対策の出典または回答が不正です')
  const sections = write.sections.map((section, i) => ({ ...section, heading: seo.headings[i] }))
  if (geo.sources.length)
    sections.unshift({ heading: geo.question, text: geo.answer, sources: [...new Set(geo.sources)] })
  return { title: seo.title, sections }
}

// お客様の声は読者の質問の記録。校閲に渡す出典だけを店舗の事実に絞る。
export function forReview(draft: Article, voices: ReadonlySet<string>): Article {
  return {
    ...draft,
    sections: draft.sections.map((s) => ({ ...s, sources: s.sources.filter((id) => !voices.has(id)) })),
  }
}

type RunStep = (agent: Agent, outputs: Outputs) => Promise<unknown>

export async function runArticleAgents(
  runStep: RunStep,
  factIds?: ReadonlySet<string>,
  prepare: (article: Article) => Article = (article) => article,
): Promise<Article> {
  const outputs: Outputs = {}
  for (const agent of agents) {
    if (agent === review) outputs.write = prepare(assemble(outputs, factIds))
    outputs[agent.name] = await runStep(agent, { ...outputs })
  }
  if (afterReview(outputs.review, 0) === 'rewrite') {
    const corrected = await runStep(write, { ...outputs })
    assertArticle(corrected)
    outputs.write = prepare(corrected)
    delete outputs.review
    const second = await runStep(review, { ...outputs })
    if (afterReview(second, 1) === 'hold') throw rejection(second)
  }
  const draft = outputs.write
  assertArticle(draft)
  return draft
}
