import { readSignals, type Signals } from '../ads/signals.ts'
import type { Article, Evidence, Step } from './article.ts'
import { cypher } from './neo4j.ts'

export type Job = {
  status: 'queued' | 'running' | 'done' | 'error'
  steps: Omit<Step, 'agent' | 'output'>[]
  article?: Omit<Article, 'id'>
  evidence?: Evidence[]
  error?: string
}
export type Waiting = { id: string; queryId: string; sources?: Signals }
export type JobStore = {
  add(job: Waiting & { createdAt: number }): Promise<void>
  start(id: string): Promise<void>
  finish(id: string, job: Job, articleId?: string): Promise<void>
  find(id: string): Promise<Job | undefined>
  resume(): Promise<Waiting[]>
}

// 同じ Aura を複数のサーバーで使うため、serverId で自分の Job だけを見分ける
export function neo4jJobs(serverId: string): JobStore {
  return {
    async add({ id, queryId, createdAt, sources }) {
      const saved = await cypher(
        `MATCH (q:Query {id: $queryId})
         CREATE (j:Job {id: $id, queryId: $queryId, server: $serverId, status: 'queued', sources: $sources,
                        createdAt: datetime({epochMillis: $createdAt})})-[:FOR]->(q)
         RETURN j.id AS id`,
        { id, queryId, serverId, createdAt, sources: sources ? JSON.stringify(sources) : null },
      )
      if (!saved.length) throw new Error('検索語が Neo4j にありません: ' + queryId)
    },
    async start(id) {
      await cypher(`MATCH (j:Job {id: $id}) SET j.status = 'running'`, { id })
    },
    async finish(id, { status, steps, article, evidence, error }, articleId) {
      await cypher(
        `MATCH (j:Job {id: $id})
         SET j.status = $status, j.steps = $steps, j.result = $result, j.error = $error, j.sources = null
         WITH j
         MATCH (a:Article {id: $articleId})
         MERGE (j)-[:MADE]->(a)`,
        {
          id,
          status,
          // Neo4j のプロパティには入れ子のデータを入れられない
          steps: JSON.stringify(steps),
          result: article ? JSON.stringify({ article, evidence }) : null,
          error: error ?? null,
          articleId: articleId ?? null,
        },
      )
    },
    async find(id) {
      const [row] = await cypher<{
        status: Job['status']
        steps: string | null
        result: string | null
        error: string | null
      }>(
        `MATCH (j:Job {id: $id})
         RETURN j.status AS status, j.steps AS steps, j.result AS result, j.error AS error`,
        { id },
      )
      return (
        row && {
          status: row.status,
          steps: JSON.parse(row.steps ?? '[]'),
          ...JSON.parse(row.result ?? '{}'),
          error: row.error ?? undefined,
        }
      )
    },
    async resume() {
      // やり直すと Nebius のクレジットを二重に使うため、途中だった Job は再開しない
      await cypher(
        `MATCH (j:Job {server: $serverId, status: 'running'}) SET j.status = 'error', j.error = $error, j.sources = null`,
        { serverId, error: 'サーバーが止まったため、記事を作れませんでした。もう一度お試しください。' },
      )
      const rows = await cypher<{ id: string; queryId: string; sources?: string }>(
        `MATCH (j:Job {server: $serverId, status: 'queued'})
         RETURN j.id AS id, j.queryId AS queryId, j.sources AS sources ORDER BY j.createdAt`,
        { serverId },
      )
      return rows.map(({ id, queryId, sources }) => ({
        id,
        queryId,
        ...(sources ? { sources: readSignals(JSON.parse(sources)) } : {}),
      }))
    },
  }
}
