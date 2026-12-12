import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { articleContext, type Signals } from '../ads/signals.ts'
import { afterReview, forReview, labels, runArticleAgents } from '../agents/index.ts'
import { cypher } from './neo4j.ts'
import { runAgent } from './nebius.ts'
import type { Research } from './workflow-input.ts'

const read = (file: string) => readFileSync(new URL('../graph/' + file, import.meta.url), 'utf8')
const evidenceQuery = read('evidence.cypher')
const saveQuery = read('article.cypher')

type Source = { id: string; text: string }
export type Evidence = {
  topic: string
  missing: boolean
  facts: Source[]
  voice: Source & { score: number }
  related: string[]
}
export type Section = { heading: string; text: string; sources: string[] }
export type Step = {
  agent: string
  name: string
  model: string
  status: 'running' | 'done'
  ms?: number
  score?: number
  verdict?: ReturnType<typeof afterReview>
  output?: unknown
}
export type Article = { id: string; title: string; body: string; sections: Section[] }

// Models wrap ids in prose ("facts: F2, F9") or invent them. Keep only ids that were handed over.
export function citedIds(cited: string[] | undefined, known: string[]) {
  const words = new Set((cited ?? []).join(' ').match(/[A-Za-z0-9]+/g))
  const allowed = new Set(known)
  return [...words].filter((id) => allowed.has(id))
}

export async function createArticle(
  queryId: string,
  onProgress: (steps: Step[]) => void = () => {},
  research?: Research,
  database?: string,
  sources?: Signals,
) {
  const [query] = await cypher<Record<string, unknown>>(
    `MATCH (c:Campaign)-[ad:TRIGGERED]->(q:Query {id: $queryId})-[organic:LANDS_ON]->(p:Page)
     RETURN q.text AS query, q.intent AS intent, p.title AS page, c.name AS campaign,
            properties(ad) AS ad, properties(organic) AS organic`,
    { queryId },
    database,
  )
  if (!query) throw new Error('検索語が見つかりません: ' + queryId)
  const evidence = await cypher<Evidence>(evidenceQuery, { queryId }, database)

  const context = articleContext(query, sources)
  const factIds = new Set(evidence.flatMap((e) => e.facts.map((f) => f.id)))
  const voices = new Set(evidence.map((e) => e.voice.id))
  const known = [...factIds, ...voices]
  const steps: Step[] = []
  const approved = await runArticleAgents(
    async (agent, outputs) => {
      const again = steps.some((step) => step.agent === agent.name)
      const suffix = !again ? '' : agent.name === 'review' ? '（2回目）' : '（書き直し）'
      const step: Step = {
        agent: agent.name,
        name: (labels[agent.name] ?? agent.name) + suffix,
        model: agent.model,
        status: 'running',
      }
      steps.push(step)
      onProgress(steps)
      const started = Date.now()
      const seen =
        agent.name === 'review'
          ? {
              ...outputs,
              write: forReview(outputs.write as Pick<Article, 'title' | 'sections'>, voices),
            }
          : outputs
      step.output = await runAgent(agent, { ...context, ...research, evidence, outputs: seen })
      if (agent.name === 'review') {
        step.verdict = afterReview(step.output, again ? 1 : 0)
        step.score = (step.output as { score: number }).score
      }
      step.ms = Date.now() - started
      step.status = 'done'
      onProgress(steps)
      return step.output
    },
    factIds,
    ({ title, sections }) => {
      if (research && sections.some((section) => section.sources.some((id) => !known.includes(id))))
        throw new Error('記事に取得していない出典IDが含まれています')
      return { title, sections: sections.map((s) => ({ ...s, sources: citedIds(s.sources, known) })) }
    },
  )
  const { title, sections: grounded } = approved
  const article: Article = {
    id: randomUUID(),
    title,
    body: grounded.map((s) => `## ${s.heading}\n\n${s.text}`).join('\n\n'),
    sections: grounded,
  }
  await cypher(
    saveQuery,
    {
      queryId,
      article,
      steps: steps.map((step, position) => ({ ...step, position, output: JSON.stringify(step.output) })),
    },
    database,
  )
  return { article, evidence, steps }
}
