import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Bike,
  Bot,
  ChartNoAxesCombined,
  CircleHelp,
  FileText,
  LayoutDashboard,
  Store,
  X,
} from 'lucide-react'
import { Agents } from './Agents'
import { ArticleProgress, runningStep } from './ArticleProgress'
import { offline, useArticleJob } from './useArticleJob'
import { Dashboard } from './Dashboard'
import { FactImpact, Facts } from './Facts'
import { Reports } from './Reports'
import { Editor, Drafts } from './Studio'
import { Mark } from './Brand'
import { queries } from '../ads/metrics'
import { readDrafts, writeDraft, type Draft } from '../seo/compose'
import './style.css'

const navigation = [
  { key: 'home', label: 'ダッシュボード', Icon: LayoutDashboard },
  { key: 'report', label: '分析レポート', Icon: ChartNoAxesCombined },
  { key: 'drafts', label: '記事一覧', Icon: FileText },
  { key: 'facts', label: '店舗情報', Icon: Store },
  { key: 'agents', label: 'AIエージェント', Icon: Bot },
]
function App() {
  const [hash, navigate] = useState(location.hash)
  const [{ items, persisted }, setStorage] = useState(readDrafts)
  const run = useArticleJob(save)
  const help = useRef<HTMLDialogElement>(null)
  const main = useRef<HTMLElement>(null)
  const [page, id] = hash.slice(1).split('/')
  // 前の画面の URL を保存している人を、今の入口に案内する
  const active = ['plan', 'new'].includes(page)
    ? 'agents'
    : page === 'edit'
      ? 'drafts'
      : (navigation.find((n) => n.key === page)?.key ?? 'home')
  const query = queries.find((q) => q.id === id)
  const draft = items.find((d) => d.id === id)
  useEffect(() => {
    const onHash = () => {
      navigate(location.hash)
      help.current?.close()
      window.scrollTo(0, 0)
      main.current?.focus({ preventScroll: true })
    }
    const onStorage = (e: StorageEvent) => {
      if (e.key?.startsWith('search-trio:v1:')) setStorage(readDrafts())
    }
    window.addEventListener('hashchange', onHash)
    window.addEventListener('storage', onStorage)
    return () => {
      window.removeEventListener('hashchange', onHash)
      window.removeEventListener('storage', onStorage)
    }
  }, [])
  useEffect(() => {
    document.title = 'Search Trio｜' + navigation.find((n) => n.key === active)?.label
  }, [active])
  function save(d: Draft, remove = false) {
    const ok = writeDraft(d, remove)
    if (remove && ok && run.job?.draftId === d.id) run.clear()
    setStorage((prev) => {
      if (remove && !ok) return { ...prev, persisted: false }
      const rest = prev.items.filter((item) => item.id !== d.id)
      return { items: remove ? rest : [d, ...rest], persisted: ok }
    })
  }
  return (
    <>
      <header className="top">
        <div className="container headerInner">
          <a className="brand" href="#home">
            <Mark />
            Search Trio
          </a>
          <nav>
            {navigation.map(({ key, label, Icon }) => (
              <a key={key} href={'#' + key} aria-current={key === active ? 'page' : undefined}>
                <Icon size={17} strokeWidth={2} />
                {label}
                {key === 'agents' && !offline && (runningStep(run.job) || run.sources.analyzing) && (
                  <i className="navRunning" aria-hidden="true" />
                )}
              </a>
            ))}
          </nav>
          <div className="account">
            <Bike size={19} />
            <span>サンプル自転車店</span>
            <small>{offline ? 'デモ' : 'API版'}</small>
          </div>
          <button
            className="icon help"
            aria-label="使い方とデータについて"
            onClick={() => help.current?.showModal()}
          >
            <CircleHelp size={20} />
          </button>
        </div>
      </header>
      <main tabIndex={-1} ref={main} className="container">
        {!persisted && (
          <p role="alert" className="warning">
            このブラウザには変更を保存できません。閉じる前に記事をダウンロードしてください。
          </p>
        )}
        {active === 'agents' ? (
          <Agents run={run} fromQuery={query?.id} />
        ) : page === 'report' ? (
          <Reports tab={id} />
        ) : page === 'facts' ? (
          id ? (
            <FactImpact key={id} id={id} />
          ) : (
            <Facts />
          )
        ) : page === 'edit' && draft ? (
          <Editor key={draft.id} draft={draft} persisted={persisted} save={save}>
            {(run.busy || run.job?.draftId === draft.id) && (
              <ArticleProgress run={run} editing={draft.id} />
            )}
          </Editor>
        ) : active === 'drafts' ? (
          <Drafts drafts={items} save={save}>
            {run.job && <ArticleProgress run={run} />}
          </Drafts>
        ) : (
          <Dashboard />
        )}
      </main>
      <dialog
        ref={help}
        aria-labelledby="helpTitle"
        onClick={(e) => {
          if (e.target === help.current) help.current?.close()
        }}
      >
        <section>
          <div className="row">
            <h2 id="helpTitle">Search Trio の使い方</h2>
            <button className="icon" aria-label="閉じる" onClick={() => help.current?.close()}>
              <X size={19} />
            </button>
          </div>
          <h3>AIエージェントで記事を作る</h3>
          <p>
            「AIエージェント」で「手動実行」と検索語を選び、「実行」を押すと、エージェントが記事を作ります。「できた記事を開く」から、根拠を確かめて編集できます。投稿はデモの表示だけです。決まった日時に動く「自動実行」は準備中です。
          </p>
          <h3>数字の出どころ</h3>
          <p>
            ダッシュボードとレポートの数値は架空のデータです。公開されている広告費や検索順位の目安を参考に作りました。検索語別・広告別の数字は2026年11月分で、「その他」を足すと店舗全体と一致します。過去の広告クリック数と問い合わせ件数は、広告費と単価から計算した概算です。
          </p>
          <h3>提案の仕組み</h3>
          <p>
            Neo4jで検索語と記事の見出しを照合。問い合わせがあり、自然検索のクリック率が5%未満で、不足する見出しがある語を問い合わせ順に提案します。5%はデモ用の基準です。
          </p>
          <h3>下書きの保存先</h3>
          <p>
            下書きと編集内容はこのブラウザに保存します。
            {offline
              ? '進行例は模擬再生です。記事作成と店舗情報の参照にはサーバー版を使ってください。'
              : '「実行」は検索語、店舗の情報、取り込んだ集計データをNebiusに送り、生成した原稿と作業結果をNeo4jにも保存します。編集後の本文は外部に送信しません。'}
            必要な原稿はMarkdownで保存してください。
          </p>
        </section>
      </dialog>
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
