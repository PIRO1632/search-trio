import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { chromium } from 'playwright'
import { agents, analyze, write } from '../agents/index.ts'
import { createApp } from '../server/index.ts'
import { maxPromptLength, promptStore } from '../server/prompts.ts'

let browser
before(async () => {
  browser = await chromium.launch(process.env.TRIO_BROWSER ? { channel: process.env.TRIO_BROWSER } : {})
})
after(async () => browser?.close())

const jobs = {
  resume: async () => [],
  add: async () => {},
  start: async () => {},
  finish: async () => {},
  find: async () => undefined,
}
const facts = { list: async () => [], sections: async () => undefined }
const made = {
  article: { id: 'a', title: '題名', body: '本文', sections: [] },
  evidence: [],
  steps: [],
}

function tempFile(t) {
  const dir = mkdtempSync(join(tmpdir(), 'search-trio-prompts-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return join(dir, 'data', 'agent-prompts.json')
}
async function serve(t, file, create = async () => made) {
  const server = createApp(create, jobs, facts, undefined, undefined, promptStore(file))
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => {
    server.closeAllConnections()
    server.close()
  })
  const base = 'http://127.0.0.1:' + server.address().port
  const send = (method, path, body, headers = {}) =>
    fetch(base + path, {
      method,
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
    })
  const prompts = async () => (await fetch(base + '/api/agents')).json()
  return { base, send, prompts }
}

test('編集した指示文は再起動しても残り、元に戻すと最初の定義になる', async (t) => {
  const file = tempFile(t)
  const first = await serve(t, file)
  assert.deepEqual(
    await first.prompts(),
    [...agents, analyze].map(({ name, system }) => ({ name, system, edited: false })),
  )
  const saved = await first.send('PUT', '/api/agents/write', { system: '短く書く。' })
  assert.deepEqual(await saved.json(), { name: 'write', system: '短く書く。', edited: true })

  const restarted = await serve(t, file)
  const find = async () => (await restarted.prompts()).find((prompt) => prompt.name === 'write')
  assert.equal((await find()).system, '短く書く。')
  assert.deepEqual(readdirSync(join(file, '..')), ['agent-prompts.json'])

  assert.equal((await restarted.send('DELETE', '/api/agents/write', {})).status, 200)
  assert.deepEqual(await find(), { name: 'write', system: write.system, edited: false })
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), {})
})

test('保存ファイルが壊れていれば最初の指示文で動き、ログに残し、もう一度保存できる', (t) => {
  const file = tempFile(t)
  mkdirSync(dirname(file))
  const log = t.mock.method(console, 'error', () => {})
  for (const broken of ['', '{"write":', 'null', '{"write":5}', '{"write":""}']) {
    writeFileSync(file, broken)
    log.mock.resetCalls()
    assert.deepEqual(agents.map(promptStore(file).apply), agents, broken)
    assert.equal(log.mock.callCount(), 1, broken)
  }
  writeFileSync(file, '{"write":5,"seo":"題名を整える。"}')
  const prompts = promptStore(file)
  assert.deepEqual(
    prompts.list().filter((prompt) => prompt.edited),
    [{ name: 'seo', system: '題名を整える。', edited: true }],
  )
  prompts.edit('write', '短く書く。')
  assert.equal(promptStore(file).apply(write).system, '短く書く。')
})

test('空・長すぎる指示文、知らない担当、別サイトからの変更を断る', async (t) => {
  const { send, prompts } = await serve(t, tempFile(t))
  const before = await prompts()
  const put = (system, headers) => send('PUT', '/api/agents/write', { system }, headers)
  for (const system of ['', ' \n', undefined, 1, 'あ'.repeat(maxPromptLength + 1)])
    assert.equal((await put(system)).status, 400)
  assert.equal((await put('変更', { origin: 'https://example.invalid' })).status, 403)
  assert.equal((await put('変更', { 'content-type': 'text/plain' })).status, 415)
  for (const name of ['unknown', '__proto__'])
    assert.equal((await send('PUT', '/api/agents/' + name, { system: '変更' })).status, 404)
  assert.deepEqual(await prompts(), before)
  assert.equal((await put('あ'.repeat(maxPromptLength))).status, 200)
})

test('変更は指示文だけに効き、作成中の記事ではなく次の記事から使う', async (t) => {
  const runs = []
  let finish
  const { send } = await serve(t, tempFile(t), async (_queryId, _onProgress, options) => {
    runs.push(options.agents)
    if (runs.length === 1) await new Promise((resolve) => (finish = resolve))
    return made
  })
  const until = async (done) => {
    for (let i = 0; i < 100 && !done(); i++) await new Promise((resolve) => setTimeout(resolve, 10))
    assert.ok(done())
  }
  await send('POST', '/api/articles', { queryId: 'puncture' })
  await until(() => finish)
  await send('PUT', '/api/agents/write', { system: '変更後', name: 'other', schema: {}, model: 'other' })
  assert.deepEqual(runs[0], agents)
  finish()
  await send('POST', '/api/articles', { queryId: 'puncture' })
  await until(() => runs.length === 2)
  assert.deepEqual(
    runs[1],
    agents.map((agent) => (agent.name === 'write' ? { ...agent, system: '変更後' } : agent)),
  )
})

test('スマホの一覧で編集・保存し、再読み込みしても残り、元に戻せる', async (t) => {
  const { base } = await serve(t, tempFile(t))
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
  page.setDefaultTimeout(4500)
  const errors = []
  page.on('pageerror', (error) => errors.push(String(error)))
  t.after(() => page.close())
  await page.goto(base + '/#agents')
  const card = page.locator('.agentCard.write')
  const open = () => page.getByRole('button', { name: '執筆エージェントの定義を見る' }).click()
  const dialog = page.getByRole('dialog')
  const text = dialog.getByLabel('執筆エージェントの指示文')
  const button = (name) => dialog.getByRole('button', { name, exact: true })

  await open()
  assert.equal(await text.inputValue(), write.system)
  assert.ok(await button('保存').isDisabled())
  assert.ok(await button('元に戻す').isDisabled())
  await text.fill('短く書く。')
  await button('出力スキーマ').click()
  assert.deepEqual(JSON.parse(await dialog.locator('pre').textContent()), write.schema)
  await button('指示文').click()
  await button('保存').click()
  await dialog.getByText('保存しました').waitFor()
  assert.ok(await dialog.evaluate((el) => el.scrollWidth === el.clientWidth))
  await page.reload()
  await card.getByText('編集済み').waitFor()
  assert.equal(await page.getByText('編集済み').count(), 1)
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0)
  await open()
  assert.equal(await text.inputValue(), '短く書く。')
  await button('元に戻す').click()
  await dialog.getByText('最初の指示文に戻しました').waitFor()
  assert.equal(await text.inputValue(), write.system)
  await button('閉じる').click()
  assert.equal(await page.getByText('編集済み').count(), 0)
  assert.deepEqual(errors, [])
})
