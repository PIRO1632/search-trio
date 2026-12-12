import { useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ArrowRight,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  PenLine,
  Search,
  Sparkles,
} from 'lucide-react'
import {
  actions,
  cpa,
  ctr,
  fmt,
  keywords,
  queries,
  restQueries,
  store,
  yen,
  type Query,
} from '../ads/metrics'
import { Metrics, Trend } from './Trends'
import { Paper } from './Brand'

export function Opportunity() {
  const candidates = queries.filter((row) => row.action === 'article')
  const [index, move] = useState(0)
  const row = candidates[index]
  if (!row)
    return (
      <section className="box opportunity">
        <h2>記事の提案</h2>
        <p>条件に合う検索語はありません。</p>
        <a href="#report">分析を見る</a>
      </section>
    )
  return (
    <section className="box opportunity">
      <Paper />
      <div className="row">
        <h2>
          <Sparkles size={19} fill="currentColor" />
          おすすめの記事テーマ
        </h2>
        {candidates.length > 1 && (
          <div className="cycle">
            <button
              aria-label="前の提案"
              onClick={() => move((index + candidates.length - 1) % candidates.length)}
            >
              <ChevronLeft />
            </button>
            <button aria-label="次の提案" onClick={() => move((index + 1) % candidates.length)}>
              <ChevronRight />
            </button>
          </div>
        )}
      </div>
      <div aria-live="polite" className="suggestion">
        <div className="suggestLabel">検索キーワード</div>
        <h3>{row.query}</h3>
        <p>
          広告経由の問い合わせは<strong>{row.leads}件</strong>。<br />
          自然検索は{fmt(row.impressions)}回表示され、
          <strong>
            {row.organic}クリック（{row.ctr.toFixed(1)}%）
          </strong>
          でした。
        </p>
        <p>「{row.missing.slice(0, 2).join('」と「')}」を記事に加えてみましょう。</p>
      </div>
      <a className="primary" href={'#plan/' + row.id}>
        <PenLine size={17} />
        このテーマで記事を作成
        <ArrowRight size={17} />
      </a>
    </section>
  )
}

const columns = [
  ['leads', '広告の問い合わせ'],
  ['cost', '広告費'],
  ['impressions', '検索表示数'],
  ['organic', '検索クリック'],
  ['ctr', '検索CTR'],
] as const
type Sort = (typeof columns)[number][0]
export function Keywords() {
  const [filter, setFilter] = useState('')
  const [sorting, setSorting] = useState<{ key: Sort; asc: boolean }>({ key: 'leads', asc: false })
  const list = keywords
    .filter((r) =>
      filter
        .normalize('NFKC')
        .trim()
        .split(/\s+/)
        .every((word) => r.query.includes(word)),
    )
    .sort((a, b) => (sorting.asc ? 1 : -1) * (a[sorting.key] - b[sorting.key]))
  return (
    <section className="box keywords">
      <div className="row tableTop">
        <h2>
          キーワード分析<span className="counter">{list.length}</span>
        </h2>
        <label className="search">
          <Search size={16} />
          <input
            type="search"
            aria-label="キーワードを検索"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="キーワードを検索"
          />
        </label>
      </div>
      <div className="tableWrap">
        <table>
          <thead>
            <tr>
              <th>検索キーワード</th>
              {columns.map(([key, label]) => {
                const on = sorting.key === key
                const Icon = !on ? ArrowUpDown : sorting.asc ? ArrowUp : ArrowDown
                return (
                  <th key={key} aria-sort={on ? (sorting.asc ? 'ascending' : 'descending') : 'none'}>
                    <button onClick={() => setSorting({ key, asc: on && !sorting.asc })}>
                      {label}
                      <Icon size={13} />
                    </button>
                  </th>
                )
              })}
              <th>おすすめ施策</th>
              <th aria-label="記事作成" />
            </tr>
          </thead>
          <tbody>
            {list.map((row) => (
              <tr key={row.id}>
                <td>{row.writable ? <a href={'#plan/' + row.id}>{row.query}</a> : row.query}</td>
                <td data-label="広告の問い合わせ">
                  <b>{row.leads}件</b>
                </td>
                <td data-label="広告費">{yen(row.cost)}</td>
                <td data-label="検索表示数">{fmt(row.impressions)}</td>
                <td data-label="検索クリック">{row.organic}</td>
                <td data-label="検索CTR">{row.ctr.toFixed(1)}%</td>
                <td>
                  <span className={'tag ' + row.action}>{actions[row.action]}</span>
                </td>
                <td>
                  {row.writable && (
                    <a className="link" href={'#plan/' + row.id} aria-label={row.query + 'の記事を作成'}>
                      記事を作成
                      <ChevronRight size={15} />
                    </a>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
          {!filter.trim() && (
            <tfoot>
              {[
                { name: 'その他の検索語', ...restQueries },
                { name: '店舗全体', ...store },
              ].map((row) => (
                <tr key={row.name}>
                  <td>{row.name}</td>
                  <td data-label="広告の問い合わせ">
                    <b>{row.leads}件</b>
                  </td>
                  <td data-label="広告費">{yen(row.cost)}</td>
                  <td data-label="検索表示数">{fmt(row.impressions)}</td>
                  <td data-label="検索クリック">{fmt(row.organic)}</td>
                  <td data-label="検索CTR">{ctr(row).toFixed(1)}%</td>
                  <td />
                  <td />
                </tr>
              ))}
            </tfoot>
          )}
        </table>
        {!list.length && (
          <div className="empty">
            一致するキーワードはありません。
            <button className="link" onClick={() => setFilter('')}>
              検索をクリア
            </button>
          </div>
        )}
      </div>
      <div className="foot">
        2026年11月の架空データです。検索CTRは自然検索でのクリック率です。記事は、必要な情報を登録した
        {queries.length}語で作成できます。
      </div>
    </section>
  )
}

export function Evidence({ item: r }: { item: Query }) {
  return (
    <aside className="box evidence">
      <h2>
        <Sparkles size={18} />
        提案の根拠
      </h2>
      <h3>{r.query}</h3>
      <dl>
        <dt>広告経由の問い合わせ</dt>
        <dd>
          {r.leads}件 / {r.paid}クリック
        </dd>
        <dt>問い合わせ単価</dt>
        <dd>{cpa(r)}</dd>
        <dt>自然検索のクリック</dt>
        <dd>
          {r.organic}回 / {fmt(r.impressions)}表示
        </dd>
        <dt>自然検索のCTR</dt>
        <dd>{r.ctr.toFixed(1)}%</dd>
      </dl>
      <span className={'tag ' + r.action}>{actions[r.action]}</span>
      <p>
        {r.action === 'article'
          ? '広告で問い合わせがあり、自然検索のCTRが5%未満です。既存記事にない情報を優先しました。'
          : r.action === 'ad'
            ? '自然検索でよく読まれています。記事の見出しを広告文にも活用できます。'
            : '広告からの問い合わせは0件です。広告配信を見直し、記事は調べものをする読者に合わせます。'}
      </p>
      <div className="tree">
        <h4>関連する広告</h4>
        {r.campaign}
        <h4>既存記事</h4>
        {r.page}
        <h4>記事に足りない情報</h4>
        {r.missing.join('・')}
      </div>
      <small>Neo4jで照合したサンプルデータ</small>
    </aside>
  )
}

export function Dashboard() {
  const [compare, setCompare] = useState(12)
  return (
    <>
      <div className="row titleRow">
        <h1>ダッシュボード</h1>
        <div className="tools">
          <label className="select">
            <CalendarDays size={16} />
            <select aria-label="比較期間" value={compare} onChange={(e) => setCompare(+e.target.value)}>
              <option value={12}>2026年11月 ・ 前年同月比</option>
              <option value={1}>2026年11月 ・ 前月比</option>
            </select>
            <ChevronDown size={15} />
          </label>
          <a className="primary" href="#new">
            <PenLine size={16} />
            記事を作成
          </a>
        </div>
      </div>
      <Metrics compare={compare} />
      <div className="pair">
        <Trend />
        <Opportunity />
      </div>
      <Keywords />
    </>
  )
}
