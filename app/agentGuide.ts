import {
  ChartNoAxesCombined,
  FilePenLine,
  ListTree,
  MessagesSquare,
  ShieldCheck,
  Target,
  Workflow,
  BrainCircuit,
  TextSearch,
} from 'lucide-react'
import { agents, analyze, assemble, forReview, review } from '../agents'
import example from '../seo/agents/example.json'

const summaries = {
  manager: {
    Icon: Workflow,
    color: '#5948e9',
    label: '全体統括マネージャー',
    role: '検索と広告のデータから優先課題を決め、各エージェントに仕事を割り振ります。',
    input: '検索語、検索・広告の実績、店舗資料、公開後の改善案',
    output: '優先課題とその理由、企画・取材への指示、SEO・GEOの方針、校閲の重点',
    rule: '95点未満または重大な誤りがあれば、執筆と校閲を1回だけやり直します。再び不合格なら、保存を保留して人に判断を求めます。',
    example: '出張料を含めた修理の総額を先に示すよう、各担当に指示。',
    short: '統括',
  },
  plan: {
    Icon: Target,
    color: '#6254e9',
    label: '記事企画エージェント',
    role: '検索や広告の実績を読み、依頼を検討している人が最も知りたいことを一つに絞ります。',
    input: '検索語、検索の目的、広告と自然検索の実績',
    output: '読者の疑問、選んだ理由、話題の優先順位',
    rule: '既存の記事だけでは解決できない疑問を優先します。',
    example: '「出張修理はいくらかかる？」という疑問を記事のテーマに。',
    short: '記事企画',
  },
  interview: {
    Icon: MessagesSquare,
    color: '#147ac9',
    label: '取材エージェント',
    role: '店舗資料で確認できることと、お客様が知りたいことを分けて整理します。',
    input: '企画で選んだ話題、店舗情報、お客様の声',
    output: '出典付きの事実、許可済み写真のID、質問',
    rule: '資料どうしで内容が異なる場合や、根拠が足りない場合は確認事項として残します。',
    example: '料金表で、パンク修理1か所は1,320円、店から4kmの出張料は2,200円と確認。',
    short: '取材',
  },
  outline: {
    Icon: ListTree,
    color: '#008a79',
    label: '構成エージェント',
    role: '読者の疑問に答える順に見出しを並べます。',
    input: '読者の疑問、優先する話題、取材の結果',
    output: '2〜4個の見出し、各節で答える疑問、実際に比較した記事数',
    rule: '検索結果が提供された場合だけ上位10件までを比較します。',
    example: '「対応エリア」「出張料と修理費」「予約方法」の順に整理。',
    short: '構成',
  },
  write: {
    Icon: FilePenLine,
    color: '#c26a14',
    label: '執筆エージェント',
    role: '取材で確認した事実を使い、申し込む前の不安を解消する記事を書きます。',
    input: '構成、店舗の事実、書き直す場合は前稿と指摘',
    output: 'タイトル、見出し、本文、各節の出典',
    rule: '金額や曜日を適用条件とともに示し、未確認の点はお店に尋ねる方法を案内します。',
    example: '「修理費とは別に、店からの距離に応じて出張料がかかります」',
    short: '執筆',
  },
  seo: {
    Icon: TextSearch,
    color: '#2065d0',
    label: 'SEO対策エージェント',
    role: '自然検索で読者が探している内容と、記事のタイトルや見出しが一致するように整えます。',
    input: '検索語、検索意図、表示回数とクリック数、記事のタイトル・見出し・本文',
    output: '記事タイトル、各節の見出し、改善理由',
    rule: '検索語を不自然に繰り返さず、本文で答えられる内容だけをタイトルに使います。',
    example: 'タイトル案「自転車の出張パンク修理はいくら？ 料金と対応エリア」',
    short: 'SEO対策',
  },
  geo: {
    Icon: BrainCircuit,
    color: '#8747bb',
    label: 'GEO対策エージェント',
    role: '生成AIの回答で情報が正確に参照されるように、質問への答えとその根拠をまとめます。',
    input: '読者の疑問、原稿、料金表・店舗情報などの出典、適用条件',
    output: '読者の質問、条件を含めた短い回答、参照した店舗資料のID',
    rule: '回答だけを読んでも条件が伝わるようにします。料金の試算と確定金額を区別し、根拠のない数字や出典は作りません。',
    example: '店から4km、パンク1か所の例では、料金表から税込3,520円と試算。',
    short: 'GEO対策',
  },
  review: {
    Icon: ShieldCheck,
    color: '#147763',
    label: '校閲エージェント',
    role: '記事を店舗の資料と照合し、事実関係と読みやすさを確認します。',
    input: '原稿、出典となる資料、取材結果、記事の構成',
    output: '点数、重大な問題、修正指示',
    rule: '正確さ40点、疑問への回答25点、必要な話題の網羅20点、読みやすさと次の行動15点。95点以上で重大な問題がない場合に合格とします。',
    example: '「平日受付」と「水曜定休」の食い違いを見つけ、執筆担当に修正を依頼。',
    short: '校閲',
  },
  analyze: {
    Icon: ChartNoAxesCombined,
    color: '#117c9b',
    label: '効果分析エージェント',
    role: '同じ検索語とページについて、前週と今週の実績を比べて次の改善策を提案します。',
    input: '同じ検索語・ページの前週と今週の実績',
    output: '再企画・経過観察・情報不足の判定と次の行動',
    rule: '順位が下がるか、自然検索のクリック数が減った場合に見直しを提案します。比較できる数値がなければその旨を伝えます。',
    example: '掲載順位が8位から12位に低下。出張エリアの説明を見直すよう提案。',
    short: '効果分析',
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
  const prior = Object.fromEntries(
    previous.map((a) => [a.name, outputs[a.name as keyof typeof outputs]]),
  )
  const context =
    name === review.name
      ? { ...prior, write: forReview(assemble(prior), new Set(input.evidence.map((e) => e.voice.id))) }
      : prior
  return { input: { ...input, outputs: context }, output: outputs[name as keyof typeof outputs] }
}
