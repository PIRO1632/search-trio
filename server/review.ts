// 担当者にそのまま見せてよい理由だけを入れる。接続先などの内部の詳細は普通の Error で投げる
export class ArticleRejected extends Error {}

export function rejection(result: unknown) {
  const { score, blockers, fixes } = result as { score: number; blockers: unknown[]; fixes: unknown[] }
  const issues = [...blockers, ...fixes]
    .filter((issue) => typeof issue === 'string')
    .slice(0, 3)
    .map((issue) => (issue.length > 80 ? issue.slice(0, 80) + '…' : issue))
  return new ArticleRejected(
    `再校閲で基準を満たさなかったため、記事の保存を保留しました（${score}点、合格は95点以上で重大な問題なし）。` +
      (issues.length ? `主な指摘: ${issues.join(' ／ ')}` : ''),
  )
}
