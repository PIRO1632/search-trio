import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createArticle } from '../server/article.ts'
import { createQueue } from '../server/queue.ts'

const prepared = [{}, {}, {}, {}] // manager、plan、interview、outline
const draft = (title) => ({
  title,
  sections: [{ heading: '料金', text: '本文', sources: ['F1', 'V1'] }],
})
const pass = { score: 95, blockers: [], fixes: [] }
const fail = { score: 80, blockers: [], fixes: ['料金の根拠がない'] }

// Neo4j と Nebius の代わりに、決めた出力を順に返す
function fake(t, outputs) {
  const settings = {
    NEO4J_URI: 'neo4j+s://example.invalid',
    NEO4J_USERNAME: 'test',
    NEO4J_PASSWORD: 'test',
    NEBIUS_API_KEY: 'test',
  }
  for (const [name, value] of Object.entries(settings)) {
    const before = process.env[name]
    t.after(() => (before === undefined ? delete process.env[name] : (process.env[name] = before)))
    process.env[name] = value
  }
  const rest = [
    ...prepared,
    outputs[0],
    { title: outputs[0].title, headings: ['料金'], reason: '検索意図' },
    { question: 'いくら？', answer: '料金を確認', sources: [] },
    ...outputs.slice(1),
  ]
  const calls = []
  const saved = []
  t.mock.method(globalThis, 'fetch', async (url, { body }) => {
    const sent = JSON.parse(body)
    if (String(url).includes('nebius')) {
      calls.push({ model: sent.model, input: JSON.parse(sent.messages[1].content) })
      assert.ok(rest.length, '余分に Nebius を呼んではいけない')
      const content = JSON.stringify(rest.shift())
      return Response.json({ choices: [{ finish_reason: 'stop', message: { content } }] })
    }
    if (sent.parameters.article) {
      saved.push(sent.parameters)
      return Response.json({ data: { fields: [], values: [] } })
    }
    const row = sent.statement.includes('Campaign')
      ? { query: '自転車 パンク' }
      : { topic: '料金', facts: [{ id: 'F1', text: '出張料' }], voice: { id: 'V1', text: '声' } }
    return Response.json({ data: { fields: Object.keys(row), values: [Object.values(row)] } })
  })
  return { calls, saved }
}

const create = (onProgress) => createArticle('puncture', onProgress)
const eightSteps = ['全体統括マネージャー', '企画', '取材', '構成', '執筆', 'SEO対策', 'GEO対策', '校閲']

test('an article that passes the first review is saved without a rewrite', async (t) => {
  const { calls, saved } = fake(t, [draft('初稿'), pass])
  const { article, steps } = await create()
  assert.equal(article.title, '初稿')
  assert.deepEqual(article.sections[0].sources, ['F1', 'V1'])
  assert.deepEqual(calls[7].input.outputs.write.sections[0].sources, ['F1'])
  assert.deepEqual(
    steps.map((step) => step.name),
    eightSteps,
  )
  assert.equal(calls.length, 8)
  assert.equal(saved.length, 1)
})

test('a blocker sends the draft and the review back for one rewrite', async (t) => {
  const first = { ...pass, score: 99, blockers: ['定休日が違う'] }
  const { calls, saved } = fake(t, [draft('初稿'), first, draft('改稿'), pass])
  const { article, steps } = await create()
  assert.equal(article.title, '改稿')
  assert.deepEqual(
    steps.map((step) => step.name),
    [...eightSteps, '執筆（書き直し）', '校閲（2回目）'],
  )
  assert.deepEqual(calls[8].input.outputs.write, draft('初稿'))
  assert.deepEqual(calls[8].input.outputs.review, first)
  assert.equal(calls[9].input.outputs.review, undefined)
  assert.deepEqual(
    saved[0].steps.map((step) => step.agent),
    ['manager', 'plan', 'interview', 'outline', 'write', 'seo', 'geo', 'review', 'write', 'review'],
  )
})

test('the queue shows why an article was rejected and nothing is saved', async (t) => {
  t.mock.method(console, 'error', () => {})
  const { saved } = fake(t, [draft('初稿'), fail, draft('改稿'), fail])
  let finish
  const finished = new Promise((resolve) => (finish = resolve))
  const store = {
    resume: async () => [],
    add: async () => {},
    start: async () => {},
    finish: async (_id, job) => finish(job),
  }
  await createQueue((_id, onProgress) => create(onProgress), store).add('puncture')
  const job = await finished
  assert.equal(job.status, 'error')
  assert.match(job.error, /80点.*料金の根拠がない/)
  assert.deepEqual(Object.keys(job.steps[3]).sort(), ['model', 'ms', 'name', 'status'])
  assert.equal(job.article, undefined)
  assert.equal(saved.length, 0)
})
