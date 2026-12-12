import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { createApp } from '../server/index.ts'
import { publishToCms } from '../server/workflow-cms.ts'
import { createWorkflow } from '../server/workflow.ts'

const token = 'search-trio-local-test-access-key'
const site = {
  id: 'demo',
  name: 'デモサイト',
  mode: 'approval',
  queryIds: ['puncture', 'tires'],
  maxPerWeek: 2,
  minScore: 95,
}
const makeArticle =
  (score = 98, sources = ['F3']) =>
  async (query, onProgress) => {
    const steps = ['manager', 'plan', 'interview', 'outline', 'write', 'seo', 'geo', 'review'].map(
      (name) => ({
        agent: name,
        name,
        model: 'fixture',
        status: 'done',
        output: { score, critical: false, issues: [] },
      }),
    )
    onProgress(steps)
    return {
      article: {
        id: query,
        title: '出張修理の料金',
        body: '## 料金\n\n<架空の本文>',
        sections: [{ heading: '料金', text: '<架空の本文>', sources }],
      },
      steps,
      evidence: [],
    }
  }
const manual = (version, queryId = 'puncture') => ({
  siteId: 'demo',
  source: 'manual',
  reference: 'テスト実行',
  version,
  queryId,
})
const configFor = (t, changes = {}) => {
  const stateDir = mkdtempSync(join(tmpdir(), 'search-trio-workflow-'))
  t.after(() => rmSync(stateDir, { recursive: true, force: true }))
  return { stateDir, sites: [{ ...site, ...changes }] }
}
const jobs = { resume: async () => [] }
const facts = { list: async () => [], sections: async () => undefined }

test('approval requires the displayed revision and leaves a readable post after restart', async (t) => {
  const config = configFor(t)
  const server = createApp(makeArticle(), jobs, facts, { config, token })
  await new Promise((done) => server.listen(0, '127.0.0.1', done))
  t.after(() => {
    server.closeAllConnections()
    server.close()
  })
  const base = 'http://127.0.0.1:' + server.address().port
  const headers = { authorization: 'Bearer ' + token, 'content-type': 'application/json' }
  const submit = (path, value) =>
    fetch(base + '/api/workflows' + path, { method: 'POST', headers, body: JSON.stringify(value) })
  const waitFor = async (status) => {
    for (let i = 0; i < 50; i++) {
      const { runs } = await (await fetch(base + '/api/workflows', { headers })).json()
      if (runs[0]?.status === status) return runs[0]
      await new Promise((done) => setTimeout(done, 10))
    }
    assert.fail('実行履歴が ' + status + ' にならなかった')
  }
  assert.equal((await fetch(base + '/api/workflows')).status, 401)
  assert.equal((await submit('', manual('one'))).status, 202)
  const run = await waitFor('awaiting_approval')
  assert.equal(run.publication, undefined)
  assert.equal(
    (await submit('/' + run.id + '/review', { revision: 'old', decision: 'approve' })).status,
    400,
  )
  assert.equal(
    (
      await submit('/' + run.id + '/review', {
        revision: run.article.revision,
        decision: 'approve',
      })
    ).status,
    202,
  )
  const result = await waitFor('published')
  const page = await fetch(base + result.publication.url)
  assert.equal(page.status, 200)
  assert.match(await page.text(), /&lt;架空の本文&gt;/)
  const loaded = createWorkflow(config, makeArticle()).view().runs[0]
  assert.equal(loaded.publication.revision, run.article.revision)
})

test('autonomous runs deduplicate supplied reports and enforce site limits and grounding', async (t) => {
  const config = configFor(t, { mode: 'autonomous', maxPerWeek: 1 })
  let generated = 0
  const workflow = createWorkflow(config, async (...args) => {
    generated++
    return makeArticle()(...args)
  })
  const report = {
    ...manual('one'),
    source: 'ads',
    reference: '架空の広告レポート',
    start: '2026-12-01',
    end: '2026-12-07',
    current: { leads: 6, clicks: 8, impressions: 800 },
  }
  assert.equal(workflow.submit(report).id, workflow.submit(report).id)
  await workflow.tick()
  const published = workflow.view().runs[0]
  assert.equal(published.status, 'published')
  assert.equal(published.publishMode, 'autonomous')
  assert.equal(generated, 1)
  workflow.submit(manual('two', 'tires'))
  await workflow.tick()
  assert.equal(workflow.view().runs[0].status, 'blocked')
  assert.match(workflow.view().runs[0].error, /上限/)

  const malformed = createWorkflow(configFor(t, { mode: 'autonomous' }), async (...args) => {
    const made = await makeArticle()(...args)
    made.steps.at(-1).output = { score: 98, blockers: [] }
    return made
  })
  malformed.submit(manual('malformed-review'))
  await malformed.tick()
  assert.equal(malformed.view().runs[0].status, 'blocked')

  const noSources = createWorkflow(configFor(t, { mode: 'autonomous' }), makeArticle(98, []))
  noSources.submit(manual('no-sources'))
  await noSources.tick()
  assert.equal(noSources.view().runs[0].status, 'blocked')
  assert.equal(noSources.view().runs[0].publication, undefined)
})

test('a scheduled inbox report runs weekly analysis and retains one record across repeated scans', async (t) => {
  const config = configFor(t)
  config.inbox = join(config.stateDir, 'inbox')
  mkdirSync(config.inbox)
  const event = {
    ...manual('weekly-1'),
    source: 'weekly',
    page: '対応地域の記事',
    start: '2026-12-01',
    end: '2026-12-07',
    availableAt: '2026-12-07T23:00:00.000Z',
    previous: { clicks: 15 },
    current: { clicks: 8 },
  }
  const date = new Date('2026-12-07T20:00:00Z')
  t.mock.timers.enable({ apis: ['Date'], now: date })
  let analyses = 0
  const workflow = createWorkflow(config, makeArticle(), async ({ previous, current }) => {
    assert.equal(previous.organic, 15)
    assert.equal(current.organic, 8)
    analyses++
    return { action: 'replan', reason: '流入が減少', nextStep: '対応地域を見直す' }
  })
  writeFileSync(join(config.inbox, 'weekly.json'), JSON.stringify(event))
  await workflow.tick(true)
  assert.equal(workflow.view().runs[0].status, 'queued')
  t.mock.timers.setTime(date.getTime() + 4 * 60 * 60_000)
  await workflow.tick(true)
  await workflow.tick(true)
  assert.equal(workflow.view().runs.length, 1)
  assert.equal(workflow.view().runs[0].status, 'awaiting_approval')
  assert.match(workflow.view().runs[0].decision.reason, /対応地域を見直す/)
  assert.equal(analyses, 1)
})

test('CMS timeout after writing reconciles the same revision without publishing twice', async (t) => {
  const cache = { saved: undefined, writes: 0 }
  const keyName = 'SEARCH_TRIO_FAKE_CMS_TOKEN'
  const original = process.env[keyName]
  process.env[keyName] = 'fixture-token'
  t.after(() => {
    if (original === undefined) delete process.env[keyName]
    else process.env[keyName] = original
  })
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url === 'https://public.example.test/article') return new Response('published')
    if (options.method === 'PUT') {
      cache.writes++
      assert.equal(options.headers['if-none-match'], '*')
      cache.saved = { revision: 'edition-1', url: 'https://public.example.test/article' }
      throw new Error('timed out')
    }
    return cache.saved ? Response.json(cache.saved) : new Response(null, { status: 404 })
  })
  const cms = {
    endpoint: 'https://api.example.test/cms',
    publicOrigin: 'https://public.example.test',
    tokenEnv: keyName,
  }
  const edition = { title: '架空の記事', body: '原稿', revision: 'edition-1' }
  assert.equal((await publishToCms(cms, 'key', edition)).url, 'https://public.example.test/article')
  assert.equal((await publishToCms(cms, 'key', edition)).revision, 'edition-1')
  assert.equal(cache.writes, 1)
})

test('the mobile workflow screen changes modes and opens the published article', async (t) => {
  const config = configFor(t)
  const server = createApp(makeArticle(), jobs, facts, { config, token })
  await new Promise((done) => server.listen(0, '127.0.0.1', done))
  t.after(() => {
    server.closeAllConnections()
    server.close()
  })
  const browser = await chromium.launch(
    process.env.TRIO_BROWSER ? { channel: process.env.TRIO_BROWSER } : {},
  )
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 320, height: 800 } })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  const base = 'http://127.0.0.1:' + server.address().port
  await page.goto(base + '/#workflow')
  await page.getByLabel('ワークフローのアクセスキー').fill(token)
  await page.getByRole('button', { name: '開く', exact: true }).click()
  await page.getByRole('button', { name: 'リサーチを開始' }).click()
  await page.getByText('承認待ち', { exact: true }).waitFor({ timeout: 8000 })
  assert.equal(await page.getByRole('link', { name: '公開記事を開く' }).count(), 0)
  await page.getByText('校閲済み原稿を確認（98点）').click()
  await page.getByText('根拠ID F3').waitFor()
  await page.getByRole('button', { name: 'この版を承認して公開' }).click()
  const link = page.getByRole('link', { name: '公開記事を開く' })
  await link.waitFor({ timeout: 8000 })
  assert.equal((await fetch(base + (await link.getAttribute('href')))).status, 200)
  await page.getByLabel('実行モード').selectOption('autonomous')
  await page.getByRole('button', { name: 'モードを保存' }).click()
  await page.getByText('条件を満たした原稿は、記事ごとの承認操作なしで公開します。').waitFor()
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  assert.equal(overflow, 0)
  assert.deepEqual(errors, [])
})

test('アクセスキーのない設定では、鍵を聞かずに公開まで進む', async (t) => {
  const config = configFor(t)
  const server = createApp(makeArticle(), jobs, facts, { config })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => {
    server.closeAllConnections()
    server.close()
  })
  const browser = await chromium.launch(
    process.env.TRIO_BROWSER ? { channel: process.env.TRIO_BROWSER } : {},
  )
  t.after(() => browser.close())
  const page = await browser.newPage()
  await page.goto(`http://127.0.0.1:${server.address().port}/#workflow`)
  await page.getByRole('button', { name: 'リサーチを開始' }).click()
  await page.getByRole('button', { name: 'この版を承認して公開' }).click()
  await page.getByRole('link', { name: '公開記事を開く' }).waitFor()
  assert.equal(await page.getByLabel('ワークフローのアクセスキー').count(), 0)
})
