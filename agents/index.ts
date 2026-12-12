import { passed, readReview, rejection, passingScore } from '../server/review.ts'
import type { Agent } from '../server/nebius.ts'
import { manager, plan, interview, outline, write, seo, geo, review } from '../seo/agents/definitions.ts'

export { analyze, manager, write, review, seo, geo } from '../seo/agents/definitions.ts'
export const agents = [manager, plan, interview, outline, write, seo, geo, review]
export const retrySteps = [write, review]
export const passScore = passingScore

type Section = { heading: string; text: string; sources: string[] }
type Article = { title: string; sections: Section[] }
type Outputs = Record<string, unknown>
type RunStep = (
  agent: Agent,
  outputs: Outputs,
  extra: { draft?: Article; issues?: string[] },
  suffix: string,
) => Promise<unknown>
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

export function afterReview(result: unknown, rewrites: number) {
  if (passed(readReview(result))) return 'human_review'
  return rewrites === 0 ? 'rewrite' : 'hold'
}

export function validateSequence(sequence: Agent[]) {
  const names = sequence.map((s) => s.name)
  const pos = names.indexOf('review')
  if (
    pos !== -1 &&
    (!names.includes('write') || pos !== names.length - 1 || names.lastIndexOf('write') > pos)
  )
    throw Error('review は write のあと、最後に置いてください')
}

export async function runArticleAgents(
  runStep: RunStep,
  factIds?: ReadonlySet<string>,
  prepare: (article: Article) => Article = (article) => article,
  sequence: Agent[] = agents,
): Promise<Article> {
  validateSequence(sequence)
  const outputs: Outputs = {}
  let last: unknown
  for (const agent of sequence) {
    if (agent.name !== 'review') {
      last = outputs[agent.name] = await runStep(agent, { ...outputs }, {}, '')
      continue
    }
    // The reviewer, rewrite and Neo4j must see the same complete, grounded copy.
    const raw = outputs.seo || outputs.geo ? assemble(outputs, factIds) : outputs.write
    assertArticle(raw)
    const draft = prepare(raw)
    const { write: _, ...context } = outputs
    const first = readReview(await runStep(agent, { ...context, write: draft }, {}, ''))
    if (passed(first)) return draft

    const writer = sequence.find((a) => a.name === 'write')!
    const rewritten = await runStep(writer, context, { draft, issues: first.issues }, '（書き直し）')
    assertArticle(rewritten)
    const corrected = prepare(rewritten)
    const second = readReview(await runStep(agent, { ...context, write: corrected }, {}, '（2回目）'))
    if (!passed(second)) throw rejection(second)
    return corrected
  }
  assertArticle(last)
  return prepare(last)
}
