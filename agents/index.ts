import { interview, outline, plan, review, write } from '../seo/agents/definitions.ts'
import type { Agent } from '../server/nebius.ts'

// 上から順に動く。label は作成中の画面にそのまま出る
export const agents: Agent[] = [
  { ...plan, label: '企画' },
  { ...interview, label: '取材' },
  { ...outline, label: '構成' },
  { ...write, label: '執筆' },
  {
    ...review,
    label: '校閲',
    // Qwen3-30B は問題のない記述まで blockers に入れ、4本中3本を不合格にした
    model: 'openai/gpt-oss-120b',
    system:
      review.system +
      '\nsources に voice の id があるのは、その疑問に答えた記録なので正しい。voice の内容を店の事実として書いた場合だけ指摘する。問題のない点は blockers と fixes に書かない。',
  },
]
