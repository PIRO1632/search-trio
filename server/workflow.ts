import { createHash, randomUUID } from 'node:crypto'
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { resolve } from 'node:path'
import { analyze } from '../agents/index.ts'
import type { createArticle, Step } from './article.ts'
import { runAgent } from './nebius.ts'
import { passed, readReview } from './review.ts'
import { publishToCms } from './workflow-cms.ts'
import type { Edition, Publication } from './workflow-cms.ts'
import { decide, intake } from './workflow-input.ts'
import type { Decision, Mode, Site, WorkflowConfig, WorkflowInput } from './workflow-input.ts'

type Status =
  'queued' | 'researching' | 'awaiting_approval' | 'publishing' | 'published' | 'blocked' | 'monitored'
type Run = {
  id: string
  status: Status
  input: WorkflowInput
  decision: Decision
  createdAt: string
  steps: Omit<Step, 'agent' | 'output'>[]
  article?: Edition & { score: number; sources: string[] }
  approvedAt?: string
  publishMode?: Mode
  destination?: string
  before?: string
  attemptedAt?: string
  publication?: Publication
  error?: string
  retry?: 'generation' | 'publication'
}
type LocalPost = Edition & Publication
type State = { modes: Record<string, Mode>; runs: Record<string, Run>; posts: Record<string, LocalPost> }
const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex')
const titleOf = (site: Site) => (site.cms ? site.cms.publicOrigin : 'テスト用CMS')
const targetOf = (site: Site) => (site.cms ? site.cms.endpoint + ' ' + site.cms.publicOrigin : 'local')
const weekAgo = () => Date.now() - 7 * 86_400_000

export function createWorkflow(
  config: WorkflowConfig,
  generate: typeof createArticle,
  analyzeReport = (input: unknown) =>
    runAgent<{ action: string; reason: string; nextStep: string }>(analyze, input),
) {
  mkdirSync(config.stateDir, { recursive: true, mode: 0o700 })
  const file = resolve(config.stateDir, 'state.json')
  let state: State = existsSync(file)
    ? JSON.parse(readFileSync(file, 'utf8'))
    : { modes: {}, runs: {}, posts: {} }
  let ticking: Promise<void> | undefined
  let recovered = false
  let inboxErrors = new Map<string, string>()

  function save(update: Partial<State>) {
    const next = { ...state, ...update }
    const temporary = file + '.' + randomUUID()
    writeFileSync(temporary, JSON.stringify(next), { mode: 0o600 })
    renameSync(temporary, file)
    state = next
  }
  function set(run: Run, patch: Partial<Run>) {
    const updated = { ...run, ...patch }
    save({ runs: { ...state.runs, [run.id]: updated } })
    return updated
  }
  function block(run: Run, error: string, retry: Run['retry']) {
    return set(run, { status: 'blocked', error, retry })
  }
  function submit(value: unknown) {
    const input = intake(value, config.sites)
    const { siteId, queryId, source, start, end, version } = input
    const id = hash([siteId, queryId, source, start, end, version])
    const existing = state.runs[id]
    if (existing) return existing
    const decision = decide(input)
    const run: Run = {
      id,
      status:
        decision.action === 'create' || (source === 'weekly' && decision.action === 'monitor')
          ? 'queued'
          : 'monitored',
      input,
      decision,
      createdAt: new Date().toISOString(),
      steps: [],
    }
    return set(run, {})
  }
  const findSite = (siteId: string) => config.sites.find((site) => site.id === siteId)
  const modeOf = (site: Site) => (Object.hasOwn(state.modes, site.id) ? state.modes[site.id] : site.mode)
  const keyOf = (run: Run) => hash([run.input.siteId, run.input.queryId])
  const onSameTarget = (one: Run, other: Run) => keyOf(one) === keyOf(other)

  function approve(id: string, revision: unknown, decision: unknown) {
    const run = Object.hasOwn(state.runs, id) ? state.runs[id] : undefined
    if (!run || run.status !== 'awaiting_approval' || !run.article || revision !== run.article.revision)
      throw new Error('表示中の原稿を読み直してから承認してください。')
    if (decision === 'reject')
      return block(run, 'この版は差し戻されました。再生成して次の版を確認してください。', 'generation')
    if (decision !== 'approve') throw new Error('承認または差し戻しを指定してください。')
    return set(run, {
      status: 'publishing',
      approvedAt: new Date().toISOString(),
      publishMode: 'approval',
      error: undefined,
      retry: undefined,
    })
  }

  function retry(id: string) {
    const run = Object.hasOwn(state.runs, id) ? state.runs[id] : undefined
    if (!run || run.status !== 'blocked' || !run.retry)
      throw new Error('再実行できる状態ではありません。')
    return run.retry === 'publication'
      ? set(run, { status: 'publishing', error: undefined, retry: undefined })
      : set(run, {
          status: 'queued',
          article: undefined,
          steps: [],
          approvedAt: undefined,
          publishMode: undefined,
          destination: undefined,
          before: undefined,
          attemptedAt: undefined,
          error: undefined,
          retry: undefined,
        })
  }

  function setMode(siteId: string, mode: Mode) {
    if (!findSite(siteId)) throw new Error('対象サイトがありません。')
    save({ modes: { ...state.modes, [siteId]: mode } })
  }

  async function generateEdition(run: Run, site: Site) {
    run = set(run, { status: 'researching' })
    try {
      let research = run.input.research
      if (run.input.source === 'weekly') {
        const { previous, current, page, queryId } = run.input
        const comparison = (metrics: typeof current) => ({
          ...metrics,
          organic: metrics?.clicks,
          page,
          id: queryId,
        })
        const finding = await analyzeReport({
          previous: comparison(previous),
          current: comparison(current),
        })
        const expected = run.decision.action === 'create' ? 'replan' : 'monitor'
        if (
          finding.action !== expected ||
          typeof finding.nextStep !== 'string' ||
          !finding.nextStep.trim()
        )
          return block(run, '週次分析の結果を確認できませんでした。', 'generation')
        run = set(run, {
          decision: {
            ...run.decision,
            reason: decide(run.input).reason + ' ' + finding.nextStep.slice(0, 500),
          },
        })
        if (expected === 'monitor') return set(run, { status: 'monitored' })
        research = { ...research, nextStep: finding.nextStep }
      }
      if (site.research) {
        const token = process.env[site.research.tokenEnv]
        if (!token) return block(run, '調査APIの接続トークンを設定してください。', 'generation')
        const endpoint = new URL(site.research.endpoint)
        endpoint.searchParams.set('queryId', run.input.queryId)
        endpoint.searchParams.set('siteId', site.id)
        const response = await fetch(endpoint, {
          headers: { authorization: 'Bearer ' + token, accept: 'application/json' },
          redirect: 'error',
          signal: AbortSignal.timeout(15_000),
        })
        if (!response.ok) return block(run, '関連語と検索結果の取得に失敗しました。', 'generation')
        const fetched = intake({ ...run.input, research: await response.json() }, config.sites).research
        research = { ...research, keywords: fetched.keywords, searchResults: fetched.searchResults }
      }
      if (site.cms && (!research.keywords?.length || !research.searchResults?.length))
        return block(
          run,
          '関連語と自然検索結果が不足しているため、公開用のリサーチを完了できません。',
          'generation',
        )
      const { article, steps } = await generate(
        run.input.queryId,
        (steps) => {
          run = set(run, {
            steps: steps.map(({ name, model, status, ms }) => ({ name, model, status, ms })),
          })
        },
        { research, database: site.cms?.neo4jDatabase },
      )
      const verdict = readReview(
        steps
          .slice()
          .reverse()
          .find((step) => step.agent === 'review')?.output,
      )
      const sources = [...new Set(article.sections.flatMap((section) => section.sources))]
      if (!passed(verdict) || verdict.score < site.minScore || !sources.length)
        return block(run, '校閲の合格点または本文の出典を確認できませんでした。', 'generation')
      const edition = {
        title: article.title,
        body: article.body,
        score: verdict.score,
        sources,
        revision: hash([run.id, article.id, article.title, article.body, sources]),
      }
      return modeOf(site) === 'approval'
        ? set(run, { status: 'awaiting_approval', article: edition })
        : set(run, { status: 'publishing', article: edition, publishMode: 'autonomous' })
    } catch (error) {
      console.error('公開ワークフローの原稿作成に失敗:', error)
      return block(
        run,
        '原稿作成または再校閲に失敗しました。工程を確認して再生成してください。',
        'generation',
      )
    }
  }

  async function publish(run: Run, site: Site) {
    const edition = run.article
    if (!edition || edition.score < site.minScore || !edition.sources.length)
      return block(run, '公開できる原稿と出典がそろっていません。', 'generation')
    if (run.destination && run.destination !== targetOf(site))
      return block(run, '公開先が変更されました。前の公開先の結果を確認してください。', undefined)
    if (run.publishMode === 'autonomous' && modeOf(site) === 'approval')
      return set(run, { status: 'awaiting_approval', publishMode: undefined })
    if (!run.approvedAt && run.publishMode !== 'autonomous')
      return set(run, { status: 'awaiting_approval' })
    if (!site.queryIds.includes(run.input.queryId))
      return block(run, '現在のサイト設定ではこの検索語の記事を公開できません。', 'publication')

    const others = Object.values(state.runs).filter(
      (item) => item.id !== run.id && item.input.siteId === site.id,
    )
    const latest = others
      .filter(
        (item) => onSameTarget(item, run) && item.destination === targetOf(site) && item.publication,
      )
      .sort((a, b) => b.publication!.publishedAt.localeCompare(a.publication!.publishedAt))[0]
    if (latest && latest.createdAt > run.createdAt)
      return block(run, '同じ記事の新しい版が公開されています。', undefined)
    if (
      others.some(
        (item) =>
          onSameTarget(item, run) &&
          item.attemptedAt &&
          !item.publication &&
          item.destination === targetOf(site),
      )
    )
      return block(run, '同じ記事の先行する公開結果を確認してください。', 'publication')
    // 送信結果が不明な公開枠も、再確認が済むまで確保する。
    const used = others.filter((item) => {
      const time = item.publication?.publishedAt ?? item.attemptedAt
      return time && Date.parse(time) > weekAgo()
    }).length
    if (!run.attemptedAt && used >= site.maxPerWeek)
      return block(run, 'このサイトの直近7日間の公開上限に達しました。', 'publication')

    if (!run.attemptedAt)
      run = set(run, {
        attemptedAt: new Date().toISOString(),
        destination: targetOf(site),
        before: latest?.publication?.revision,
      })
    const key = keyOf(run)
    const { title, body, revision } = edition
    try {
      if (site.cms) {
        const approved = Boolean(run.approvedAt)
        const publication = await publishToCms(
          site.cms,
          key,
          { title, body, revision },
          run.before,
          () => approved || modeOf(site) === 'autonomous',
        )
        if (!publication) return set(run, { status: 'awaiting_approval', publishMode: undefined })
        return set(run, { status: 'published', publication, error: undefined, retry: undefined })
      }
      const post = state.posts[key]
      if (post?.revision !== revision && post?.revision !== run.before)
        return block(run, 'テスト用CMSの公開済み原稿が変わりました。', undefined)
      const publication = { revision, url: '/published/' + key, publishedAt: new Date().toISOString() }
      const published: Run = {
        ...run,
        status: 'published',
        publication,
        error: undefined,
        retry: undefined,
      }
      save({
        posts: { ...state.posts, [key]: { title, body, ...publication } },
        runs: { ...state.runs, [run.id]: published },
      })
      return published
    } catch (error) {
      console.error('CMS公開に失敗:', error)
      return block(
        run,
        'CMSで公開を確認できませんでした。接続と公開先を確認し、同じ版を再確認してください。',
        'publication',
      )
    }
  }

  function scanInbox() {
    if (!config.inbox) return
    try {
      const nextErrors = new Map<string, string>()
      for (const name of readdirSync(config.inbox).filter((name) => name.endsWith('.json'))) {
        try {
          const path = resolve(config.inbox, name)
          const info = statSync(path)
          if (!info.isFile() || info.size > 128_000)
            throw new Error('入力ファイルのサイズを確認してください。')
          submit(JSON.parse(readFileSync(path, 'utf8')))
        } catch (error) {
          nextErrors.set(
            name,
            error instanceof SyntaxError ? 'JSONの形式を確認してください。' : (error as Error).message,
          )
        }
      }
      inboxErrors = nextErrors
    } catch {
      inboxErrors = new Map([['受け取りフォルダ', '入力フォルダを読み取れません。']])
    }
  }

  function tick(scan = false) {
    if (ticking) return ticking
    ticking = (async () => {
      if (!recovered) {
        for (const run of Object.values(state.runs)) {
          if (run.status === 'researching')
            block(run, '原稿作成中にサーバーが停止しました。', 'generation')
        }
        recovered = true
      }
      if (scan) scanInbox()
      for (const snapshot of Object.values(state.runs)) {
        let run = state.runs[snapshot.id]
        const site = findSite(run.input.siteId)
        if (!site) continue
        if (
          run.status === 'queued' &&
          (!run.input.availableAt || Date.parse(run.input.availableAt) <= Date.now())
        )
          run = await generateEdition(run, site)
        if (run.status === 'publishing') await publish(run, site)
      }
    })().finally(() => {
      ticking = undefined
    })
    return ticking
  }

  return {
    tick,
    submit,
    approve,
    retry,
    setMode,
    post: (key: string) => (/^[a-f0-9]{64}$/.test(key) ? state.posts[key] : undefined),
    view: () => ({
      sites: config.sites.map((site) => ({
        id: site.id,
        name: site.name,
        destination: titleOf(site),
        mode: modeOf(site),
        queryIds: site.queryIds,
        minScore: site.minScore,
        maxPerWeek: site.maxPerWeek,
      })),
      runs: Object.values(state.runs)
        .reverse()
        .map(
          ({
            id,
            input,
            status,
            createdAt,
            decision,
            steps,
            article,
            publication,
            error,
            retry,
            publishMode,
          }) => ({
            id,
            source: input.source,
            queryId: input.queryId,
            siteId: input.siteId,
            reference: input.reference,
            start: input.start,
            end: input.end,
            availableAt: input.availableAt,
            status,
            createdAt,
            decision,
            steps,
            article,
            publication,
            error,
            retry,
            publishMode,
          }),
        ),
      inboxErrors: [...inboxErrors].map(([file, error]) => ({ file, error })),
    }),
  }
}
