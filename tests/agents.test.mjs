import assert from 'node:assert/strict'
import { test } from 'node:test'
import rows from '../graph/results.json' with { type: 'json' }
import example from '../seo/agents/example.json' with { type: 'json' }
import { afterReview, analyze, articleAgents, review, write } from '../seo/agents/index.mjs'

const evidence = rows.find((row) => row.id === example.queryId)

test('記事は5工程、週次分析は別。6定義をJSONにしてサーバーに渡せる', () => {
  assert.deepEqual(
    articleAgents.map((a) => a.name),
    ['plan', 'interview', 'outline', 'write', 'review'],
  )
  assert.equal(analyze.name, 'analyze')
  assert.notEqual(review.model, write.model)
  for (const agent of [...articleAgents, analyze]) {
    assert.deepEqual(Object.keys(agent).sort(), ['model', 'name', 'schema', 'system'])
    assert.deepEqual(JSON.parse(JSON.stringify(agent)), agent)
    assert.ok(agent.system.trim() && agent.model.trim())
    const output = agent === analyze ? example.weekly.analyze : example[agent.name]
    assert.deepEqual(Object.keys(output).sort(), [...agent.schema.required].sort())
    assert.equal(agent.schema.additionalProperties, false)
  }
})

test('出張修理の例で不足話題、資料の出典、見出し、画面用の原稿がつながる', () => {
  assert.deepEqual([...example.plan.topics].sort(), [...evidence.missing].sort())
  for (const { sourceId } of example.interview.facts) {
    assert.ok(example.sources.some((s) => s.sourceId === sourceId))
  }
  assert.equal(example.outline.compared, 0)
  assert.deepEqual(Object.keys(write.schema.properties), ['title', 'body'])
  const headings = [...example.write.body.matchAll(/^## (.+)$/gm)].map((match) => match[1])
  assert.deepEqual(
    headings,
    example.outline.sections.map((s) => s.heading),
  )
  assert.match(example.write.body, /駐輪場名と最寄りの出口/)
  assert.doesNotMatch(example.write.body, /12,?000|広告費/)
  assert.equal(afterReview(example.review, 0), 'human_review')
})

test('95点が境界。重大な指摘があれば高得点でも1回だけ書き直し、再不合格は保留', () => {
  const low = { score: 94, blockers: [], fixes: ['見積もりの確認方法を加える'] }
  const unsafe = { score: 100, blockers: ['広告費を修理料金と誤記'], fixes: ['金額を削除する'] }
  for (const result of [low, unsafe]) {
    assert.equal(afterReview(result, 0), 'rewrite')
    assert.equal(afterReview(result, 1), 'hold')
  }
  assert.equal(afterReview({ ...example.review, score: 95 }, 1), 'human_review')
  for (const score of [-1, 101, 99.5, '95', null]) {
    assert.throws(() => afterReview({ ...example.review, score }, 0), TypeError)
  }
  assert.throws(() => afterReview({ score: 100 }, 0), TypeError)
})

test('週次の比較例は同じ検索語・同じページ。クリック減と順位悪化で再企画', () => {
  const { previous, position, analyze: output } = example.weekly
  assert.equal(previous.id, evidence.id)
  assert.equal(previous.page, evidence.page)
  assert.ok(previous.organic > evidence.organic && previous.position < position)
  assert.equal(output.action, 'replan')
  assert.ok(analyze.schema.properties.action.enum.includes('insufficient'))
})
