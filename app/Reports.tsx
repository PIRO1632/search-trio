import { Printer, ArrowRight } from 'lucide-react'
import {
  campaignCosts,
  cpa,
  cpc,
  fmt,
  leadRates,
  queries,
  ranks,
  spend,
  topPages,
  unitCosts,
  visits,
  yen,
} from '../ads/metrics'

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
function Breakdown({ title, rows, unit }: { title: string; rows: [string, number][]; unit: string }) {
  return (
    <section className="box reportCard">
      <h2>{title}</h2>
      {rows.map(([name, value]) => (
        <div className="breakdown" key={name}>
          <div className="row">
            {name}
            <b>
              {value}
              {unit}
            </b>
          </div>
          <div className="track">
            <div style={{ width: (value / rows[0][1]) * 100 + '%' }} />
          </div>
        </div>
      ))}
    </section>
  )
}
function QueryLinks({ seo = false }: { seo?: boolean }) {
  const sorted = [...queries].sort((a, b) => (seo ? b.organic - a.organic : b.leads - a.leads))
  return (
    <section className="box reportCard">
      <h2>{seo ? '自然検索のクリック数' : '検索語別の広告成果'}</h2>
      <div className="foot">
        {seo ? 'クリック数 / 表示回数 ・ クリック率' : '広告費 ・ 問い合わせ ・ 1件あたりの費用'}
      </div>
      {sorted.map((r) => (
        <a className="qLink" key={r.id} href={'#plan/' + r.id}>
          <b>{r.query}</b>
          <span>
            {seo
              ? `${r.organic} / ${r.impressions} ・ ${r.ctr.toFixed(1)}%`
              : `${yen(r.cost)} ・ ${r.leads}件 ・ ${cpa(r)}`}
          </span>
          <ArrowRight size={15} />
        </a>
      ))}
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
  return (
    <div className="report">
      <h2>
        SEO（ブログ）<small>2026年9月〜11月</small>
      </h2>
      <Summary
        items={[
          ['ブログ・解説ページの訪問', '4,280回', '前年同期 5,707回（25%減）'],
          ['平均掲載順位', '8.6位', '前年同期 6.2位'],
          ['記事経由の問い合わせ', '96件', '修理・点検が59%'],
        ]}
      />
      <Monthly
        heading="自然検索からの月別訪問数"
        values={visits}
        unit=""
        sublabel="下段は月ごとの平均掲載順位です。4月をピークに訪問が減っています。"
        secondary={ranks}
        suffix="位"
      />
      <div className="split">
        <Breakdown title="問い合わせにつながった記事 上位5本" rows={topPages} unit="件" />
        <QueryLinks seo />
      </div>
      <section className="box reportCard">
        <h2>春から秋にかけて訪問が減った理由</h2>
        <p>
          3〜5月の7,840回から9〜11月の4,280回へ、3,560回減少しました。URL変更で開けない34記事で820回、上位2記事で1,640回、その他の記事で1,380回減り、新しい記事で280回増えました。
        </p>
        <p>
          まずは変更前のURLから新しい記事に転送できるかを確認します。パンク修理の料金記事ではクリック率が8.4%から5.1%に落ちたため、タイトルと見出しも見直します。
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
  return (
    <div className="report ads">
      <h2>
        検索広告<small>2026年11月</small>
      </h2>
      <Summary
        items={[
          ['広告費', '28.5万円', '表示 18,400回'],
          ['問い合わせ', '68件', '1,150クリック ・ 問い合わせ率 5.9%'],
          ['問い合わせ単価', '4,191円', '1クリック 248円'],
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
        <Breakdown title="広告費の内訳" rows={campaignCosts} unit="万円" />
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
          「自転車 チェーン
          手入れ」は25クリックで問い合わせが0件。広告の配信先を見直し、手入れについて調べている読者は記事で案内します。出張パンク修理は1件2,000円で、全体の平均を下回っています。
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
        サンプル自転車店の架空データです。検索語別の数値は4語分で、店舗全体の集計とは範囲が異なります。
      </p>
    </>
  )
}
