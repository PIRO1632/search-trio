import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createArticle } from '../server/article.ts'
import { createQueue } from '../server/queue.ts'

const write = { name: 'write', label: '執筆', model: 'writer', system: '', schema: {} }
const review = { name: 'review', label: '校閲', model: 'reviewer', system: '', schema: {} }
const draft = (title) => ({ title, sections: [{ heading: '料金', text: '本文', sources: ['F1'] }] })
const pass = { score: 95, critical: false, issues: [] }
const fail = { score: 80, critical: false, issues: ['料金の根拠がない'] }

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
  const rest = [...outputs]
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

const create = (agents, onProgress) => createArticle('puncture', onProgress, agents)

test('an article that passes the first review is saved without a rewrite', async (t) => {
  const { calls, saved } = fake(t, [draft('初稿'), pass])
  const { article, steps } = await create([write, review])
  assert.equal(article.title, '初稿')
  assert.deepEqual(article.sections[0].sources, ['F1'])
  assert.deepEqual(
    steps.map((step) => step.name),
    ['執筆', '校閲'],
  )
  assert.equal(calls.length, 2)
  assert.equal(saved.length, 1)
})

for (const [reason, first] of [
  ['a low score', fail],
  ['a critical problem', { ...fail, score: 99, critical: true }],
])
  test(`${reason} sends the draft and the issues back for one rewrite`, async (t) => {
    const { calls, saved } = fake(t, [draft('初稿'), first, draft('改稿'), pass])
    const seen = []
    const { article } = await create([write, review], (steps) => seen.push(steps.at(-1).name))
    assert.equal(article.title, '改稿')
    assert.deepEqual([...new Set(seen)], ['執筆', '校閲', '執筆（書き直し）', '校閲（2回目）'])
    assert.equal(calls[0].input.draft, undefined)
    assert.deepEqual(calls[2].input.draft, draft('初稿'))
    assert.deepEqual(calls[2].input.issues, first.issues)
    assert.deepEqual(calls[3].input.outputs, { write: draft('改稿') })
    assert.deepEqual(
      saved[0].steps.map(({ agent, position, output }) => [agent, position, JSON.parse(output)]),
      [
        ['write', 0, draft('初稿')],
        ['review', 1, first],
        ['write', 2, draft('改稿')],
        ['review', 3, pass],
      ],
    )
  })

test('an article that fails twice is not saved and the reason shows the score and issues', async (t) => {
  const { calls, saved } = fake(t, [
    draft('初稿'),
    fail,
    draft('改稿'),
    { score: 88, critical: false, issues: ['対応地域が違う', { place: '料金', fix: '税込と書く' }] },
  ])
  await assert.rejects(create([write, review]), (error) => {
    assert.match(error.message, /88点.*95点.*対応地域が違う.*料金 税込と書く/)
    return true
  })
  assert.equal(calls.length, 4)
  assert.equal(saved.length, 0)
})

test('a review in the wrong shape never passes', async (t) => {
  for (const broken of [
    null,
    {},
    { ...pass, score: '100' },
    { ...pass, score: 950 },
    { score: 100, critical: false },
    { score: 100, issues: [] },
    { ...pass, critical: 'false' },
  ]) {
    const { saved } = fake(t, [draft('初稿'), broken, draft('改稿'), broken])
    await assert.rejects(create([write, review]), /読み取れなかった/, JSON.stringify(broken))
    assert.equal(saved.length, 0)
    t.mock.restoreAll()
  }
})

test('without a review the last agent returns the article', async (t) => {
  const polish = { ...write, name: 'polish', label: undefined }
  const { saved } = fake(t, [draft('初稿'), draft('仕上げ')])
  const { article, steps } = await create([write, polish])
  assert.equal(article.title, '仕上げ')
  assert.equal(steps[1].name, 'polish')
  assert.equal(saved.length, 1)
})

test('a review that cannot cover the final draft stops before Nebius is called', async (t) => {
  const { calls } = fake(t, [])
  for (const agents of [[review], [review, write], [write, review, write]])
    await assert.rejects(create(agents), /write のあと/)
  assert.equal(calls.length, 0)
})

test('the queue shows why an article was rejected', async (t) => {
  t.mock.method(console, 'error', () => {})
  fake(t, [draft('初稿'), fail, draft('改稿'), fail])
  let finish
  const finished = new Promise((resolve) => (finish = resolve))
  const store = {
    resume: async () => [],
    add: async () => {},
    start: async () => {},
    finish: async (_id, job) => finish(job),
  }
  const queue = createQueue((id, onProgress) => create([write, review], onProgress), store)
  await queue.add('puncture')
  const job = await finished
  assert.equal(job.status, 'error')
  assert.match(job.error, /80点.*料金の根拠がない/)
  assert.deepEqual(Object.keys(job.steps[3]).sort(), ['model', 'ms', 'name', 'status'])
  assert.equal(job.article, undefined)
})
