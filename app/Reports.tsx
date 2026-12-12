import { Printer, ArrowRight } from 'lucide-react'
import {
  articleLeads,
  campaigns,
  cpa,
  cpc,
  ctr,
  fmt,
  keywords,
  leadRates,
  otherArticleLeads,
  queries,
  ranks,
  restOf,
  spend,
  store,
  topPages,
  unitCosts,
  visits,
  yen,
} from '../ads/metrics'
import { adImpressions, visitChanges } from '../ads/sample'

const total = (values: number[]) => values.reduce((sum, n) => sum + n, 0)
const man = (amount: number) => (amount / 10000).toFixed(1) + '万円'

function Monthly({
  heading,
  values,
  unit,
  sublabel,
  secondary,
  suffix,
}: {
  heading: string
  values: number[]
  unit: string
  sublabel: string
  secondary: number[]
  suffix: string
}) {
  const max = Math.max(...values)
  return (
    <section className="box reportCard">
      <h2>{heading}</h2>
      <div
        className="barScroll"
        ref={(el) => {
          if (el) el.scrollLeft = el.scrollWidth
        }}
        tabIndex={0}
        aria-label={heading + '。左右にスクロール'}
      >
        <div className="monthBars">
          {values.map((val, i) => {
            const m = new Date(2026, 11 - values.length + i)
            return (
              <div className="month" key={i}>
                <div className="bar" style={{ height: (val * 135) / max }}>
                  <b>
                    {fmt(val)}
                    {unit}
                  </b>
                </div>
                <span>
                  {i === 0 || m.getMonth() === 0 ? String(m.getFullYear()).slice(-2) + '/' : ''}
                  {m.getMonth() + 1}月
                </span>
                <strong>
                  {fmt(secondary[i])}
                  {suffix}
                </strong>
              </div>
            )
          })}
        </div>
      </div>
      <div className="foot">{sublabel}</div>
    </section>
  )
}
function Breakdown({
  title,
  note,
  rows,
}: {
  title: string
  note: string
  rows: [string, number, string][]
}) {
  const max = Math.max(...rows.map(([, value]) => value))
  return (
    <section className="box reportCard">
      <h2>{title}</h2>
      <div className="foot">{note}</div>
      {rows.map(([name, value, label]) => (
        <div className="breakdown" key={name}>
          <div className="row">
            {name}
            <b>{label}</b>
          </div>
          <div className="track">
            <div style={{ width: (value / max) * 100 + '%' }} />
          </div>
        </div>
      ))}
    </section>
  )
}
function QueryLinks({ seo = false }: { seo?: boolean }) {
  const top = [...keywords]
    .sort((a, b) => (seo ? b.organic - a.organic : b.leads - a.leads || b.cost - a.cost))
    .slice(0, 8)
  const figures = (r: typeof store) =>
    seo
      ? `${fmt(r.organic)} / ${fmt(r.impressions)} ・ ${ctr(r).toFixed(1)}%`
      : `${yen(r.cost)} ・ ${r.leads}件 ・ ${cpa(r)}`
  return (
    <section className="box reportCard">
      <h2>{seo ? '検索語別の自然検索クリック数 上位8語' : '検索語別の広告成果 上位8語'}</h2>
      <div className="foot">
        2026年11月 ・{' '}
        {seo ? 'クリック数 / 表示回数 ・ クリック率' : '広告費 ・ 問い合わせ ・ 1件あたりの費用'}
      </div>
      {top.map((r) =>
        r.writable ? (
          <a className="qLink" key={r.id} href={'#plan/' + r.id}>
            <b>{r.query}</b>
            <span>{figures(r)}</span>
            <ArrowRight size={15} />
          </a>
        ) : (
          <div className="qLink" key={r.id}>
            <b>{r.query}</b>
            <span>{figures(r)}</span>
          </div>
        ),
      )}
      <div className="qLink">
        <b>上位8語以外</b>
        <span>{figures(restOf(top))}</span>
      </div>
      <div className="qLink">
        <b>店舗全体</b>
        <span>{figures(store)}</span>
      </div>
    </section>
  )
}
function Summary({ items }: { items: string[][] }) {
  return (
    <div className="box overview">
      {items.map(([label, value, desc]) => (
        <div key={label}>
          <h3>{label}</h3>
          <strong>{value}</strong>
          <small>{desc}</small>
        </div>
      ))}
    </div>
  )
}
function Seo() {
  const recent = total(visits.slice(-3))
  const lastYear = total(visits.slice(0, 3))
  const spring = total(visits.slice(6, 9))
  const rank = (from: number) => (total(ranks.slice(from, from + 3)) / 3).toFixed(1)
  const peak = ((8 + visits.indexOf(Math.max(...visits))) % 12) + 1
  const top = total(topPages.map(([, n]) => n))
  const puncture = queries.find((r) => r.id === 'puncture')!
  return (
    <div className="report">
      <h2>
        SEO（ブログ）<small>2026年9月〜11月</small>
      </h2>
      <Summary
        items={[
          [
            'ブログ・解説ページの訪問',
            fmt(recent) + '回',
            `前年同期 ${fmt(lastYear)}回（${Math.round(100 * (1 - recent / lastYear))}%減）`,
          ],
          ['平均掲載順位', rank(12) + '位', `前年同期 ${rank(0)}位 ・ 月ごとの順位の平均`],
          [
            '記事経由の問い合わせ',
            articleLeads + '件',
            `上位${topPages.length}本で${Math.round((100 * top) / articleLeads)}%`,
          ],
        ]}
      />
      <Monthly
        heading="自然検索からの月別訪問数"
        values={visits}
        unit=""
        sublabel={`下段は月ごとの平均掲載順位です。${peak}月をピークに訪問が減っています。`}
        secondary={ranks}
        suffix="位"
      />
      <div className="split">
        <Breakdown
          title={`問い合わせにつながった記事 上位${topPages.length}本`}
          note={`2026年9月〜11月 ・ 合計 ${articleLeads}件`}
          rows={[...topPages, ['その他の記事', otherArticleLeads] as [string, number]].map(
            ([name, n]) => [name, n, n + '件'],
          )}
        />
        <QueryLinks seo />
      </div>
      <section className="box reportCard">
        <h2>春から秋にかけて訪問が減った理由</h2>
        <p>
          3〜5月の{fmt(spring)}回から9〜11月の{fmt(recent)}回へ、{fmt(spring - recent)}
          回減少しました。URL変更で開けない{visitChanges.brokenPages}記事で{fmt(-visitChanges.broken)}
          回、上位2記事で{fmt(-visitChanges.topTwo)}回、その他の記事で{fmt(-visitChanges.others)}
          回減り、新しい記事で{fmt(visitChanges.added)}回増えました。
        </p>
        <p>
          まずは変更前のURLから新しい記事に転送できるかを確認します。「{puncture.query}」は11月に
          {fmt(puncture.impressions)}回表示されてクリックは{puncture.organic}回（
          {puncture.ctr.toFixed(1)}%）だったため、タイトルと見出しも見直します。
        </p>
        <a className="link" href="#plan/puncture">
          出張修理の記事を作成
          <ArrowRight size={16} />
        </a>
      </section>
    </div>
  )
}
function Ads() {
  const chain = queries.find((r) => r.id === 'chain')!
  const puncture = queries.find((r) => r.id === 'puncture')!
  return (
    <div className="report ads">
      <h2>
        検索広告<small>2026年11月</small>
      </h2>
      <Summary
        items={[
          ['広告費', man(store.cost), `表示 ${fmt(adImpressions)}回`],
          [
            '問い合わせ',
            store.leads + '件',
            `${fmt(store.paid)}クリック ・ 問い合わせ率 ${leadRates.at(-1)}%`,
          ],
          ['問い合わせ単価', cpa(store), `1クリック ${cpc.at(-1)}円`],
        ]}
      />
      <Monthly
        heading="月別の広告費と問い合わせ単価"
        values={spend}
        unit="万"
        sublabel="下段は問い合わせ1件あたりの費用です。8月から電話とフォーム完了だけを集計しています。"
        secondary={unitCosts}
        suffix="円"
      />
      <div className="split">
        <Breakdown
          title="広告別の成果"
          note="2026年11月 ・ 広告費 ・ 問い合わせ ・ 1件あたりの費用"
          rows={campaigns.map((c) => [c.name, c.cost, `${man(c.cost)} ・ ${c.leads}件 ・ ${cpa(c)}`])}
        />
        <QueryLinks />
      </div>
      <Monthly
        heading="クリック単価と問い合わせ率"
        values={cpc}
        unit="円"
        sublabel="下段は広告クリックのうち問い合わせにつながった割合です。"
        secondary={leadRates}
        suffix="%"
      />
      <section className="box reportCard">
        <h2>広告費を見直すポイント</h2>
        <p>
          「{chain.query}」は{chain.paid}クリックで問い合わせが{chain.leads}件（1件あたりの費用は
          {cpa(chain)}）。広告の配信先を見直し、手入れについて調べている読者は記事で案内します。「
          {puncture.query}」は1件{cpa(puncture)}で、店舗全体の{cpa(store)}を下回っています。
        </p>
        <a className="link" href="#plan/chain">
          手入れの記事を作成
          <ArrowRight size={16} />
        </a>
      </section>
    </div>
  )
}
export function Reports({ tab }: { tab?: string }) {
  return (
    <>
      <div className="row titleRow">
        <h1>分析レポート</h1>
        <button className="secondary" onClick={() => window.print()}>
          <Printer size={16} />
          印刷 / PDF保存
        </button>
      </div>
      <div className="segments">
        {[
          ['seo', 'SEO（ブログ）'],
          ['ads', '広告'],
          ['all', 'すべて表示'],
        ].map(([key, label]) => (
          <a
            key={key}
            href={'#report/' + key}
            aria-current={key === (tab || 'seo') ? 'page' : undefined}
          >
            {label}
          </a>
        ))}
      </div>
      {tab !== 'ads' && <Seo />}
      {(tab === 'ads' || tab === 'all') && <Ads />}
      <p className="foot">
        サンプル自転車店の架空データです。検索語別・広告別の数字は2026年11月分です。
      </p>
    </>
  )
}
