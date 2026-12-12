import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import {
  ArrowRight,
  Check,
  ChevronRight,
  CircleAlert,
  Clock3,
  LoaderCircle,
  RotateCcw,
  Square,
} from 'lucide-react'
import { agents, analyze, manager, review, write, retrySteps } from '../agents'
import { queries } from '../ads/metrics'
import { guide } from './agentGuide'
import { offline, type ArticleJob } from './useArticleJob'

type Job = ArticleJob['job']
const nameOf = (name: string) => guide.find((a) => a.name === name)?.short ?? name

export function runningStep(job: Job) {
  return job?.status === 'running' ? job.steps.find((s) => s.status === 'running') : undefined
}

function Elapsed({ started, ended }: { started: number; ended?: number }) {
  const [, refresh] = useState(0)
  useEffect(() => {
    if (ended) return
    const timer = setInterval(() => refresh((t) => t + 1), 1000)
    return () => clearInterval(timer)
  }, [ended])
  const seconds = Math.max(0, Math.floor(((ended ?? Date.now()) - started) / 1000))
  return (
    <small className="elapsed">
      <Clock3 size={14} /> {ended ? '所要' : '経過'} {seconds}秒
    </small>
  )
}

const states = {
  waiting: ['待機', Clock3],
  running: ['実行中', LoaderCircle],
  done: ['完了', Check],
  error: ['エラー', CircleAlert],
  returned: ['差し戻し', RotateCcw],
  hold: ['保存保留', CircleAlert],
  unknown: ['未確認', CircleAlert],
  skipped: ['未実行', Clock3],
} as const

const members = agents.filter((a) => a.name !== manager.name)
const orderOf = (name: string) => members.findIndex((a) => a.name === name) + 1
const flowVars = {
  '--count': members.length,
  '--write': orderOf(write.name),
  '--review': orderOf(review.name),
} as CSSProperties

function Timeline({ job, retry, full }: { job: Job; retry: boolean; full: boolean }) {
  const sequence = retry ? [...agents, ...retrySteps] : agents
  const rejected = retry || job?.steps.some((s) => s.verdict === 'rewrite')
  const returnPath = (
    <li key="return" className={'returnPath' + (rejected ? ' active' : '') + (retry ? ' toRetry' : '')}>
      <span>{rejected ? '不合格のため1回だけ書き直し' : '不合格なら1回だけ書き直し'}</span>
    </li>
  )
  const flow = (
    <ol className="agentFlow" aria-label="記事作成の工程" style={flowVars}>
      {sequence.map(({ name }, index) => {
        const second = index >= agents.length
        const step = job?.steps.filter((s) => s.name === name)[second ? 1 : 0]
        let state: keyof typeof states = job?.ended ? 'skipped' : 'waiting'
        if (step?.status === 'done') {
          state =
            step.verdict === 'hold'
              ? 'hold'
              : step.verdict === 'rewrite' || (retry && !second && name === review.name)
                ? 'returned'
                : 'done'
        } else if (step) {
          // A failed server job may leave its last step marked running.
          state =
            job?.status === 'error' || step.status === 'error'
              ? 'error'
              : job?.status === 'running'
                ? 'running'
                : 'unknown'
        }
        const [label, Icon] = states[state]
        const order = orderOf(name)
        const place = second ? 'retry' : order ? 'member' : 'lead'
        const stage = (
          <li
            key={index}
            className={['stage', state, place, name].join(' ')}
            style={{ '--order': order } as CSSProperties}
            aria-current={state === 'running' ? 'step' : undefined}
            title={step && [step.model, step.ms != null ? step.ms + ' ms' : ''].join(' ')}
          >
            <span>
              <Icon size={16} />
            </span>
            <div>
              <b>
                {place === 'member' && <i className="order">{order}</i>}
                {second && '再'}
                {nameOf(name)}
              </b>
              <small>
                {job?.demo && state === 'running' ? '再生中' : label}
                {step?.score != null && <b className="reviewScore">{step.score}点</b>}
                {step?.ms != null && (
                  <time dateTime={'PT' + step.ms / 1000 + 'S'}>
                    {step.ms < 1000 ? step.ms + 'ms' : (step.ms / 1000).toFixed(1) + '秒'}
                  </time>
                )}
              </small>
            </div>
            {order > 0 && index < sequence.length - 1 && (
              <ChevronRight className="flowArrow" size={15} />
            )}
          </li>
        )
        return !second && name === review.name ? [stage, returnPath] : stage
      })}
      {full && (
        <li className="feedbackPath">
          <i />
          <span>
            <b>{nameOf(analyze.name)}</b>
            <small>公開後・手動。結果を次の記事で統括へ</small>
          </span>
        </li>
      )}
    </ol>
  )
  return (
    <div className="flowMap">
      {full && <p>統括が全担当に指示し、番号順に1つずつ動きます。</p>}
      {flow}
    </div>
  )
}

function headline(job: Job, retry: boolean) {
  if (!job) return '記事作成の流れ'
  const step = job.steps.find((s) => s.status === 'running' || s.status === 'error')
  const label = step
    ? (guide.find((a) => a.name === step.name)?.label ?? step.name) + (retry ? '（2回目）' : '')
    : ''
  switch (job.status) {
    case 'starting':
      return '記事作成を依頼しています'
    case 'queued':
      return '順番待ちです'
    case 'checking':
      return '進み具合を確認しています'
    case 'running':
      if (job.demo) return label ? label + 'の進行例' : '進行例を準備中'
      return step ? label + 'を実行中' : job.steps.length ? '記事の処理中' : '記事の準備中'
    case 'done':
      return job.demo ? '進行例の再生が完了しました' : '記事ができました'
    case 'unknown':
      return '通信が途切れました。実行状況は未確認です'
    case 'error':
      if (job.steps.at(-1)?.verdict === 'hold') return '再校閲の結果、保存を保留しました'
      if (!step && job.steps.at(-1)?.name === review.name)
        return (retry ? '再校閲' : '校閲') + '後にエラーが発生しました'
      return (label || '記事作成') + 'でエラーが発生しました'
  }
}

type Props = {
  run: ArticleJob
  queryId?: string
  editing?: string
  idle?: boolean
  children?: ReactNode
}
export function ArticleProgress({ run, queryId, editing, idle, children }: Props) {
  const { busy, check, clear } = run
  const job = queryId && !busy && run.job?.queryId !== queryId ? null : run.job
  const active = runningStep(job)
  const retry = (job?.steps.filter((s) => s.name === write.name).length ?? 0) > 1
  const topic = queries.find((q) => q.id === (job?.queryId ?? queryId))
  const canStart = !offline && queryId
  return (
    <section className="box progressBox" aria-label="記事作成の状況">
      {children}
      {!(idle && !job) && (
        <>
          <div className="row progressHead">
            <div className="progressTitle">
              {job?.demo && <strong>模擬再生</strong>}
              <h2 role="status" className={job?.status}>
                {headline(job, retry)}
              </h2>
              {job && job.status !== 'unknown' && <Elapsed started={job.started} ended={job.ended} />}
            </div>
            <div className="tools">
              {!queryId && (
                <a href="#agents" className="link">
                  AIエージェントを見る <ChevronRight size={14} />
                </a>
              )}
              {job?.draftId && job.draftId !== editing && (
                <a className="primary" href={'#edit/' + job.draftId}>
                  できた記事を開く
                  <ArrowRight size={15} />
                </a>
              )}
              {job?.status === 'unknown' && (
                <button className="secondary" onClick={check}>
                  同じ記事の状況を確認
                </button>
              )}
              {busy && job?.demo && (
                <button className="secondary" onClick={clear}>
                  <Square size={13} />
                  再生を停止
                </button>
              )}
            </div>
          </div>
          {topic && (
            <p className="progressTopic">
              {topic.query} {active && <span>／ {active.model}</span>}
            </p>
          )}
          {busy && job && !job.demo && (
            <ol className="progress" aria-label="投稿までの流れ">
              <li className={job.steps.length ? 'done' : job.status}>根拠を集める</li>
              <li className={job.steps.length && job.status === 'running' ? 'running' : ''}>
                記事の制作と校閲
              </li>
              <li>人の確認</li>
              <li>投稿（デモ）</li>
            </ol>
          )}
          <Timeline job={job} retry={retry} full={!!queryId} />
          {job?.status === 'error' && (
            <p className="jobError">
              {job.message ?? '下書きを取得できませんでした。'}
              {canStart &&
                job.steps.at(-1)?.verdict !== 'hold' &&
                ' 「実行」をもう一度押すと、やり直せます。'}
            </p>
          )}
          {offline ? (
            <p>進行例は差し戻しを含む模擬再生です。記事の生成にはサーバー版をお使いください。</p>
          ) : canStart ? (
            <p>
              選んだ検索語{run.sources.byQuery[queryId] ? 'と取り込んだ集計データ' : ''}
              を使って下書きを作ります。Nebiusのクレジットを消費します。編集途中の原稿は送信しません。投稿はデモです。
            </p>
          ) : (
            job?.status === 'done' && <p>投稿はデモです。実際のブログには公開しません。</p>
          )}
        </>
      )}
    </section>
  )
}
