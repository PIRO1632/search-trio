import { test } from 'node:test'
import assert from 'node:assert/strict'
import { request } from 'node:http'
import { rejection } from '../server/review.ts'
import { createApp } from '../server/index.ts'
import { neo4jJobs } from '../server/jobs.ts'

const evidence = [{ topic: '出張料金', missing: true, facts: [], voice: {}, related: [] }]
const step = { name: 'write', model: 'test-model', status: 'done', ms: 5, output: '途中の出力' }
const article = { id: 'a1', title: '題名', body: '## 見出し\n\n本文', sections: [] }

function memoryStore(rows = new Map()) {
  return {
    rows,
    add: async ({ id, queryId }) => void rows.set(id, { queryId, status: 'queued', steps: [] }),
    start: async (id) => void (rows.get(id).status = 'running'),
    finish: async (id, job) => void Object.assign(rows.get(id) ?? {}, structuredClone(job)),
    find: async (id) => {
      if (!rows.has(id)) return
      const { queryId, ...job } = rows.get(id)
      return job
    },
    resume: async () => {
      const queued = []
      for (const [id, row] of rows) {
        if (row.status === 'running') Object.assign(row, { status: 'error', error: '止まりました。' })
        if (row.status === 'queued') queued.push({ id, queryId: row.queryId })
      }
      return queued
    },
  }
}

async function until(check) {
  for (let i = 0; i < 100; i++) {
    if (await check()) return
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  assert.fail('待っても条件を満たさない')
}

const noFacts = {
  list: () => assert.fail('店舗情報を読んではいけない'),
  sections: () => assert.fail('店舗情報を読んではいけない'),
}

async function serve(
  t,
  create = async () => assert.fail('記事を作る処理を呼んではいけない'),
  store = memoryStore(),
  facts = noFacts,
  compare = () => assert.fail('分析の呼び出し'),
) {
  const server = createApp(create, store, facts, undefined, compare)
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => {
    server.closeAllConnections()
    server.close()
  })
  const base = `http://127.0.0.1:${server.address().port}`
  const post = (body, headers = {}) =>
    fetch(base + '/api/articles', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    })
  const get = async (id) => (await fetch(base + '/api/articles/' + id)).json()
  const finished = async (id) => {
    let job
    await until(async () => ['done', 'error'].includes((job = await get(id)).status))
    return job
  }
  const accept = async (queryId) => {
    const response = await post({ queryId })
    assert.equal(response.status, 202)
    return (await response.json()).id
  }
  return { base, post, get, finished, accept }
}

test('GET / returns the built page and unknown paths return 404', async (t) => {
  const { base } = await serve(t)
  const page = await fetch(base)
  assert.equal(page.status, 200)
  assert.match(page.headers.get('content-type'), /text\/html/)
  assert.match(await page.text(), /Search Trio/)
  assert.match(await (await fetch(base + '/check')).text(), /記事づくりの動作確認/)
  for (const path of ['/api/articles/none', '/.env', '/api/articles'])
    assert.equal((await fetch(base + path)).status, 404)
})

test('invalid requests are rejected without creating an article', async (t) => {
  const { base, post } = await serve(t)
  const cases = [
    [400, '{'],
    [400, ''],
    [400, 'null'],
    [400, {}],
    [400, { queryId: 'unknown' }],
    [400, { queryId: ['puncture'] }],
    [413, { queryId: 'x'.repeat(200_000) }],
    [415, { queryId: 'puncture' }, { 'content-type': 'text/plain' }],
    [403, { queryId: 'puncture' }, { origin: 'https://example.com' }],
    [403, { queryId: 'puncture' }, { origin: 'null' }],
  ]
  for (const [status, body, headers] of cases) {
    const response = await post(body, headers)
    assert.equal(response.status, status, JSON.stringify(body).slice(0, 60))
    assert.ok((await response.json()).error)
  }
  assert.equal((await fetch(base)).status, 200)
})

test('a page served through the tunnel can post because Host keeps the public name', async (t) => {
  const { base } = await serve(t, async () => ({ article, evidence, steps: [step] }))
  const status = await new Promise((resolve, reject) => {
    const req = request(
      base + '/api/articles',
      {
        method: 'POST',
        headers: {
          host: 'demo.trycloudflare.com',
          origin: 'https://demo.trycloudflare.com',
          'content-type': 'application/json',
        },
      },
      (res) => resolve(res.resume().statusCode),
    )
    req.on('error', reject)
    req.end(JSON.stringify({ queryId: 'puncture' }))
  })
  assert.equal(status, 202)
})

const result = { article, evidence, steps: [step] }
const doneJob = {
  status: 'done',
  steps: [{ name: 'write', model: 'test-model', status: 'done', ms: 5 }],
  article: { title: article.title, body: article.body, sections: [] },
  evidence,
}

function pausedCreate() {
  const started = []
  const finish = []
  const create = async (queryId, onProgress) => {
    started.push(queryId)
    onProgress([{ ...step, status: 'running', ms: undefined }])
    await new Promise((resolve) => finish.push(resolve))
    return result
  }
  return { create, started, finish }
}

test('articles run one at a time in the order they were accepted', async (t) => {
  const { create, started, finish } = pausedCreate()
  const { get, finished, accept } = await serve(t, create)
  const ids = []
  for (const queryId of ['puncture', 'tires', 'brakes']) ids.push(await accept(queryId))
  await until(() => started.length === 1)
  assert.deepEqual(await get(ids[0]), {
    status: 'running',
    steps: [{ name: 'write', model: 'test-model', status: 'running' }],
  })
  assert.deepEqual(await get(ids[1]), { status: 'queued', steps: [] })

  finish[0]()
  assert.deepEqual(await finished(ids[0]), doneJob)
  await until(() => started.length === 2)
  assert.equal((await get(ids[2])).status, 'queued')
  finish[1]()
  await until(() => started.length === 3)
  finish[2]()
  assert.deepEqual(await finished(ids[2]), doneJob)
  assert.deepEqual(started, ['puncture', 'tires', 'brakes'])
})

test('only ten articles can wait', async (t) => {
  const { create, started, finish } = pausedCreate()
  const { post, accept } = await serve(t, create)
  await accept('puncture')
  await until(() => started.length === 1)
  const responses = await Promise.all(Array.from({ length: 12 }, () => post({ queryId: 'tires' })))
  assert.deepEqual(responses.map((r) => r.status).sort(), [...Array(10).fill(202), 429, 429])
  assert.ok((await responses.find((r) => r.status === 429).json()).error)

  finish[0]()
  await until(() => started.length === 2)
  await accept('brakes')
})

test('a restart keeps results, resumes waiting jobs in order and fails the interrupted one', async (t) => {
  const store = memoryStore(
    new Map([
      ['00000000-0000-4000-8000-000000000001', { queryId: 'puncture', ...doneJob }],
      ['00000000-0000-4000-8000-000000000002', { queryId: 'puncture', status: 'running', steps: [] }],
      ['00000000-0000-4000-8000-000000000003', { queryId: 'tires', status: 'queued', steps: [] }],
      ['00000000-0000-4000-8000-000000000004', { queryId: 'brakes', status: 'queued', steps: [] }],
    ]),
  )
  const started = []
  const create = async (queryId) => (started.push(queryId), result)
  const { get, finished, accept } = await serve(t, create, store)
  const [done, interrupted, , last] = [...store.rows.keys()]
  await finished(await accept('chain'))
  assert.deepEqual(started, ['tires', 'brakes', 'chain'])
  assert.deepEqual(await get(done), doneJob)
  assert.equal((await get(interrupted)).status, 'error')
  assert.equal((await get(last)).status, 'done')
})

test('a server that cannot take its port leaves the jobs alone', async (t) => {
  const { base } = await serve(t)
  const store = { ...memoryStore(), resume: () => assert.fail('続きを読み込んではいけない') }
  const second = createApp(async () => result, store, noFacts)
  const error = await new Promise((resolve) => {
    second.once('error', resolve)
    second.listen(Number(new URL(base).port), '127.0.0.1')
  })
  assert.equal(error.code, 'EADDRINUSE')
})

test('a job that cannot be saved is refused and never runs', async (t) => {
  const log = t.mock.method(console, 'error', () => {})
  const store = memoryStore()
  const { add } = store
  store.add = async () => {
    throw new Error('Neo4j: secret-host')
  }
  const started = []
  const create = async (queryId) => (started.push(queryId), result)
  const { post, finished, accept } = await serve(t, create, store)
  const response = await post({ queryId: 'puncture' })
  assert.equal(response.status, 503)
  const body = await response.text()
  assert.ok(JSON.parse(body).error)
  assert.doesNotMatch(body, /secret-host/)
  assert.match(String(log.mock.calls[0].arguments[1]), /secret-host/)

  store.add = add
  await finished(await accept('tires'))
  assert.deepEqual(started, ['tires'])
})

test('jobs left from the last run are loaded again after a failure', async (t) => {
  t.mock.method(console, 'error', () => {})
  const id = '00000000-0000-4000-8000-000000000001'
  const store = memoryStore(new Map([[id, { queryId: 'tires', status: 'queued', steps: [] }]]))
  const { resume } = store
  store.resume = async () => {
    throw new Error('Neo4j: secret-host')
  }
  const { post, finished, accept } = await serve(t, async () => result, store)
  assert.equal((await post({ queryId: 'puncture' })).status, 503)
  store.resume = resume
  await accept('puncture')
  assert.equal((await finished(id)).status, 'done')
})

test('a result that cannot be saved is still returned and the next job runs', async (t) => {
  t.mock.method(console, 'error', () => {})
  const store = memoryStore()
  store.finish = async () => {
    throw new Error('Neo4j: secret-host')
  }
  const { finished, accept } = await serve(t, async () => result, store)
  const ids = [await accept('puncture'), await accept('tires')]
  for (const id of ids) assert.deepEqual(await finished(id), doneJob)
})

test('a server touches only its own jobs in Neo4j', async (t) => {
  for (const name of ['NEO4J_URI', 'NEO4J_USERNAME', 'NEO4J_PASSWORD', 'NEO4J_DATABASE']) {
    const before = process.env[name]
    t.after(() => (before === undefined ? delete process.env[name] : (process.env[name] = before)))
    process.env[name] = name === 'NEO4J_URI' ? 'neo4j+s://example.invalid' : 'test'
  }
  const sent = []
  t.mock.method(globalThis, 'fetch', async (_url, { body }) => {
    sent.push(JSON.parse(body))
    return Response.json({ data: { fields: ['id', 'queryId'], values: [['j1', 'tires']] } })
  })
  const store = neo4jJobs('pc-a:8787')
  await store.add({ id: 'j1', queryId: 'tires', createdAt: 1 })
  assert.deepEqual(await store.resume(), [{ id: 'j1', queryId: 'tires' }])
  assert.equal(sent.length, 3)
  for (const { statement, parameters } of sent) {
    assert.match(statement, /\(j:Job \{[^}]*server: \$serverId/)
    assert.equal(parameters.serverId, 'pc-a:8787')
  }
})

test('a failure hides internal details and lets the next article start', async (t) => {
  const log = t.mock.method(console, 'error', () => {})
  const { post, finished } = await serve(t, async () => {
    throw new Error('Nebius: HTTP 500 secret-host')
  })
  for (let i = 0; i < 2; i++) {
    const response = await post({ queryId: 'puncture' })
    assert.equal(response.status, 202)
    const job = await finished((await response.json()).id)
    assert.equal(job.status, 'error')
    assert.ok(job.error)
    assert.doesNotMatch(JSON.stringify(job), /Nebius|500|secret-host/)
  }
  assert.match(String(log.mock.calls[0].arguments[1]), /secret-host/)
})

test('facts are listed and traced to sections, and malformed ids never reach Neo4j', async (t) => {
  t.mock.method(console, 'error', () => {})
  const usage = [{ id: 'F3', text: '出張料', articles: 1, sections: 1 }]
  const traced = { id: 'F3', text: '出張料', articles: [] }
  const asked = []
  const facts = {
    list: async () => usage,
    sections: async (id) => (asked.push(id), id === 'F3' ? traced : undefined),
  }
  const { base } = await serve(t, undefined, undefined, facts)
  const get = (path) => fetch(base + '/api/facts' + path)
  assert.deepEqual(await (await get('')).json(), usage)
  assert.deepEqual(await (await get('/F3/sections')).json(), traced)
  for (const id of ['F99', 'V1', 'f3', 'F3%20', 'F0', 'F12345', '%7B%7D'])
    assert.equal((await get(`/${id}/sections`)).status, 404, id)
  assert.deepEqual(asked, ['F3', 'F99'])

  facts.list = async () => {
    throw new Error('Neo4j: secret-host')
  }
  const failed = await get('')
  assert.equal(failed.status, 500)
  assert.doesNotMatch(await failed.text(), /secret-host/)
})

const gsc = {
  current: { impressions: 400, clicks: 8, position: 12 },
  previous: { impressions: 800, clicks: 24, position: 8 },
}
const feedback = {
  action: 'replan',
  reason: '順位が下がりました。',
  nextStep: '見出しと本文を照合しましょう。',
}
test('2週の検索実績だけを分析。別サイト、欠測、同時実行を拒否する', async (t) => {
  const runs = []
  let finish
  const { base } = await serve(t, undefined, undefined, undefined, async (metrics) => {
    runs.push(metrics)
    return new Promise((resolve) => {
      finish = resolve
    })
  })
  const post = (body, headers = {}) =>
    fetch(base + '/api/analysis', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
    })
  const body = { queryId: 'puncture', gsc, other: '不要な入力' }
  assert.equal((await post(body, { origin: 'https://example.invalid' })).status, 403)
  assert.equal((await post({ ...body, queryId: 'other' })).status, 400)
  assert.equal((await post({ ...body, gsc: { current: gsc.current } })).status, 400)
  assert.equal(runs.length, 0)
  const response = post(body)
  await until(() => !!finish)
  assert.equal((await post(body)).status, 429)
  finish({ ...feedback, debug: '非公開' })
  assert.deepEqual(await (await response).json(), feedback)
  assert.equal(runs.length, 1)
  assert.equal(runs[0].previous.ctr, 3)
  assert.equal(runs[0].current.ctr, 2)
  assert.equal(runs[0].current.page, runs[0].previous.page)
  assert.doesNotMatch(JSON.stringify(runs), /不要な入力/)
})
test('集計の検証と復元。未処理の依頼と新規の依頼で入力が混ざらず、応答に元データを含めない', async (t) => {
  const store = memoryStore()
  const resumed = {
    id: '00000000-0000-4000-8000-000000000009',
    queryId: 'tires',
    sources: { meta: [{ creative: 'test', leads: 1, clicks: 3 }] },
  }
  store.rows.set(resumed.id, { queryId: resumed.queryId, status: 'queued', steps: [] })
  store.resume = async () => [resumed]
  const jobs = []
  let saved
  const save = store.add
  store.add = async (job) => {
    saved = job
    await save(job)
  }
  const { post, finished } = await serve(
    t,
    async (queryId, progress, _research, _database, sources) => {
      jobs.push({ queryId, sources })
      return result
    },
    store,
  )
  assert.equal(
    (await post({ queryId: 'puncture', sources: { gsc: { current: { ...gsc.current, clicks: -1 } } } }))
      .status,
    400,
  )
  const reply = await post({ queryId: 'puncture', sources: { gsc, feedback, raw: '不要な入力' } })
  assert.equal(reply.status, 202)
  const job = await finished((await reply.json()).id)
  assert.deepEqual(saved.sources, { gsc, feedback })
  assert.deepEqual(jobs, [
    { queryId: 'tires', sources: resumed.sources },
    { queryId: 'puncture', sources: { gsc, feedback } },
  ])
  assert.deepEqual(job, doneJob)
})
test('再不合格は点数と保留を伝え、内部の出力や記事を返さない', async (t) => {
  t.mock.method(console, 'error', () => {})
  const { accept, finished } = await serve(t, async (_, progress) => {
    progress([{ ...step, name: 'review', score: 100, verdict: 'hold' }])
    throw rejection({ score: 100, blockers: ['条件の不足'], fixes: [] })
  })
  const job = await finished(await accept('puncture'))
  assert.equal(job.status, 'error')
  assert.equal(job.article, undefined)
  assert.match(job.error, /重大な問題.*条件の不足/)
  assert.equal(job.steps[0].score, 100)
  assert.doesNotMatch(JSON.stringify(job), /途中の出力|内部の情報/)
})
