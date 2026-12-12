export const passingScore = 95

export type Review = { score: number; critical: boolean; issues: string[]; valid: boolean }

// 担当者にそのまま見せてよい理由だけを入れる。接続先などの内部の詳細は普通の Error で投げる
export class ArticleRejected extends Error {}

function issueText(issue: unknown): string {
  if (typeof issue === 'string') return issue
  if (typeof issue !== 'object' || issue === null) return ''
  return Object.values(issue)
    .filter((value) => typeof value === 'string')
    .join(' ')
}

const texts = (values: unknown) =>
  Array.isArray(values)
    ? values.map((value) => issueText(value).replace(/\s+/g, ' ').trim()).filter(Boolean)
    : []

// モデルの出力は揺れるため、約束の形でなければ点数が高くても合格にしない
export function readReview(output: unknown): Review {
  const { score, blockers, fixes } = (output ?? {}) as Record<string, unknown>
  const scored = typeof score === 'number' && score >= 0 && score <= 100
  return {
    score: scored ? score : 0,
    critical: !Array.isArray(blockers) || blockers.length > 0,
    issues: [...texts(blockers), ...texts(fixes)],
    valid: scored && Array.isArray(blockers) && Array.isArray(fixes),
  }
}

export const passed = ({ score, critical, valid }: Review) => valid && !critical && score >= passingScore

export function rejection({ score, critical, issues, valid }: Review) {
  if (!valid)
    return new ArticleRejected(
      '書き直しても校閲の結果を読み取れなかったため、記事を保存しませんでした。もう一度お試しください。',
    )
  const reason = critical
    ? `重大な問題が残ったため、記事を保存しませんでした（${score}点）。`
    : `合格点に届かなかったため、記事を保存しませんでした（${score}点、合格は${passingScore}点以上）。`
  const main = issues.slice(0, 3).map((issue) => (issue.length > 80 ? issue.slice(0, 80) + '…' : issue))
  return new ArticleRejected(
    `書き直しても校閲で${reason}` + (main.length ? `主な指摘: ${main.join(' ／ ')}` : ''),
  )
}
