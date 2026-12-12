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

// モデルの出力は揺れるため、約束の形でなければ点数が高くても合格にしない
export function readReview(output: unknown): Review {
  const { score, critical, issues } = (output ?? {}) as Record<string, unknown>
  const scored = typeof score === 'number' && Number.isInteger(score) && score >= 0 && score <= 100
  return {
    score: scored ? score : 0,
    critical: critical !== false,
    issues: Array.isArray(issues)
      ? issues.map((issue) => issueText(issue).replace(/\s+/g, ' ').trim()).filter(Boolean)
      : [],
    valid: scored && typeof critical === 'boolean' && Array.isArray(issues),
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
