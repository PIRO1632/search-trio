import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { agents as defaultAgents } from '../agents/index.ts'
import { cypher } from './neo4j.ts'
import { runAgent } from './nebius.ts'
import type { Agent } from './nebius.ts'
import { passed, readReview, rejection } from './review.ts'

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
  output?: unknown
}
export type Article = { id: string; title: string; body: string; sections: Section[] }

// Models wrap ids in prose ("facts: F2, F9") or invent them. Keep only ids that were handed over.
export function citedIds(cited: string[] | undefined, known: string[]) {
  const words = new Set((cited ?? []).join(' ').match(/[A-Za-z0-9]+/g))
  return [...new Set(known)].filter((id) => words.has(id))
}

// review のあとに write があると、校閲を通らない原稿が保存される
function writerOf(agents: Agent[]) {
  const names = agents.map(({ name }) => name)
  const write = names.lastIndexOf('write')
  const review = names.indexOf('review')
  if (review !== -1 && (write === -1 || write > review))
    throw new Error('review は write のあとに置いてください')
  return agents[write]
}

export async function createArticle(
  queryId: string,
  onProgress: (steps: Step[]) => void = () => {},
  agents: Agent[] = defaultAgents,
) {
  const writer = writerOf(agents)
  const [query] = await cypher<Record<string, unknown>>(
    `MATCH (c:Campaign)-[ad:TRIGGERED]->(q:Query {id: $queryId})-[organic:LANDS_ON]->(p:Page)
     RETURN q.text AS query, q.intent AS intent, p.title AS page, c.name AS campaign,
            properties(ad) AS ad, properties(organic) AS organic`,
    { queryId },
  )
  if (!query) throw new Error('検索語が見つかりません: ' + queryId)
  const evidence = await cypher<Evidence>(evidenceQuery, { queryId })

  const steps: Step[] = []
  const outputs: Record<string, unknown> = {}
  async function run(agent: Agent, suffix = '', extra: object = {}) {
    const name = (agent.label ?? agent.name) + suffix
    const step: Step = { agent: agent.name, name, model: agent.model, status: 'running' }
    steps.push(step)
    onProgress(steps)
    // 前回の校閲が見えると、直した原稿を見ずに同じ指摘と点数を繰り返しやすい
    const { [agent.name]: _previous, ...others } = outputs
    const started = Date.now()
    step.output = outputs[agent.name] = await runAgent(agent, {
      ...query,
      evidence,
      outputs: others,
      ...extra,
    })
    step.ms = Date.now() - started
    step.status = 'done'
    onProgress(steps)
    return step.output
  }

  let reviewed = false
  for (const agent of agents) {
    const output = await run(agent)
    if (agent.name !== 'review') continue
    reviewed = true
    const first = readReview(output)
    if (passed(first)) continue
    await run(writer, '（書き直し）', { draft: outputs.write, issues: first.issues })
    const second = readReview(await run(agent, '（2回目）'))
    if (!passed(second)) throw rejection(second)
  }

  const { title, sections } = (reviewed ? outputs.write : steps.at(-1)?.output) as {
    title: string
    sections: Section[]
  }
  if (!title || !sections?.length)
    throw new Error('記事を書くエージェントは title と sections を返してください')
  const known = evidence.flatMap((e) => [...e.facts.map((f) => f.id), e.voice.id])
  const grounded = sections.map((s) => ({ ...s, sources: citedIds(s.sources, known) }))
  const article: Article = {
    id: randomUUID(),
    title,
    body: grounded.map((s) => `## ${s.heading}\n\n${s.text}`).join('\n\n'),
    sections: grounded,
  }
  await cypher(saveQuery, {
    queryId,
    article,
    steps: steps.map((step, position) => ({ ...step, position, output: JSON.stringify(step.output) })),
  })
  return { article, evidence, steps }
}
