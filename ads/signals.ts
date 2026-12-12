// Only aggregate data for the selected query crosses the browser/server boundary.
export type SearchWeek = { impressions: number; clicks: number; position: number }
export type Analysis = {
  action: 'replan' | 'monitor' | 'insufficient'
  reason: string
  nextStep: string
}
export type Signals = {
  rakko?: { keyword: string; volume: number }[]
  gsc?: { current: SearchWeek; previous?: SearchWeek }
  meta?: { creative: string; clicks: number; leads: number }[]
  googleAds?: { clicks: number; leads: number; cost: number }
  feedback?: Analysis
}
export type Channel = Exclude<keyof Signals, 'feedback'>
export const channels: Record<Channel, string> = {
  rakko: 'ラッコキーワード',
  gsc: 'Google Search Console',
  meta: 'Meta広告',
  googleAds: 'Google 広告',
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw Error('入力形式を確認してください。')
  return value as Record<string, unknown>
}
function count(n: unknown) {
  if (typeof n !== 'number' || !Number.isSafeInteger(n) || n < 0)
    throw Error('件数と金額は0以上の整数で指定してください。')
  return n
}
function label(value: unknown, max = 80) {
  if (typeof value !== 'string' || !value.trim() || value.length > max || /[\r\n]/.test(value))
    throw Error(`文字列を1〜${max}文字の1行で指定してください。`)
  return value.trim()
}
function entries(value: unknown) {
  if (!Array.isArray(value) || !value.length || value.length > 10)
    throw Error('1〜10行のデータを指定してください。')
  return value.map(record)
}
function week(raw: unknown): SearchWeek {
  const w = record(raw)
  const clicks = count(w.clicks),
    impressions = count(w.impressions)
  if (clicks > impressions) throw Error('クリック数が表示回数を超えています。')
  const position = w.position
  if (typeof position !== 'number' || !Number.isFinite(position) || position < 1)
    throw Error('掲載順位は1以上の数値で指定してください。')
  return { impressions, clicks, position }
}
export function readAnalysis(value: unknown): Analysis {
  const { action, reason, nextStep } = record(value)
  if (action !== 'replan' && action !== 'monitor' && action !== 'insufficient')
    throw Error('分析結果が不正です。')
  return { action, reason: label(reason, 600), nextStep: label(nextStep, 600) }
}

// Reconstruct an allowlisted object, including when restoring persisted queue entries.
export function readSignals(value: unknown): Signals {
  const input = record(value)
  const result: Signals = {}
  if ('rakko' in input)
    result.rakko = entries(input.rakko).map((r) => ({
      keyword: label(r.keyword),
      volume: count(r.volume),
    }))
  if ('gsc' in input) {
    const gsc = record(input.gsc)
    result.gsc = { current: week(gsc.current) }
    if ('previous' in gsc) result.gsc.previous = week(gsc.previous)
  }
  if ('meta' in input)
    result.meta = entries(input.meta).map((r) => ({
      creative: label(r.creative),
      clicks: count(r.clicks),
      leads: count(r.leads),
    }))
  if ('googleAds' in input) {
    const ad = record(input.googleAds)
    result.googleAds = { clicks: count(ad.clicks), leads: count(ad.leads), cost: count(ad.cost) }
  }
  if (!Object.keys(result).length) throw Error('情報源を選んでください。')
  if ('feedback' in input) {
    if (!result.gsc?.previous) throw Error('分析には前週のデータも必要です。')
    result.feedback = readAnalysis(input.feedback)
  }
  return result
}

export function weeklyInput(id: string, page: string, signals: Signals) {
  const gsc = signals.gsc
  if (!gsc?.previous) throw Error('同じページの前週と今週の実績が必要です。')
  const metrics = ({ impressions, clicks, position }: SearchWeek) => ({
    id,
    page,
    impressions,
    organic: clicks,
    position,
    ctr: impressions ? +((100 * clicks) / impressions).toFixed(2) : null,
  })
  return { previous: metrics(gsc.previous), current: metrics(gsc.current) }
}

// Do not combine demo advertising or search figures with imported figures.
export function articleContext(query: Record<string, unknown>, signals?: Signals) {
  if (!signals) return { ...query, dataOrigin: 'Neo4j' }
  const { ad, organic, campaign, ...topic } = query
  return {
    ...topic,
    dataOrigin: 'import',
    ad: signals.googleAds,
    organic: signals.gsc?.current,
    keywords: signals.rakko,
    meta: signals.meta,
    feedback: signals.feedback,
  }
}
