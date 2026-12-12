import { parse } from 'csv-parse/browser/esm/sync'
import { readSignals, type Channel, type Signals } from '../ads/signals.ts'

export const sourceInfo = {
  rakko: {
    description: '関連語・検索需要',
    format: '関連語を検索数と一緒に最大10件まで。',
    sample: 'キーワード,月間検索数\n自転車 パンク 出張 料金,320\nパンク修理 予約,140',
  },
  gsc: {
    description: '自然検索の順位・クリック数',
    format: '同じページの今週の集計を1行。公開後の比較には前週も加えます。',
    sample: '期間,表示回数,クリック数,平均掲載順位\n今週,800,8,12\n前週,800,16,8',
  },
  meta: {
    description: '広告の画像・文章への反応',
    format: '広告ごとに1行、最大10件。広告名には個人名を含めないでください。',
    sample: '広告名,クリック数,問い合わせ数\n勤務先まで出張,46,5\n事前見積もり,38,3',
  },
  googleAds: {
    description: '検索語別の問い合わせ件数',
    format: '対象の検索語を1行に集計。費用は円単位です。',
    sample: '検索語句,クリック数,問い合わせ数,費用\n自転車 パンク 出張修理,60,6,12000',
  },
}
export function template(type: Channel, query: string) {
  return sourceInfo[type].sample.replace('自転車 パンク 出張修理', query)
}

export function importTable(type: Channel, query: string, text: string): Signals {
  if (!text.trim() || text.length > 300000)
    throw Error('見出しとデータを入力してください（30万文字以内）。')
  let lines: string[][]
  try {
    lines = parse(text, {
      bom: true,
      trim: true,
      skip_empty_lines: true,
      delimiter: text.split(/\r?\n/, 1)[0].includes('\t') ? '\t' : ',',
    })
  } catch {
    throw Error('列数または引用符を確認してください。')
  }
  const [headers, ...rows] = lines
  if (!headers || !rows.length) throw Error('見出しの下にデータ行が必要です。')
  function field(row: string[], ...keys: string[]) {
    const i = headers.findIndex((h) => keys.includes(h.trim()))
    if (i === -1 || !row[i]?.trim()) throw Error('「' + keys[0] + '」の列と値を確認してください。')
    return row[i].trim()
  }
  function metric(row: string[], ...keys: string[]) {
    const value = field(row, ...keys)
      .normalize('NFKC')
      .replace(/^[¥￥]/, '')
    if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(value))
      throw Error('「' + keys[0] + '」は数値で入力してください。')
    return Number(value.replaceAll(',', ''))
  }
  const clicks = (r: string[]) =>
    metric(r, 'クリック数', 'クリック数（すべて）', 'クリック数(すべて)', 'Clicks', 'clicks')
  const leads = (r: string[]) => metric(r, '問い合わせ数', 'コンバージョン', 'leads')
  if (type === 'rakko')
    return readSignals({
      rakko: rows.map((r) => ({
        keyword: field(r, 'キーワード', '関連キーワード', 'keyword'),
        volume: metric(r, '月間検索数', '月間検索ボリューム', '検索ボリューム', 'volume'),
      })),
    })
  if (type === 'meta')
    return readSignals({
      meta: rows.map((r) => ({
        creative: field(r, '広告名', '広告の名前', 'creative'),
        clicks: clicks(r),
        leads: leads(r),
      })),
    })
  const queryColumn = headers.findIndex((h) =>
    ['検索語句', '検索語', '上位のクエリ', 'クエリ', 'query', 'Search term', 'Top queries'].includes(h),
  )
  const match = queryColumn === -1 ? rows : rows.filter((r) => r[queryColumn].trim() === query)
  if (!match.length) throw Error('選択した検索語に一致する行がありません。')
  if (type === 'googleAds') {
    if (match.length !== 1) throw Error('この検索語の実績を1行にまとめてください。')
    const r = match[0]
    return readSignals({
      googleAds: {
        clicks: clicks(r),
        leads: leads(r),
        cost: metric(r, '費用', '費用（円）', 'cost', 'Cost'),
      },
    })
  }
  const gsc: Record<string, unknown> = {}
  for (const r of match) {
    const period = headers.includes('期間') ? field(r, '期間') : '今週'
    if (!['今週', '前週'].includes(period)) throw Error('期間は今週または前週で指定してください。')
    const key = period === '今週' ? 'current' : 'previous'
    if (key in gsc) throw Error('今週と前週はそれぞれ1行ずつ指定してください。')
    gsc[key] = {
      impressions: metric(r, '表示回数', 'Impressions', 'impressions'),
      clicks: clicks(r),
      position: metric(r, '平均掲載順位', '掲載順位', 'Position', 'position'),
    }
  }
  if (!gsc.current) throw Error('今週の行が必要です。')
  return readSignals({ gsc })
}
