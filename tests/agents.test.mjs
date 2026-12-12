import assert from 'node:assert/strict'
import { test } from 'node:test'
import shop from '../graph/shop.json' with { type: 'json' }
import rows from '../graph/results.json' with { type: 'json' }
import example from '../seo/agents/example.json' with { type: 'json' }
import {
  afterReview,
  agents,
  assemble,
  analyze,
  review,
  write,
  runArticleAgents,
} from '../agents/index.ts'

const row = rows.find((row) => row.id === example.queryId)
const { input, outputs, weekly } = example

test('記事は8工程、週次分析は別。9定義をJSONにしてサーバーに渡せる', () => {
  assert.deepEqual(
    agents.map((a) => a.name),
    ['manager', 'plan', 'interview', 'outline', 'write', 'seo', 'geo', 'review'],
  )
  assert.equal(analyze.name, 'analyze')
  assert.notEqual(review.model, write.model)
  for (const agent of [...agents, analyze]) {
    assert.deepEqual(Object.keys(agent).sort(), ['model', 'name', 'schema', 'system'])
    assert.deepEqual(JSON.parse(JSON.stringify(agent)), agent)
    assert.ok(agent.system.trim() && agent.model.trim())
    const output = agent === analyze ? weekly.analyze : outputs[agent.name]
    assert.deepEqual(Object.keys(output).sort(), [...agent.schema.required].sort())
    assert.equal(agent.schema.additionalProperties, false)
  }
})

test('Neo4jの出力例から、話題・店舗の事実・読者の声を各節の根拠までたどれる', () => {
  assert.equal(input.query, row.query)
  assert.deepEqual(input.ad, { clicks: row.paid, cost: row.cost, leads: row.leads })
  assert.deepEqual(input.organic, { impressions: row.impressions, clicks: row.organic })
  assert.deepEqual(
    input.evidence.filter((e) => e.missing).map((e) => e.topic),
    row.missing,
  )
  assert.deepEqual([...outputs.plan.topics].sort(), [...row.missing].sort())
  const known = new Map(input.evidence.flatMap((e) => [...e.facts, e.voice]).map((s) => [s.id, s.text]))
  const source = new Map([...shop.facts, ...shop.voices].map((s) => [s.id, s.text]))
  for (const [id, text] of known) assert.equal(text, source.get(id))
  for (const fact of outputs.interview.facts) assert.equal(known.get(fact.id), fact.text)
  for (const section of outputs.write.sections) {
    assert.ok(section.sources.length > 0)
    for (const id of section.sources) assert.ok(known.has(id))
  }
  assert.equal(outputs.outline.compared, 0)
  assert.deepEqual(
    outputs.write.sections.map((s) => s.heading),
    outputs.outline.sections.map((s) => s.heading),
  )
})

test('執筆単独でも校閲後でも題名と根拠付きの節が残る。料金と水曜定休を保つ', () => {
  const candidate = assemble(outputs)
  assert.equal(candidate.title, outputs.seo.title)
  assert.deepEqual(
    candidate.sections.slice(1).map((s) => s.heading),
    outputs.seo.headings,
  )
  assert.deepEqual(
    candidate.sections.slice(1).map((s) => s.text),
    outputs.write.sections.map((s) => s.text),
  )
  assert.deepEqual(candidate.sections[0], {
    heading: outputs.geo.question,
    text: outputs.geo.answer,
    sources: ['F1', 'F3'],
  })
  for (const output of [outputs.write, candidate]) {
    const body = output.sections.map((s) => '## ' + s.heading + '\\n\\n' + s.text).join('\\n\\n')
    assert.match(body, /3km以内で1,100円、3kmを超えて8km以内で2,200円/)
    assert.match(body, /水曜日は定休日/)
    assert.doesNotMatch(body, /12,?000|広告費|平日/)
  }
  assert.equal(afterReview(outputs.review, 0), 'human_review')
})

test('95点が境界。重大な指摘があれば高得点でも1回だけ書き直し、再不合格は保留', () => {
  const low = { score: 94, blockers: [], fixes: ['見積もりの確認方法を加える'], title: '', sections: [] }
  const unsafe = { ...low, score: 100, blockers: ['広告費を修理料金と誤記'], fixes: ['金額を削除する'] }
  for (const result of [low, unsafe]) {
    assert.equal(afterReview(result, 0), 'rewrite')
    assert.equal(afterReview(result, 1), 'hold')
  }
  assert.equal(afterReview({ ...outputs.review, score: 95 }, 1), 'human_review')
  for (const score of [-1, 101, 99.5, '95', null]) {
    assert.throws(() => afterReview({ ...outputs.review, score }, 0), TypeError)
  }
  assert.throws(() => afterReview({ score: 100 }, 0), TypeError)
})

test('週次の比較例は同じ検索語・同じページ。クリック減と順位悪化で再企画', () => {
  const { previous, current, analyze: output } = weekly
  assert.equal(previous.id, current.id)
  assert.equal(previous.page, current.page)
  assert.ok(previous.organic > current.organic && previous.position < current.position)
  assert.equal(output.action, 'replan')
  assert.ok(analyze.schema.properties.action.enum.includes('insufficient'))
})

test('差し戻し時だけ執筆と校閲をもう一度実行し、古い採点を再校閲に渡さない', async () => {
  const calls = []
  const fail = { score: 94, blockers: [], fixes: ['定休日を確認する'], title: '', sections: [] }
  const correction = { ...assemble(outputs), title: '修正済み' }
  const result = await runArticleAgents(async ({ name }, previous) => {
    calls.push(name)
    if (name === 'review') {
      assert.ok(!Object.hasOwn(previous, 'review'))
      const initial = calls.length === agents.length
      assert.equal(previous.write, initial ? outputs.write : correction)
      assert.deepEqual(previous.candidate, initial ? assemble(outputs) : correction)
      return initial ? fail : outputs.review
    }
    if (calls.length === agents.length + 1) {
      assert.equal(previous.review, fail)
      assert.equal(previous.write, outputs.write)
      assert.deepEqual(previous.candidate, assemble(outputs))
      return correction
    }
    return outputs[name]
  })
  assert.equal(result, correction)
  assert.deepEqual(calls, [...agents.map((a) => a.name), 'write', 'review'])
})

test('初回合格で終了。再校閲でも重大な誤りがある場合は保存前に止める', async () => {
  const steps = []
  await runArticleAgents(async ({ name }) => {
    steps.push(name)
    return outputs[name]
  })
  assert.deepEqual(
    steps,
    agents.map((a) => a.name),
  )
  let calls = 0
  await assert.rejects(
    runArticleAgents(async ({ name }) => {
      calls++
      if (name === 'review') return { ...outputs.review, blockers: ['定休日が資料と違う'] }
      return outputs[name]
    }),
    /保存を保留/,
  )
  assert.equal(calls, agents.length + 2)
})

test('校閲結果の転記に誤りがあっても、保存するのは採点の対象になった原稿', async () => {
  const approved = await runArticleAgents(async ({ name }) =>
    name === 'review' ? { ...outputs.review, title: '転記ミス' } : outputs[name],
  )
  assert.deepEqual(approved, assemble(outputs))
})

test('SEOの節数が違う場合やGEOに架空の出典がある場合は校閲前に止まる。根拠なしの回答は載せない', async () => {
  const ids = new Set(['F1', 'F3'])
  assert.throws(
    () => assemble({ ...outputs, seo: { ...outputs.seo, headings: ['見出し'] } }, ids),
    /SEO/,
  )
  const invalid = { ...outputs.geo, sources: ['F1', 'V1'] }
  const calls = []
  await assert.rejects(
    runArticleAgents(async ({ name }) => {
      calls.push(name)
      return name === 'geo' ? invalid : outputs[name]
    }, ids),
    /GEO/,
  )
  assert.equal(calls.at(-1), 'geo')
  const article = assemble({ ...outputs, geo: { ...outputs.geo, sources: [] } }, ids)
  assert.equal(article.sections.length, outputs.write.sections.length)
  assert.ok(article.sections.every((s) => s.text !== outputs.geo.answer))
})
