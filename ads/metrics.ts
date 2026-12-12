import insights from '../graph/results.json' with { type: 'json' }
import { articleLeads, campaigns, otherQueries, store, topPages } from './sample.ts'

export const queries = insights
export type Query = (typeof queries)[number]
export const yen = (amount: number) => '¥' + fmt(amount)
export const fmt = (value: number) => value.toLocaleString('ja-JP')
export const cpa = (r: { cost: number; leads: number }) =>
  r.leads ? yen(Math.round(r.cost / r.leads)) : '算出不可'
export const actions: Record<string, string> = {
  article: '記事を強化',
  ad: '広告文を改善',
  review: '配信を見直す',
}

type Totals = { paid: number; cost: number; leads: number; impressions: number; organic: number }
const fields = ['paid', 'cost', 'leads', 'impressions', 'organic'] as const
export const restOf = (rows: Totals[]): Totals => {
  const rest = { ...store }
  for (const row of rows) for (const field of fields) rest[field] -= row[field]
  return rest
}
export const ctr = (r: Totals) => (100 * r.organic) / r.impressions

// graph/recommend.cypher と同じ基準。表の中で施策の意味が行ごとに変わらないようにする。
const actionFor = (r: Totals) => (!r.leads ? 'review' : ctr(r) < 5 ? 'article' : 'ad')
export const keywords = [
  ...queries.map((r) => ({ ...r, writable: true })),
  ...otherQueries.map((r) => ({
    ...r,
    id: r.query,
    ctr: ctr(r),
    action: actionFor(r),
    writable: false,
  })),
]
export const restQueries = restOf(keywords)
export const otherArticleLeads = articleLeads - topPages.reduce((sum, [, n]) => sum + n, 0)

export const visits = [
  1720, 1980, 2007, 1640, 1580, 1710, 2420, 2890, 2530, 1920, 1615, 1500, 1490, 1430, 1360,
]
export const ranks = [9.4, 6.8, 6.2, 6.4, 6.6, 6.3, 5.8, 5.4, 5.9, 7.4, 8.2, 8.6, 8.5, 8.6, 8.9]
export const spend = [14.2, 15, 16, 17, 21, 24, 22, 23, 31, 38, 34, 26, store.cost / 10000]
export const unitCosts = [
  2630,
  2640,
  2710,
  2690,
  2450,
  2520,
  2780,
  3120,
  3680,
  4350,
  4820,
  4290,
  Math.round(store.cost / store.leads),
]
export const cpc = [
  175,
  182,
  190,
  188,
  184,
  196,
  200,
  224,
  258,
  286,
  310,
  266,
  Math.round(store.cost / store.paid),
]
// 過去の月は丸めた単価しか持たないので、件数とクリック数は概算になる。
export const leads = spend.map((n, i) => Math.round((n * 10000) / unitCosts[i]))
export const paidClicks = spend.map((n, i) =>
  i === spend.length - 1 ? store.paid : Math.round((n * 10000) / cpc[i]),
)
export const leadRates = leads.map((n, i) => Math.round((1000 * n) / paidClicks[i]) / 10)
export const months = spend.map((_, i) => new Date(2025, 10 + i, 1))
export const monthLabel = (date: Date) => date.getFullYear() + '年' + (date.getMonth() + 1) + '月'
export { articleLeads, campaigns, store, topPages }
