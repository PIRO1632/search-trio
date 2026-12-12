import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronRight,
  Copy,
  Download,
  Eye,
  FileText,
  PenLine,
  Sparkles,
  Trash2,
} from 'lucide-react'
import { actions, queries, type Query } from '../ads/metrics'
import { compose, planFor, markdown, download, type Draft, type Ground } from '../seo/compose'
import { writeArticle } from './article'
import type { Job } from './article'
import { Evidence } from './Dashboard'

type Save = (draft: Draft, remove?: boolean) => void

export function Choose() {
  return (
    <div className="narrow">
      <div className="titleRow">
        <h1>記事のテーマを選択</h1>
      </div>
      <section className="box choices">
        {queries.map((r) => (
          <a href={'#plan/' + r.id} key={r.id}>
            <div>
              <h2>{r.query}</h2>
              <p>{r.intent}</p>
            </div>
            <span className={'tag ' + r.action}>{actions[r.action]}</span>
            <ChevronRight size={19} />
          </a>
        ))}
      </section>
      <a className="link back" href="#home">
        <ArrowLeft size={15} />
        ダッシュボードに戻る
      </a>
    </div>
  )
}
export function Planner({ item, save }: { item: Query; save: Save }) {
  const [plan, change] = useState(() => planFor(item.id))
  const valid =
    plan.title.trim() &&
    plan.headings.some((h) => h.include) &&
    plan.headings.every((h) => !h.include || h.label.trim())
  return (
    <>
      <div className="row titleRow">
        <h1>記事の構成を編集</h1>
        <a className="link" href="#new">
          テーマを変更
          <ChevronRight size={14} />
        </a>
      </div>
      <div className="studio">
        <form
          className="box form"
          onSubmit={(e) => {
            e.preventDefault()
            if (!valid) return
            const article = compose(item.id, plan)
            save(article)
            location.hash = 'edit/' + article.id
          }}
        >
          <div className="intent">
            <b>読者が知りたいこと</b>
            {item.intent}
          </div>
          <label>
            記事タイトル
            <input
              required
              value={plan.title}
              onChange={(e) => change({ ...plan, title: e.target.value })}
            />
          </label>
          <fieldset>
            <legend>記事に入れる見出し</legend>
            {plan.headings.map((h, i) => {
              const update = (patch: Partial<typeof h>) =>
                change({
                  ...plan,
                  headings: plan.headings.map((x, j) => (j === i ? { ...h, ...patch } : x)),
                })
              return (
                <div className="headingField" key={i}>
                  <input
                    type="checkbox"
                    aria-label={'見出し' + (i + 1) + 'を含める'}
                    checked={h.include}
                    onChange={() => update({ include: !h.include })}
                  />
                  <input
                    aria-label={'見出し' + (i + 1)}
                    required
                    disabled={!h.include}
                    value={h.label}
                    onChange={(e) => update({ label: e.target.value })}
                  />
                </div>
              )
            })}
          </fieldset>
          <fieldset>
            <legend>本文の長さ</legend>
            <div className="radios">
              {['標準', '短め'].map((label, i) => (
                <label key={label}>
                  <input
                    type="radio"
                    name="length"
                    checked={+plan.compact === i}
                    onChange={() => change({ ...plan, compact: !!i })}
                  />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
          <label>
            店舗からのご案内 <small>任意</small>
            <textarea
              placeholder="記事の末尾に加える営業時間や予約方法を入力"
              rows={2}
              value={plan.note}
              onChange={(e) => change({ ...plan, note: e.target.value })}
            />
          </label>
          <p className="foot">
            確認済みの文案から、選んだ段落を組み立てます。見出しの言葉を変えたら、次の画面で本文も合わせてください。
          </p>
          <button className="primary wide" disabled={!valid}>
            本文を作成
            <ArrowRight size={17} />
          </button>
          <AiArticle queryId={item.id} save={save} />
        </form>
        <Evidence item={item} />
      </div>
    </>
  )
}
function AiArticle({ queryId, save }: { queryId: string; save: Save }) {
  const [busy, setBusy] = useState(false)
  const [job, setJob] = useState<Job>()
  const [seconds, setSeconds] = useState(0)
  const [error, setError] = useState('')
  const shown = useRef(false)
  useEffect(() => {
    shown.current = true
    return () => {
      shown.current = false
    }
  }, [])
  useEffect(() => {
    if (!busy) return
    const started = Date.now()
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - started) / 1000)), 1000)
    return () => clearInterval(timer)
  }, [busy])
  async function start() {
    setBusy(true)
    setJob(undefined)
    setSeconds(0)
    setError('')
    try {
      const written = await writeArticle(queryId, setJob)
      const draft = { id: crypto.randomUUID(), queryId, updated: Date.now(), ...written }
      save(draft)
      // 別の画面へ移った人の操作を、編集画面への移動で中断させない
      if (shown.current) location.hash = 'edit/' + draft.id
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const step = job?.steps.find((s) => s.status === 'running')?.name
  return (
    <>
      <button type="button" className="secondary wide" disabled={busy} onClick={start}>
        <Sparkles size={17} />
        AIで記事を1本作る
      </button>
      <p className="foot">
        AIが検索語と店舗の情報から新しく書きます。この画面で編集したタイトルや見出しなどは使いません。
      </p>
      <div aria-live="polite">
        {busy && (
          <p className="foot">
            {job?.status === 'queued'
              ? '順番待ちです'
              : step
                ? `エージェント「${step}」が作業中`
                : '記事の材料を集めています'}
            {/* 1秒ごとの読み上げを避ける */}
            <span aria-hidden="true">（{seconds}秒）</span>
            <br />
            別の画面に移っても、できた記事は記事一覧に入ります。
          </p>
        )}
        {error && (
          <p className="warning">
            {error}
            <br />
            「本文を作成」なら、確認済みの文案から記事を作れます。
          </p>
        )}
      </div>
    </>
  )
}
export function Editor({ draft, save, persisted }: { draft: Draft; save: Save; persisted: boolean }) {
  const [preview, toggle] = useState(false)
  const [message, say] = useState('')
  const item = queries.find((q) => q.id === draft.queryId)!
  const edit = (patch: Partial<Draft>) => {
    save({ ...draft, ...patch, updated: Date.now() })
    say('')
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(markdown(draft))
      say('コピーしました')
    } catch {
      say('コピーできませんでした。Markdownを保存してください。')
    }
  }
  return (
    <>
      <div className="row titleRow">
        <h1>記事の下書き</h1>
        <a className="link" href="#drafts">
          記事一覧へ
          <ChevronRight size={15} />
        </a>
      </div>
      <div className="studio">
        <section className="box form editor">
          <div className="row">
            <div className="segments">
              <button onClick={() => toggle(false)} aria-pressed={!preview}>
                <PenLine size={15} />
                編集
              </button>
              <button onClick={() => toggle(true)} aria-pressed={preview}>
                <Eye size={16} />
                プレビュー
              </button>
            </div>
            <small className={persisted ? 'saved' : 'down'}>
              {persisted ? (
                <>
                  <Check size={15} />
                  このブラウザに保存済み
                </>
              ) : (
                '未保存 ・ ファイルに保存してください'
              )}
            </small>
          </div>
          {preview ? (
            <article>
              <h2>{draft.title}</h2>
              {draft.body
                .split('\n')
                .map((line, i) =>
                  line.startsWith('## ') ? (
                    <h3 key={i}>{line.slice(3)}</h3>
                  ) : (
                    line && <p key={i}>{line}</p>
                  ),
                )}
            </article>
          ) : (
            <>
              <label>
                記事タイトル
                <input value={draft.title} onChange={(e) => edit({ title: e.target.value })} />
              </label>
              <label>
                本文 <small>「## 」で見出し</small>
                <textarea
                  rows={16}
                  value={draft.body}
                  onChange={(e) => edit({ body: e.target.value })}
                />
              </label>
            </>
          )}
          <div className="row editorActions">
            <small aria-live="polite">{message || fmtLength(draft)}</small>
            <div className="tools">
              <button className="secondary" onClick={copy}>
                <Copy size={16} />
                コピー
              </button>
              <button className="primary" onClick={() => download(draft)}>
                <Download size={16} />
                Markdownを保存
              </button>
            </div>
          </div>
        </section>
        <div className="aside">
          {draft.grounds && <Grounds grounds={draft.grounds} />}
          <Evidence item={item} />
        </div>
      </div>
    </>
  )
}
function Grounds({ grounds }: { grounds: Ground[] }) {
  return (
    <section className="box evidence grounds" aria-labelledby="groundsTitle">
      <h2 id="groundsTitle">段落ごとの根拠</h2>
      <p>
        AIが書いた時点で「使った」と答えた情報です。あとから本文を直しても、ここは変わりません。料金などは元の情報で確かめてください。
      </p>
      {grounds.map(({ heading, sources }, i) => (
        <div key={i}>
          <h3>{heading}</h3>
          {sources.length ? (
            <ul>
              {sources.map(({ id, kind, text }) => (
                <li key={id}>
                  <b>{kind === 'fact' ? '店舗情報' : 'お客様の声'}</b>
                  {text}
                </li>
              ))}
            </ul>
          ) : (
            <p className="warning">根拠の記録がない段落です。内容を確かめてください。</p>
          )}
        </div>
      ))}
    </section>
  )
}
const fmtLength = (d: Draft) => [...d.body.replace(/\s|## /g, '')].length + '文字'
export function Drafts({ drafts, save }: { drafts: Draft[]; save: Save }) {
  const [remove, setRemove] = useState('')
  return (
    <>
      <div className="row titleRow">
        <h1>記事一覧</h1>
        <a className="primary" href="#new">
          <PenLine size={16} />
          記事を作成
        </a>
      </div>
      <section className="box">
        {!drafts.length ? (
          <div className="empty">
            <FileText size={38} />
            <h2>下書きはまだありません</h2>
            <p>キーワードを選ぶと、記事の構成から本文まで作れます。</p>
            <a href="#new" className="link">
              テーマを選ぶ
              <ArrowRight size={16} />
            </a>
          </div>
        ) : (
          [...drafts]
            .sort((a, b) => b.updated - a.updated)
            .map((d) => (
              <div key={d.id} className="draft">
                <a href={'#edit/' + d.id}>
                  <h3>{d.title || '無題の記事'}</h3>
                  <small>
                    下書き　{fmtLength(d)}　{new Date(d.updated).toLocaleString('ja-JP')}
                  </small>
                </a>
                {remove === d.id ? (
                  <div className="tools">
                    <button className="link" onClick={() => setRemove('')}>
                      キャンセル
                    </button>
                    <button
                      className="secondary down"
                      onClick={() => {
                        save(d, true)
                        setRemove('')
                      }}
                    >
                      削除する
                    </button>
                  </div>
                ) : (
                  <div className="tools">
                    <a className="link" href={'#edit/' + d.id}>
                      編集
                      <ChevronRight size={16} />
                    </a>
                    <button className="icon" aria-label="下書きを削除" onClick={() => setRemove(d.id)}>
                      <Trash2 size={17} />
                    </button>
                  </div>
                )}
              </div>
            ))
        )}
      </section>
      <p className="foot">
        下書きはこのブラウザにのみ保存されます。別の端末に移す場合は、編集画面からMarkdownを保存してください。
      </p>
    </>
  )
}
