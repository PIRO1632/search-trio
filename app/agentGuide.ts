import {
  ChartNoAxesCombined,
  FilePenLine,
  ListTree,
  MessagesSquare,
  ShieldCheck,
  Target,
} from 'lucide-react'
import { agents, analyze } from '../agents'
import example from '../seo/agents/example.json'

const summaries = {
  plan: {
    label: '企画',
    Icon: Target,
    color: '#6254e9',
    role: '依頼する前に読者が知りたいことを絞ります。',
    input: '検索語、検索の目的、広告と自然検索の実績',
    output: '読者の疑問、選んだ理由、話題の優先順位',
    rule: '既存ページで説明が足りない話題を優先。',
  },
  interview: {
    label: '取材',
    Icon: MessagesSquare,
    color: '#147ac9',
    role: '店舗の事実とお客様の声を分けて整理します。',
    input: '企画で選んだ話題、店舗情報、お客様の声',
    output: '出典付きの事実、許可済み写真のID、質問',
    rule: '修理内容が一致する事実だけを採用。矛盾や不明点は質問に。',
  },
  outline: {
    label: '構成',
    Icon: ListTree,
    color: '#008a79',
    role: '読者の疑問に答える順に見出しを並べます。',
    input: '読者の疑問、優先する話題、取材の結果',
    output: '2〜4個の見出しと各節の目的、比較件数',
    rule: '検索結果があれば上位10件まで比較。現在の入力では0件。',
  },
  write: {
    label: '執筆',
    Icon: FilePenLine,
    color: '#c26a14',
    role: '各節に根拠を付けて、記事を書きます。',
    input: '構成、店舗の事実、書き直す場合は前稿と指摘',
    output: '記事タイトル、各節の見出し・本文・根拠ID',
    rule: '料金や曜日などの条件を保ち、不明点は確認方法を案内。',
  },
  review: {
    label: '校閲',
    Icon: ShieldCheck,
    color: '#8753cf',
    role: '原稿と根拠を照合し、100点満点で採点します。',
    input: '執筆原稿、根拠資料、取材と構成の結果',
    output: '点数、重大な問題、修正指示、合格時の原稿',
    rule: '95点以上かつ重大な問題がなければ合格。書き直しは1回まで。再不合格なら保存を保留。',
  },
  analyze: {
    label: '分析',
    Icon: ChartNoAxesCombined,
    color: '#117c9b',
    role: '公開後の検索実績を比べ、改善案を出します。',
    input: '同じ検索語・ページの前週と今週の実績',
    output: '再企画・経過観察・情報不足の判定と次の行動',
    rule: '順位の悪化か自然検索クリックの減少で再企画。比較できなければ情報不足。',
  },
}

export const guide = [...agents, analyze].map((agent) => ({
  ...agent,
  ...summaries[agent.name as keyof typeof summaries],
}))

export function sampleFor(name: string) {
  const { weekly, input, outputs } = example
  if (name === analyze.name) {
    const { analyze: output, ...input } = weekly
    return { input, output }
  }
  const previous = agents.slice(
    0,
    agents.findIndex((a) => a.name === name),
  )
  return {
    input: {
      ...input,
      outputs: Object.fromEntries(
        previous.map((a) => [a.name, outputs[a.name as keyof typeof outputs]]),
      ),
    },
    output: outputs[name as keyof typeof outputs],
  }
}
