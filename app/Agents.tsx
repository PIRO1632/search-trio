import { useRef, useState } from 'react'
import {
  ArrowRight,
  ChevronRight,
  Cpu,
  X,
  LoaderCircle,
  UserCheck,
  Check,
  CircleAlert,
  Clock3,
  CornerLeftUp,
} from 'lucide-react'
import { analyze, manager, review, write } from '../agents'
import { queries } from '../ads/metrics'
import { guide, sampleFor } from './agentGuide'
import { ArticleProgress } from './ArticleProgress'
import { SourcePanel, WeekPanel } from './SourcePanel'
import { offline, type ArticleJob } from './useArticleJob'
import { PromptEditor } from './PromptEditor'
import { usePrompts, type Prompts } from './usePrompts'

type Job = ArticleJob['job']
function jobState(job: Job, name: string) {
  const latest = job?.steps.filter((s) => s.name === name).at(-1)
  if (!latest) return job?.ended ? '未実行' : '待機中'
  if (latest.status === 'done') {
    if (latest.verdict === 'hold') return '保存保留'
    if (latest.verdict === 'rewrite') return '差し戻し'
    if (name === review.name && job?.steps.at(-1)?.name === write.name) return '差し戻し'
    return '完了'
  }
  if (job?.status === 'error' || latest.status === 'error') return 'エラー'
  if (job?.status !== 'running') return '未確認'
  return job.demo ? '再生中' : '実行中'
}
type CardProps = { agent: (typeof guide)[number]; state: string; prompts: Prompts }
function AgentCard({ agent, state, prompts }: CardProps) {
  const { label, name, Icon, color, role, input, output, rule, model, system, schema } = agent
  const dialog = useRef<HTMLDialogElement>(null)
  const [tab, select] = useState(0)
  const prompt = prompts.of(name)
  const active = state === '再生中' || state === '実行中'
  const StateIcon = active
    ? LoaderCircle
    : state === '完了'
      ? Check
      : ['エラー', '差し戻し', '未確認', '保存保留'].includes(state)
        ? CircleAlert
        : Clock3
  return (
    <section className={'agentCard ' + name + (active ? ' isActive' : '')}>
      <button
        className="agentDetails"
        aria-label={label + 'の定義を見る'}
        onClick={() => {
          select(0)
          dialog.current?.showModal()
        }}
      >
        <span className="agentName">
          <span className="agentIcon" style={{ color, background: color + '14' }}>
            <Icon size={21} />
          </span>
          <b>{label}</b>
          {prompt?.edited && <small className="editedMark">編集済み</small>}
        </span>
        <span className="agentRole">{role}</span>
        <span className="agentExample">
          {name === manager.name ? '重点課題の選定・進行管理・品質確認' : agent.example}
        </span>
        <span className="agentState" data-state={state}>
          <StateIcon size={15} />
          {state}
        </span>
        <ChevronRight className="definitionArrow" size={17} />
      </button>
      <dialog
        ref={dialog}
        className="definition"
        aria-labelledby={'definition-' + name}
        onClick={(e) => {
          if (e.target === dialog.current) dialog.current.close()
        }}
      >
        <section>
          <div className="row">
            <h2 id={'definition-' + name}>
              <Icon size={21} color={color} />
              {label}の定義
            </h2>
            <button className="icon" aria-label="閉じる" onClick={() => dialog.current?.close()}>
              <X size={19} />
            </button>
          </div>
          <div className="agentModel">
            <Cpu size={14} />
            {model}
          </div>
          <dl>
            <dt>役割</dt>
            <dd>{role}</dd>
            <dt>入力</dt>
            <dd>{input}</dd>
            <dt>出力</dt>
            <dd>{output}</dd>
            <dt>判断基準</dt>
            <dd>{rule}</dd>
          </dl>
          <div className="segments">
            {['指示文', '出力スキーマ', '入出力例'].map((title, i) => (
              <button key={title} aria-pressed={tab === i} onClick={() => select(i)}>
                {title}
              </button>
            ))}
          </div>
          {tab === 2 && (
            <p>架空のデータを使った{name === analyze.name ? '週次分析' : '初回実行'}の例です。</p>
          )}
          {tab === 0 && prompts.failed && (
            <p role="alert">
              保存されている指示文を読み込めませんでした。下は最初の指示文です。画面を再読み込みしてください。
            </p>
          )}
          {prompt && (
            <div hidden={tab !== 0}>
              <PromptEditor label={label} prompt={prompt} change={prompts.change} />
            </div>
          )}
          {!(prompt && tab === 0) && (
            <pre key={tab} tabIndex={0}>
              {tab === 0 ? system : JSON.stringify(tab === 1 ? schema : sampleFor(name), null, 2)}
            </pre>
          )}
        </section>
      </dialog>
    </section>
  )
}

export function Agents({ run, fromQuery }: { run: ArticleJob; fromQuery?: string }) {
  const { job, sources } = run
  const prompts = usePrompts()
  const selected = sources.analyzing ?? (run.busy ? job?.queryId : (fromQuery ?? job?.queryId))
  const topic = queries.find((q) => q.id === selected) ?? queries[0]
  const current = job?.queryId === topic.id ? job : null
  const imported = sources.byQuery[topic.id]
  const weekState =
    sources.analyzing === topic.id
      ? '実行中'
      : sources.failure === topic.id
        ? 'エラー'
        : imported?.feedback
          ? offline
            ? '比較済み'
            : '完了'
          : '待機中'
  const lead = guide.find((a) => a.name === manager.name)!
  const weekly = guide.find((a) => a.name === analyze.name)!
  const specialists = guide.filter((a) => a !== lead && a !== weekly)
  return (
    <div className="agentPage">
      <div className="row titleRow">
        <div>
          <h1>AIエージェント</h1>
          <p>
            全体統括マネージャーと8つの専門エージェントが、記事の企画から公開後の改善までを担当します。
          </p>
        </div>
        <a className="link" href={'#plan/' + topic.id}>
          記事作成に戻る <ArrowRight size={15} />
        </a>
      </div>
      <div className="row topicPicker">
        <label>
          対象の検索語
          <select
            value={topic.id}
            disabled={run.busy || !!sources.analyzing}
            onChange={(e) => (location.hash = 'agents/' + e.target.value)}
          >
            {queries.map((q) => (
              <option key={q.id} value={q.id}>
                {q.query}
              </option>
            ))}
          </select>
        </label>
        <small>
          {imported
            ? '取り込んだ検索・広告データを使用' +
              (imported.feedback && !offline ? '　前回の分析結果あり' : '')
            : '取り込み前はサンプルの検索・広告データを使用'}
        </small>
      </div>
      <SourcePanel key={topic.id} run={run} topic={topic} />
      <div className="connector" aria-hidden="true">
        <i />
        <i />
        <i />
        <i />
      </div>
      <div className="agentGrid">
        <AgentCard agent={lead} state={jobState(current, lead.name)} prompts={prompts} />
        <ArticleProgress run={run} definitions queryId={topic.id} />
        <div className="row agentSection">
          <h2>記事の制作と校閲</h2>
          <small>
            {offline
              ? '各行を選ぶと、担当と指示文を確認できます。'
              : '各行を選ぶと、指示文を確認・編集できます。'}
          </small>
        </div>
        <div className="box productionList">
          <div className="agentColumns" aria-hidden="true">
            <span>担当</span>
            <span>役割</span>
            <span>出力・判断の例（架空）</span>
            <span>状況</span>
          </div>
          {specialists.map((agent) => (
            <AgentCard
              key={agent.name}
              agent={agent}
              state={jobState(current, agent.name)}
              prompts={prompts}
            />
          ))}
        </div>
        <div className="humanStep">
          <UserCheck size={20} />
          <b>担当者が公開を判断</b>
          <span>校閲は95点以上で重大な指摘がなければ合格。公開の承認は「公開」画面で行います。</span>
        </div>
        <div className="row agentSection">
          <h2>公開後の改善</h2>
          <small>効果分析は自動実行されません。</small>
        </div>
        <div className="box">
          <AgentCard agent={weekly} state={weekState} prompts={prompts} />
          <WeekPanel run={run} topic={topic} />
        </div>
        <div className="loopBack">
          <CornerLeftUp size={16} />
          分析で見つけた改善点を、次の記事企画に反映します。
        </div>
      </div>
    </div>
  )
}
