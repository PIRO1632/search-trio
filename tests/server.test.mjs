import { test } from 'node:test'
import assert from 'node:assert/strict'
import { request } from 'node:http'
import { createApp } from '../server/index.ts'

const evidence = [{ topic: '出張料金', missing: true, facts: [], voice: {}, related: [] }]
const step = { name: 'write', model: 'test-model', status: 'done', ms: 5, output: '途中の出力' }
const article = { id: 'a1', title: '題名', body: '## 見出し\n\n本文', sections: [] }

async function serve(t, create = async () => assert.fail('記事を作る処理を呼んではいけない')) {
  const server = createApp(create)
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
    for (let i = 0; i < 100; i++) {
      const job = await get(id)
      if (job.status !== 'running') return job
      await new Promise((resolve) => setTimeout(resolve, 10))
    }
    assert.fail('ジョブが終わらない')
  }
  return { base, post, get, finished }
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

test('an article runs in the background, one at a time', async (t) => {
  let finish
  const { post, get, finished } = await serve(t, async (queryId, onProgress) => {
    assert.equal(queryId, 'puncture')
    onProgress([{ ...step, status: 'running', ms: undefined }])
    await new Promise((resolve) => (finish = resolve))
    return { article, evidence, steps: [step] }
  })
  const response = await post({ queryId: 'puncture' })
  assert.equal(response.status, 202)
  const { id } = await response.json()
  assert.deepEqual(await get(id), {
    status: 'running',
    steps: [{ name: 'write', model: 'test-model', status: 'running' }],
  })

  const second = await post({ queryId: 'tires' })
  assert.equal(second.status, 409)
  assert.ok((await second.json()).error)

  finish()
  assert.deepEqual(await finished(id), {
    status: 'done',
    steps: [{ name: 'write', model: 'test-model', status: 'done', ms: 5 }],
    article: { title: article.title, body: article.body, sections: [] },
    evidence,
  })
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
