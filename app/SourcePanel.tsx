import { useRef, useState } from 'react'
import {
  ChartColumnIncreasing,
  CheckCircle2,
  FileUp,
  Megaphone,
  MousePointerClick,
  Plus,
  Search,
  X,
} from 'lucide-react'
import { channels, type Channel, type Signals } from '../ads/signals'
import { importTable, sourceInfo, template } from './sourceImport'
import { offline, type ArticleJob } from './useArticleJob'

const icons = {
  rakko: Search,
  gsc: ChartColumnIncreasing,
  meta: Megaphone,
  googleAds: MousePointerClick,
}

function detail(type: Channel, values: Signals) {
  switch (type) {
    case 'rakko':
      return values.rakko?.length + '語'
    case 'gsc':
      return (values.gsc?.previous ? '2週分・' : '今週・') + values.gsc?.current.clicks + 'クリック'
    case 'meta':
      return values.meta?.length + '件の広告'
    case 'googleAds':
      return '問い合わせ' + values.googleAds?.leads + '件'
  }
}
type Props = { run: ArticleJob; topic: { id: string; query: string; page: string } }
export function SourcePanel({ run, topic }: Props) {
  const [type, select] = useState<Channel>('rakko')
  const [input, setInput] = useState('')
  const [error, showError] = useState('')
  const [loading, setLoading] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const file = useRef<HTMLInputElement>(null)
  const { byQuery, change, analyzing } = run.sources
  const values = byQuery[topic.id] ?? {}
  const locked = run.busy || !!analyzing
  const sample = template(type, topic.query)
  function open(key: Channel) {
    select(key)
    setInput('')
    showError('')
    if (file.current) file.current.value = ''
    dialog.current?.showModal()
  }
  function apply(remove = false) {
    if (locked || loading) return
    try {
      change(topic.id, type, remove ? undefined : importTable(type, topic.query, input))
      dialog.current?.close()
    } catch (e) {
      showError(e instanceof Error ? e.message : '入力を確認してください。')
    }
  }
  async function loadFile(selected?: File) {
    if (!selected) return
    showError('')
    setInput('')
    if (selected.size > 1000000) return showError('1MB以内のファイルを選択してください。')
    setLoading(true)
    try {
      setInput(await selected.text())
    } catch {
      showError('ファイルを読み取れませんでした。')
    } finally {
      setLoading(false)
    }
  }
  return (
    <>
      <div className="row sourceHeading">
        <h2>検索と広告のデータ</h2>
        <small>
          CSV・表の貼り付けに対応　{locked ? '処理中は変更できません' : 'このテーマに使うデータを選択'}
        </small>
      </div>
      <div className="sourceTiles">
        {(Object.keys(channels) as Channel[]).map((key) => {
          const Icon = icons[key],
            ready = !!values[key]
          return (
            <button
              key={key}
              className={'box sourceTile ' + key}
              disabled={locked || loading}
              onClick={() => open(key)}
              aria-label={channels[key] + 'のデータを取り込む'}
            >
              <Icon size={21} />
              <span>
                <b>{channels[key]}</b>
                <small>{sourceInfo[key].description}</small>
              </span>
              <span className={'sourceState' + (ready ? ' ready' : '')}>
                {ready ? (
                  <>
                    <CheckCircle2 size={14} />
                    取込済み　{detail(key, values)}
                  </>
                ) : (
                  <>
                    <Plus size={14} />
                    取り込む
                  </>
                )}
              </span>
            </button>
          )
        })}
      </div>
      <dialog
        className="definition sourceDialog"
        ref={dialog}
        aria-labelledby="importTitle"
        onClick={(e) => {
          if (e.target === dialog.current) dialog.current.close()
        }}
      >
        <section>
          <div className="row">
            <h2 id="importTitle">
              <FileUp size={20} />
              {channels[type]}
            </h2>
            <button className="icon" aria-label="閉じる" onClick={() => dialog.current?.close()}>
              <X size={19} />
            </button>
          </div>
          <p>
            検索語「{topic.query}」{type === 'gsc' && <>　対象ページ「{topic.page}」</>}
          </p>
          <p>{sourceInfo[type].format} 個人情報や機密情報は入力しないでください。</p>
          {values[type] && (
            <details>
              <summary>取り込み済みのデータを確認</summary>
              <pre>{JSON.stringify(values[type], null, 2)}</pre>
            </details>
          )}
          <div className="row fileRow">
            <input
              ref={file}
              type="file"
              accept=".csv,.tsv,.txt"
              aria-label="CSVファイル"
              disabled={loading}
              onChange={(e) => loadFile(e.target.files?.[0])}
            />
            <button
              className="link"
              disabled={loading}
              onClick={() => {
                setInput(sample)
                showError('')
                if (file.current) file.current.value = ''
              }}
            >
              記入例を入れる
            </button>
          </div>
          <textarea
            aria-label="見出しとデータ"
            placeholder={sample}
            value={input}
            disabled={loading}
            onChange={(e) => {
              setInput(e.target.value)
              showError('')
            }}
          />
          <p>
            UTF-8のCSVか、見出しを含む表を貼り付けてください。記入例は架空の数値です。再読み込みで入力は消えます。
          </p>
          <p>
            {offline
              ? 'このファイルではデータを外部に送信しません。'
              : 'AIを実行すると、必要な集計データをサーバーとNebiusに送ります。記事と生成結果はNeo4jに保存されます。'}
          </p>
          {error && <p role="alert">{error}</p>}
          <div className="row importActions">
            {values[type] && (
              <button
                className="link removeSource"
                disabled={loading || locked}
                onClick={() => apply(true)}
              >
                取り込みを解除
              </button>
            )}
            <button className="primary" disabled={loading || locked} onClick={() => apply()}>
              {loading ? '読み込み中' : values[type] ? 'データを更新' : '取り込む'}
            </button>
          </div>
        </section>
      </dialog>
    </>
  )
}

export function WeekPanel({ run, topic }: Props) {
  const { byQuery, compare, analyzing, failure } = run.sources
  const { feedback, gsc } = byQuery[topic.id] ?? {}
  return (
    <div className="weekPanel">
      <div className="row">
        <p>
          {gsc?.previous
            ? offline
              ? '端末内で2週分の数値を比較します。AIは実行しません。'
              : '2週分の検索実績をNebiusに送信し、クレジットを消費します。'
            : 'Google Search Consoleから同じページの前週と今週の実績を取り込んでください。'}
        </p>
        <button
          className="secondary"
          disabled={!gsc?.previous || !!analyzing || run.busy}
          onClick={() => compare(topic.id)}
        >
          {analyzing === topic.id ? '分析中…' : offline ? '前週と比較する' : 'AIで効果を分析'}
        </button>
      </div>
      {failure === topic.id && (
        <p role="alert">分析結果を取得できませんでした。時間をおいてお試しください。</p>
      )}
      {feedback && (
        <div role="status" className="feedback">
          <b>
            {{ replan: '再企画', monitor: '経過観察', insufficient: '情報不足' }[feedback.action]}
            {' ｜ '}
            {offline ? '端末内で比較' : '次の企画で全体統括マネージャーに共有'}
          </b>
          <p>{feedback.reason}</p>
          <p>{feedback.nextStep}</p>
        </div>
      )}
    </div>
  )
}
