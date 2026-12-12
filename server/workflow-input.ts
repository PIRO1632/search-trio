import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

export type Mode = 'approval' | 'autonomous'
export type Site = {
  id: string
  name: string
  mode: Mode
  queryIds: string[]
  maxPerWeek: number
  minScore: number
  cms?: { endpoint: string; publicOrigin: string; tokenEnv: string; neo4jDatabase: string }
  research?: { endpoint: string; tokenEnv: string }
}
export type WorkflowConfig = { stateDir: string; inbox?: string; sites: Site[] }
const sources = ['manual', 'search-console', 'analytics', 'ads', 'keywords', 'weekly'] as const
type Source = (typeof sources)[number]
export type Research = {
  nextStep?: string
  keywords?: string[]
  searchResults?: { title: string; url: string; snippet: string }[]
  reports?: { source: Source; reference: string; start?: string; end?: string; current?: Metrics }
}
type Metrics = {
  clicks?: number
  impressions?: number
  position?: number
  sessions?: number
  leads?: number
  cost?: number
}
export type WorkflowInput = {
  siteId: string
  queryId: string
  source: Source
  reference: string
  start?: string
  end?: string
  availableAt?: string
  version: string
  page?: string
  previous?: Metrics
  current?: Metrics
  research: Research
}

const record = (input: unknown) =>
  input && typeof input === 'object' && !Array.isArray(input) ? (input as Record<string, unknown>) : {}
const string = (value: unknown, size = 200) =>
  typeof value === 'string' && value.trim() && value.length <= size ? value.trim() : undefined
const date = (value: unknown) =>
  typeof value === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) &&
  new Date(value).toISOString().slice(0, 10) === value
    ? value
    : undefined
const id = (value: unknown) => typeof value === 'string' && /^[a-z0-9-]{1,64}$/.test(value)
const webUrl = (value: unknown, https = false) => {
  if (typeof value !== 'string' || value.length > 1000 || !URL.canParse(value)) return
  const url = new URL(value)
  if (
    (url.protocol === 'https:' || (!https && url.protocol === 'http:')) &&
    !url.username &&
    !url.password
  )
    return url
}
export function isMode(value: unknown): value is Mode {
  return value === 'approval' || value === 'autonomous'
}

const metricsKeys = ['clicks', 'impressions', 'position', 'sessions', 'leads', 'cost'] as const
function metrics(value: unknown): Metrics | undefined {
  const entry = record(value)
  const result: Metrics = {}
  if (value === undefined) return
  if (value === null || typeof value !== 'object' || Array.isArray(value))
    throw new Error('レポートの指標を確認してください。')
  for (const key of metricsKeys) {
    const number = entry[key]
    if (number === undefined) continue
    if (
      typeof number !== 'number' ||
      !Number.isFinite(number) ||
      number < 0 ||
      (key === 'position' && number < 1)
    )
      throw new Error('レポートの指標を確認してください。')
    result[key] = number
  }
  return result
}

export function intake(value: unknown, sites: Site[]): WorkflowInput {
  const row = record(value)
  const site = sites.find((item) => item.id === row.siteId)
  const queryId = site?.queryIds.find((candidate) => candidate === row.queryId)
  const source = sources.find((candidate) => candidate === row.source)
  const reference = string(row.reference)
  const version = string(row.version, 80)
  if (!site || !queryId || !source || !reference || !version)
    throw new Error('サイト、検索語、データ元、出典、版を確認してください。')

  const start = date(row.start)
  const end = date(row.end)
  if (source !== 'manual' && (!start || !end || start > end))
    throw new Error('対象期間の開始日と終了日を指定してください。')
  if (source === 'weekly' && Date.parse(end!) - Date.parse(start!) !== 6 * 86_400_000)
    throw new Error('週次チェックは7日間を指定してください。')
  const availableAt = string(row.availableAt, 30)
  if (
    row.availableAt !== undefined &&
    (!availableAt ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(availableAt) ||
      !Number.isFinite(Date.parse(availableAt)))
  )
    throw new Error('実行予定時刻はUTCのISO日時で指定してください。')

  const page = string(row.page, 500)
  const previous = metrics(row.previous)
  const current = metrics(row.current)
  const raw = record(row.research)
  const keywords = Array.isArray(raw.keywords)
    ? ([
        ...new Set(
          raw.keywords
            .slice(0, 30)
            .map((keyword) => string(keyword))
            .filter(Boolean),
        ),
      ] as string[])
    : []
  const searchResults = Array.isArray(raw.searchResults)
    ? raw.searchResults.slice(0, 10).flatMap((item) => {
        const result = record(item)
        const title = string(result.title)
        const url = webUrl(result.url)
        return title && url ? [{ title, url: url.href, snippet: string(result.snippet, 500) ?? '' }] : []
      })
    : []
  return {
    siteId: site.id,
    queryId,
    source,
    reference,
    version,
    start,
    end,
    availableAt,
    page,
    previous,
    current,
    research: { keywords, searchResults, reports: { source, reference, start, end, current } },
  }
}

export function loadWorkflowConfig(file: string, queryIds: Set<string>): WorkflowConfig {
  const base = resolve(file, '..')
  const config = record(JSON.parse(readFileSync(file, 'utf8')))
  if (!Array.isArray(config.sites) || !config.sites.length) throw new Error('公開先の設定がありません。')
  const sites = config.sites.map((setting): Site => {
    const row = record(setting)
    const name = string(row.name)
    if (
      !id(row.id) ||
      !name ||
      !Array.isArray(row.queryIds) ||
      !row.queryIds.length ||
      row.queryIds.some((queryId) => !id(queryId) || (row.cms === undefined && !queryIds.has(queryId)))
    )
      throw new Error('公開先のID、名前、対象検索語を確認してください。')
    const mode = row.mode ?? 'approval'
    const maxPerWeek = Number(row.maxPerWeek ?? 1)
    const minScore = Number(row.minScore ?? 95)
    if (
      !isMode(mode) ||
      !Number.isInteger(maxPerWeek) ||
      maxPerWeek < 1 ||
      !Number.isInteger(minScore) ||
      minScore < 95 ||
      minScore > 100
    )
      throw new Error('公開モード、週の公開上限、校閲の合格点を確認してください。')
    let cms: Site['cms']
    if (row.cms !== undefined) {
      const target = record(row.cms)
      const endpoint = webUrl(target.endpoint, true)
      const publicUrl = webUrl(target.publicOrigin, true)
      const tokenEnv = string(target.tokenEnv, 100)
      const neo4jDatabase = string(target.neo4jDatabase, 63)
      if (
        !endpoint ||
        endpoint.search ||
        endpoint.hash ||
        !publicUrl ||
        publicUrl.href !== publicUrl.origin + '/' ||
        !tokenEnv ||
        !/^[A-Z_][A-Z_0-9]*$/.test(tokenEnv) ||
        !neo4jDatabase ||
        !/^[a-z][a-z0-9.-]*$/.test(neo4jDatabase)
      )
        throw new Error(
          'CMSの接続先、公開オリジン、トークンの環境変数名、対象サイトのNeo4jデータベースを確認してください。',
        )
      cms = {
        endpoint: endpoint.href.replace(/\/$/, ''),
        publicOrigin: publicUrl.origin,
        tokenEnv,
        neo4jDatabase,
      }
    }
    let research: Site['research']
    if (row.research !== undefined) {
      const provider = record(row.research)
      const endpoint = webUrl(provider.endpoint, true)
      const tokenEnv = string(provider.tokenEnv, 100)
      if (!endpoint || endpoint.hash || !tokenEnv || !/^[A-Z_][A-Z_0-9]*$/.test(tokenEnv))
        throw new Error('調査APIのURLとトークンの環境変数名を確認してください。')
      research = { endpoint: endpoint.href, tokenEnv }
    }
    return {
      id: row.id as string,
      name,
      mode,
      queryIds: [...new Set(row.queryIds)],
      maxPerWeek,
      minScore,
      cms,
      research,
    }
  })
  if (new Set(sites.map((site) => site.id)).size !== sites.length)
    throw new Error('公開先IDが重複しています。')
  const databases = sites.flatMap((site) => (site.cms ? [site.cms.neo4jDatabase] : []))
  if (new Set(databases).size !== databases.length)
    throw new Error('外部CMSごとに別のNeo4jデータベースを指定してください。')
  return {
    stateDir: resolve(base, string(config.stateDir, 1000) ?? 'data/workflow'),
    inbox: config.inbox ? resolve(base, String(config.inbox)) : undefined,
    sites,
  }
}

export type Decision = { action: 'create' | 'monitor' | 'insufficient'; reason: string }
export function decide(input: WorkflowInput): Decision {
  const { source, previous, current, research, page } = input
  const result = (action: Decision['action'], reason: string): Decision => ({ action, reason })
  if (source === 'manual') return result('create', '担当者による記事作成依頼。')
  if (source === 'keywords')
    return research.searchResults?.length && research.keywords?.length
      ? result('create', '関連語と自然検索の結果から記事候補を選定。')
      : result('insufficient', '関連語と自然検索結果の両方が必要です。')
  if (source === 'ads') {
    if (current?.leads === undefined || current.clicks === undefined || !current.impressions)
      return result('insufficient', '広告由来の問い合わせと自然検索の表示・クリックが必要です。')
    return current.leads > 0 && current.clicks / current.impressions < 0.05
      ? result('create', '広告で問い合わせがあり、自然検索のCTRが5%未満。')
      : result('monitor', '今回の広告実績は記事作成の条件に該当しません。')
  }
  if (!page || !previous || !current)
    return result('insufficient', '同じページの前期・当期の実績が必要です。')
  const comparisons =
    source === 'analytics' ? (['sessions'] as const) : (['clicks', 'position'] as const)
  const available = comparisons.filter(
    (key) => previous[key] !== undefined && current[key] !== undefined,
  )
  if (!available.length) return result('insufficient', '比較できる実績がありません。')
  return available.some((key) =>
    key === 'position' ? current[key]! > previous[key]! : current[key]! < previous[key]!,
  )
    ? result('create', '流入の減少または平均掲載順位の悪化を検出。改善候補を調査します。')
    : result('monitor', '比較可能な流入指標は維持または改善しています。')
}
