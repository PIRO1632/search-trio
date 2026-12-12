import { useState, type ReactNode } from 'react'
import { Check, ChevronRight, Copy, Download, Eye, FileText, PenLine, Trash2 } from 'lucide-react'
import { queries } from '../ads/metrics'
import { changedSincePost, postOf, markdown, download, type Draft, type Ground } from '../seo/compose'
import { Evidence } from './Dashboard'

type Save = (draft: Draft, remove?: boolean) => void

function Posting({ draft, save }: { draft: Draft; save: Save }) {
  const { post } = draft
  const changed = changedSincePost(draft)
  return (
    <div className="intent posting">
      <div className="row">
        <div role="status">
          <b>{post?.status === 'posted' ? postedLabel(draft) : 'まだ投稿していません'}</b>
          <p>
            {post?.status === 'posted'
              ? new Date(post.at).toLocaleString('ja-JP') +
                (changed ? ' に投稿した内容と、今の下書きが違います。' : ' に投稿しました。')
              : post?.status === 'held'
                ? '根拠の記録がない段落があるため、投稿を止めました。「段落ごとの根拠」を見て内容を確かめてから投稿してください。'
                : '内容を確かめてから投稿してください。'}
          </p>
        </div>
        {(post?.status !== 'posted' || changed) && (
          <button className="primary" onClick={() => save({ ...draft, post: postOf(draft) })}>
            {changed ? 'もう一度投稿する' : '投稿する'}
          </button>
        )}
      </div>
      <small>デモのため、実際には公開しません。本番ではここでブログに公開します。</small>
    </div>
  )
}
const postedLabel = (d: Draft) => '投稿済み（デモ）' + (changedSincePost(d) ? '・投稿後に変更あり' : '')
export function Editor({
  draft,
  save,
  persisted,
  children,
}: {
  draft: Draft
  save: Save
  persisted: boolean
  children: ReactNode
}) {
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
      {children}
      <div className="studio">
        <section className="box form editor">
          <Posting draft={draft} save={save} />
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
export function Drafts({
  drafts,
  save,
  children,
}: {
  drafts: Draft[]
  save: Save
  children: ReactNode
}) {
  const [remove, setRemove] = useState('')
  return (
    <>
      <div className="row titleRow">
        <h1>記事一覧</h1>
      </div>
      {children}
      <section className="box">
        {!drafts.length ? (
          <div className="empty">
            <FileText size={38} />
            <h2>下書きはまだありません</h2>
            <p>「AIエージェント」で作った記事が、ここに並びます。</p>
          </div>
        ) : (
          [...drafts]
            .sort((a, b) => b.updated - a.updated)
            .map((d) => (
              <div key={d.id} className="draft">
                <a href={'#edit/' + d.id}>
                  <h3>{d.title || '無題の記事'}</h3>
                  <small>
                    {d.post?.status === 'posted' ? postedLabel(d) : '下書き'}　{fmtLength(d)}　
                    {new Date(d.updated).toLocaleString('ja-JP')}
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
