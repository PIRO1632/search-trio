import insights from '../graph/results.json'

export const queries = insights
export type Query = (typeof queries)[number]
export const yen = (amount: number) => '¥' + fmt(amount)
export const fmt = (value: number) => value.toLocaleString('ja-JP')
export const cpa = (r: Query) => (r.leads ? yen(Math.round(r.cost / r.leads)) : '算出不可')
export const actions: Record<string, string> = {
  article: '記事を強化',
  ad: '広告文を改善',
  review: '配信を見直す',
}

// Monthly store totals from the example report. Search.csv covers four queries only.
// Rounded CPC and CPA give estimates for the other months, not conversion records.
export const visits = [
  1720, 1980, 2007, 1640, 1580, 1710, 2420, 2890, 2530, 1920, 1615, 1500, 1490, 1430, 1360,
]
export const ranks = [9.4, 6.8, 6.2, 6.4, 6.6, 6.3, 5.8, 5.4, 5.9, 7.4, 8.2, 8.6, 8.5, 8.6, 8.9]
// Previous November uses the more precise totals printed on the reference KPI cards.
export const spend = [14.2, 15, 16, 17, 21, 24, 22, 23, 31, 38, 34, 26, 28.5]
export const unitCosts = [2630, 2640, 2710, 2690, 2450, 2520, 2780, 3120, 3680, 4350, 4820, 4290, 4191]
export const cpc = [175, 182, 190, 188, 184, 196, 200, 224, 258, 286, 310, 266, 248]
export const leadRates = [6.8, 6.9, 7, 7, 7.5, 7.8, 7.2, 7.2, 7, 6.6, 6.4, 6.2, 5.9]
export const leads = spend.map((n, i) => Math.round((n * 10000) / unitCosts[i]))
export const paidClicks = spend.map((n, i) =>
  i === spend.length - 1 ? 1150 : Math.round((n * 10000) / cpc[i]),
)
export const months = spend.map((_, i) => new Date(2025, 10 + i, 1))
export const monthLabel = (date: Date) => date.getFullYear() + '年' + (date.getMonth() + 1) + '月'
export const campaignCosts: [string, number][] = [
  ['汎用（自転車修理全般）', 14.2],
  ['自動配信（P-MAX）', 6.4],
  ['タイヤ交換・ブレーキ調整', 4.3],
  ['出張パンク修理', 2.8],
  ['指名検索（店舗名）', 0.8],
]
export const topPages: [string, number][] = [
  ['自転車パンク出張修理の料金目安', 24],
  ['電動自転車のタイヤ交換いくら？', 18],
  ['ブレーキが鳴るときの調整方法', 11],
  ['子ども乗せ自転車の点検ポイント', 9],
  ['変速ギアが切り替わらない原因', 7],
]
