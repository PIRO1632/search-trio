import { useEffect, useState } from 'react'
import { queries } from '../ads/metrics'
import './workflow.css'

type Mode = 'approval' | 'autonomous'
type Status =
  'queued' | 'researching' | 'awaiting_approval' | 'publishing' | 'published' | 'blocked' | 'monitored'
type Site = {
  id: string
  name: string
  destination: string
  mode: Mode
  queryIds: string[]
  maxPerWeek: number
  minScore: number
}
type Run = {
  id: string
  siteId: string
  queryId: string
  source: string
  reference: string
  start?: string
  end?: string
  availableAt?: string
  status: Status
  decision: { reason: string }
  steps: { name: string; status: string }[]
  article?: { title: string; body: string; score: number; revision: string; sources: string[] }
  publication?: { url: string; publishedAt: string }
  error?: string
  retry?: string
  publishMode?: Mode
}
type View = { sites: Site[]; runs: Run[]; inboxErrors: { file: string; error: string }[] }
const states: Record<Status, string> = {
  queued: '実行待ち',
  researching: 'リサーチ・原稿作成中',
  awaiting_approval: '承認待ち',
  publishing: '公開確認中',
  published: '公開済み',
  blocked: '要確認',
  monitored: '分析済み',
}
const modes: Record<Mode, string> = { approval: '承認モード', autonomous: '自走実行モード' }
const sources: Record<string, string> = {
  manual: '手動実行',
  'search-console': 'Search Console',
  analytics: 'アクセス分析',
  ads: '広告レポート',
  keywords: 'キーワード調査',
  weekly: '週次流入チェック',
}
const steps: Record<string, string> = {
  plan: '企画',
  interview: '根拠収集',
  outline: '構成',
  write: '執筆',
  review: '校閲',
}

class KeyRequired extends Error {}

async function request<T>(token: string, path = '', body?: unknown): Promise<T> {
  const response = await fetch('/api/workflows' + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  })
  if (response.status === 404) throw new Error('このサーバーでは公開ワークフローが未設定です。')
  const result = await response.json()
  if (response.status === 401) throw new KeyRequired(result.error)
  if (!response.ok) throw new Error(result.error ?? '公開ワークフローに接続できません。')
  return result
}
const errorText = (error: unknown) => (error instanceof Error ? error.message : '処理できませんでした。')

export function Workflow() {
  const [entered, setEntered] = useState('')
  const [token, setToken] = useState('')
  const [locked, setLocked] = useState(false)
  const [view, setView] = useState<View>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [picked, setPicked] = useState('')
  const [pickedQuery, setPickedQuery] = useState('')
  const [modeChoice, setModeChoice] = useState<Mode>()
  const site = view?.sites.find((item) => item.id === picked) ?? view?.sites[0]
  const queryId = site?.queryIds.includes(pickedQuery) ? pickedQuery : site?.queryIds[0]
  const selectedMode = modeChoice ?? site?.mode

  useEffect(() => {
    if (locked) return
    let active = true
    let pending = false
    const refresh = async () => {
      if (pending) return
      pending = true
      try {
        const data = await request<View>(token)
        if (active) setView(data)
      } catch (error) {
        if (!active) return
        if (error instanceof KeyRequired) setLocked(true)
        // 最初の確認で鍵が要るとわかっただけのときは、失敗として見せない
        if (token || !(error instanceof KeyRequired)) setError(errorText(error))
      } finally {
        pending = false
      }
    }
    void refresh()
    const timer = window.setInterval(refresh, 2500)
    return () => {
      active = false
      window.clearInterval(timer)
    }
  }, [token, locked])

  async function mutate(path: string, body: unknown) {
    setBusy(true)
    setError('')
    try {
      await request(token, path, body)
      setView(await request<View>(token))
    } catch (error) {
      setError(errorText(error))
    } finally {
      setBusy(false)
    }
  }
  async function importReport(file?: File) {
    if (!file) return
    try {
      if (file.size > 128_000) throw new Error('128KB以下のJSONを選んでください。')
      await mutate('', JSON.parse(await file.text()))
    } catch {
      setError('レポートのJSONを読み取れませんでした。')
    }
  }

  return (
    <div className="workflow">
      <div className="workflow-heading">
        <h1>公開ワークフロー</h1>
        {token && (
          <button
            className="secondary"
            disabled={busy}
            onClick={() => {
              setView(undefined)
              setToken('')
              setLocked(true)
              setModeChoice(undefined)
              setError('')
            }}
          >
            アクセスを終了
          </button>
        )}
      </div>
      {locked && (
        <form
          className="workflow-card workflow-controls"
          onSubmit={(event) => {
            event.preventDefault()
            setError('')
            setToken(entered.trim())
            setLocked(false)
            setEntered('')
          }}
        >
          <label>
            ワークフローのアクセスキー
            <input
              type="password"
              value={entered}
              onChange={(event) => setEntered(event.currentTarget.value)}
              required
            />
          </label>
          <button className="primary">開く</button>
        </form>
      )}
      {error && (
        <p role="alert" className="warning">
          {error}
        </p>
      )}
      {site && (
        <section className="workflow-card">
          <h2>サイトと実行モード</h2>
          <div className="workflow-controls">
            <label>
              対象サイト
              <select
                value={site.id}
                onChange={(event) => {
                  setPicked(event.currentTarget.value)
                  setModeChoice(undefined)
                }}
              >
                {view?.sites.map(({ id, name }) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              実行モード
              <select
                value={selectedMode}
                onChange={(event) => setModeChoice(event.currentTarget.value as Mode)}
              >
                <option value="approval">{modes.approval}</option>
                <option value="autonomous">{modes.autonomous}</option>
              </select>
            </label>
            <button
              className="secondary"
              disabled={busy || selectedMode === site.mode}
              onClick={() => void mutate('/sites/' + site.id, { mode: selectedMode })}
            >
              モードを保存
            </button>
          </div>
          <p>
            公開先 {site.destination} ・直近7日で最大{site.maxPerWeek}本・校閲{site.minScore}点以上
          </p>
          <p>
            {site.mode === 'approval'
              ? '校閲済み原稿の承認後に公開します。'
              : '条件を満たした原稿は、記事ごとの承認操作なしで公開します。'}
          </p>
          <div className="workflow-controls workflow-start">
            <label>
              記事にする検索語
              <select value={queryId} onChange={(event) => setPickedQuery(event.currentTarget.value)}>
                {site.queryIds.map((id) => (
                  <option key={id} value={id}>
                    {queries.find((query) => query.id === id)?.query ?? id}
                  </option>
                ))}
              </select>
            </label>
            <button
              className="primary"
              disabled={busy}
              onClick={() =>
                void mutate('', {
                  siteId: site.id,
                  queryId,
                  source: 'manual',
                  reference: '公開ワークフロー画面',
                  version: crypto.randomUUID(),
                })
              }
            >
              リサーチを開始
            </button>
            <label>
              レポートを取り込む
              <input
                type="file"
                accept=".json,application/json"
                disabled={busy}
                onChange={(event) => {
                  const file = event.currentTarget.files?.[0]
                  event.currentTarget.value = ''
                  void importReport(file)
                }}
              />
            </label>
          </div>
        </section>
      )}
      {view?.inboxErrors.map(({ file, error }) => (
        <p className="warning" key={file}>
          {file}　{error}
        </p>
      ))}
      {view && site && (
        <section className="workflow-list">
          <h2>実行履歴</h2>
          {!view.runs.some((run) => run.siteId === site.id) && <p>このサイトの実行履歴はありません。</p>}
          {view.runs
            .filter((run) => run.siteId === site.id)
            .map((run) => (
              <article className="workflow-card" key={run.id}>
                <header>
                  <h3>
                    {run.article?.title ??
                      queries.find((query) => query.id === run.queryId)?.query ??
                      run.queryId}
                  </h3>
                  <span className={'workflow-status ' + run.status}>{states[run.status]}</span>
                </header>
                <p>
                  {sources[run.source]}・{run.reference}
                  {run.start && `・${run.start}〜${run.end}`}
                </p>
                <p>{run.decision.reason}</p>
                {run.availableAt && run.status === 'queued' && (
                  <p>実行予定 {new Date(run.availableAt).toLocaleString('ja-JP')}</p>
                )}
                {!!run.steps.length && (
                  <ol className="workflow-steps" aria-label="進捗">
                    {run.steps.map((step, index) => (
                      <li key={index}>
                        {steps[step.name] ?? step.name} {step.status === 'done' ? '完了' : '実行中'}
                      </li>
                    ))}
                  </ol>
                )}
                {run.error && (
                  <p role="status" className="warning">
                    {run.error}
                  </p>
                )}
                {run.article && (
                  <details>
                    <summary>校閲済み原稿を確認（{run.article.score}点）</summary>
                    <pre>{run.article.body}</pre>
                    <p>根拠ID　{run.article.sources.join('、')}</p>
                  </details>
                )}
                {run.status === 'awaiting_approval' && run.article && (
                  <div className="workflow-controls">
                    <button
                      className="primary"
                      disabled={busy}
                      onClick={() =>
                        void mutate('/' + run.id + '/review', {
                          decision: 'approve',
                          revision: run.article?.revision,
                        })
                      }
                    >
                      この版を承認して公開
                    </button>
                    <button
                      className="secondary"
                      disabled={busy}
                      onClick={() =>
                        void mutate('/' + run.id + '/review', {
                          decision: 'reject',
                          revision: run.article?.revision,
                        })
                      }
                    >
                      差し戻す
                    </button>
                  </div>
                )}
                {run.retry && (
                  <button
                    className="secondary"
                    disabled={busy}
                    onClick={() => void mutate('/' + run.id + '/retry', {})}
                  >
                    {run.retry === 'publication' ? '公開を再確認' : '原稿を再生成'}
                  </button>
                )}
                {run.publication && (
                  <p>
                    <a
                      className="workflow-link"
                      href={run.publication.url}
                      target="_blank"
                      rel="noreferrer"
                    >
                      公開記事を開く
                    </a>
                    {'　'}
                    {new Date(run.publication.publishedAt).toLocaleString('ja-JP')}
                    {run.publishMode && '・' + modes[run.publishMode]}
                  </p>
                )}
              </article>
            ))}
        </section>
      )}
    </div>
  )
}
