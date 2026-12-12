import { useRef, useState } from 'react'
import { ArrowRight, ChevronRight, Cpu, X } from 'lucide-react'
import { analyze } from '../agents'
import { guide, sampleFor } from './agentGuide'
import { ArticleProgress, runningStep } from './ArticleProgress'
import { offline, type ArticleJob } from './useArticleJob'

function AgentCard({ agent, active }: { agent: (typeof guide)[number]; active: boolean }) {
  const { label, name, Icon, color, role, input, output, rule, model, system, schema } = agent
  const dialog = useRef<HTMLDialogElement>(null)
  const [tab, select] = useState(0)
  return (
    <section className={'box agentCard' + (active ? ' isActive' : '')}>
      <div className="row">
        <h2>
          <span className="agentIcon" style={{ color, background: color + '14' }}>
            <Icon size={21} />
          </span>
          {label}AI
          {name === analyze.name && <small>公開後</small>}
          {active && <small>{offline ? '模擬再生' : '実行中'}</small>}
        </h2>
        <button
          className="link"
          aria-label={label + 'AIの定義を見る'}
          onClick={() => {
            select(0)
            dialog.current?.showModal()
          }}
        >
          定義を見る <ChevronRight size={15} />
        </button>
      </div>
      <p>{role}</p>
      <dl>
        <dt>入力</dt>
        <dd>{input}</dd>
        <dt>出力</dt>
        <dd>{output}</dd>
        <dt>判定</dt>
        <dd>{rule}</dd>
      </dl>
      <div className="agentModel">
        <Cpu size={14} /> {model}
      </div>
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
              {label}AIの定義 <small>{name}</small>
            </h2>
            <button className="icon" aria-label="閉じる" onClick={() => dialog.current?.close()}>
              <X size={19} />
            </button>
          </div>
          <p>モデル　{model}</p>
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
          <pre key={tab} tabIndex={0}>
            {tab === 0 ? system : JSON.stringify(tab === 1 ? schema : sampleFor(name), null, 2)}
          </pre>
        </section>
      </dialog>
    </section>
  )
}

export function Agents({ run, fromQuery }: { run: ArticleJob; fromQuery?: string }) {
  const { job } = run
  const articleId = fromQuery ?? job?.queryId
  const active = runningStep(job)
  return (
    <>
      <div className="row titleRow">
        <h1>AIエージェント</h1>
        <a className="link" href={articleId ? '#plan/' + articleId : '#new'}>
          {articleId ? '記事作成に戻る' : '記事のテーマを選ぶ'} <ArrowRight size={15} />
        </a>
      </div>
      <ArticleProgress run={run} definitions queryId={fromQuery} />
      <div className="agentIntro">
        <h2>6つのAIの役割</h2>
        <p>
          記事を作るのは企画から校閲までの5つです。公開は人が判断します。公開後の分析は別の工程で、自動実行されません。
        </p>
      </div>
      <div className="agentGrid">
        {guide.map((agent) => (
          <AgentCard key={agent.name} agent={agent} active={active?.name === agent.name} />
        ))}
      </div>
    </>
  )
}
