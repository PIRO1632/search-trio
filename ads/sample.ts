// 画面の表示専用。graph/results.json は Neo4j の投入結果と照合しているので、記事を作れない検索語はここに分ける。
export const otherQueries = [
  ['自転車 修理 近く', '自転車修理全般', 95, 27600, 7, 2400, 62],
  ['自転車 修理 料金', '自転車修理全般', 62, 16700, 4, 1500, 48],
  ['電動自転車 修理', '自転車修理全般', 48, 14900, 3, 1250, 29],
  ['電動自転車 バッテリー 交換', '自転車修理全般', 44, 12800, 1, 1900, 57],
  ['自転車 変速 調整', '自転車修理全般', 28, 6200, 1, 850, 41],
  ['自転車 鍵 紛失', '自転車修理全般', 26, 5700, 2, 980, 22],
  ['自転車 点検 料金', '自転車修理全般', 24, 5500, 2, 620, 34],
  ['子ども乗せ自転車 点検', '自転車修理全般', 18, 4300, 1, 540, 38],
  ['自転車 空気入れ 使い方', '自転車修理全般', 21, 2900, 0, 2600, 96],
  ['中古 自転車 販売', '自転車修理全般', 32, 6900, 0, 1700, 19],
  ['自転車 チューブ 交換 自分で', '自転車修理全般', 15, 2300, 0, 1350, 61],
  ['電動自転車 タイヤ 交換 料金', 'タイヤ交換・ブレーキ調整', 40, 12400, 4, 760, 25],
  ['自転車 ブレーキ 効かない', 'タイヤ交換・ブレーキ調整', 26, 7400, 2, 690, 30],
  ['自転車 出張修理 当日', '出張パンク修理', 20, 6200, 2, 430, 9],
  ['自転車 パンク 持ち込み 修理', '出張パンク修理', 16, 4600, 1, 640, 24],
  ['サンプル自転車店', '指名検索（店舗名）', 52, 5600, 6, 360, 158],
].map(([query, campaign, paid, cost, leads, impressions, organic]) => ({
  query: String(query),
  campaign: String(campaign),
  paid: Number(paid),
  cost: Number(cost),
  leads: Number(leads),
  impressions: Number(impressions),
  organic: Number(organic),
}))

export const store = {
  paid: 1150,
  cost: 285000,
  leads: 68,
  impressions: 36000,
  organic: 1360,
}

export const adImpressions = 18400

export const campaigns = [
  { name: '自転車修理全般', paid: 560, cost: 142000, leads: 27 },
  { name: '自動配信（P-MAX）', paid: 220, cost: 64000, leads: 10 },
  { name: 'タイヤ交換・ブレーキ調整', paid: 185, cost: 43000, leads: 13 },
  { name: '出張パンク修理', paid: 115, cost: 28000, leads: 10 },
  { name: '指名検索（店舗名）', paid: 70, cost: 8000, leads: 8 },
]

export const articleLeads = 96
export const topPages: [string, number][] = [
  ['自転車パンク出張修理の料金目安', 24],
  ['電動自転車のタイヤ交換いくら？', 18],
  ['ブレーキが鳴るときの調整方法', 11],
  ['子ども乗せ自転車の点検ポイント', 9],
  ['変速ギアが切り替わらない原因', 7],
]

export const visitChanges = { brokenPages: 34, broken: -820, topTwo: -1640, others: -1380, added: 280 }
