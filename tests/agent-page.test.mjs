import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import { agents, analyze, review, write, assemble } from '../agents/index.ts'
import example from '../seo/agents/example.json' with { type: 'json' }

const file = new URL('../dist/index.html', import.meta.url)
const html = await readFile(file, 'utf8')
const article = { title: '出張修理の料金', body: '## 出張料\n\n料金を確認しましょう。' }
const steps = [...agents, write, review].map(({ name }, i) => ({
  name,
  status: 'done',
  model: 'test-' + name,
  ms: 1234 + i * 100,
}))
const running = (i) => [
  ...steps.slice(0, i),
  { name: steps[i].name, model: steps[i].model, status: 'running' },
]
let browser
before(async () => {
  browser = await chromium.launch(process.env.TRIO_BROWSER ? { channel: process.env.TRIO_BROWSER } : {})
})
after(async () => browser?.close())

async function open(t, width, api) {
  const page = await browser.newPage({ viewport: { width, height: 820 } })
  page.setDefaultTimeout(4500)
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  t.after(async () => {
    await page.close()
    assert.deepEqual(errors, [])
  })
  // Intercept every network request, including unexpected ones. Never contact real services.
  await page.route(/^https?:/, async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    if (api && url.origin === 'https://trio.test') {
      if (url.pathname === '/') return route.fulfill({ contentType: 'text/html', body: html })
      if (url.pathname === '/api/analysis' && req.method() === 'POST' && api.analyze) {
        return api.analyze(route, req.postDataJSON())
      }
      if (url.pathname === '/api/articles' && req.method() === 'POST') {
        api.posts.push(req.postDataJSON())
        return route.fulfill({ status: api.postStatus ?? 202, json: { id: 'job-1' } })
      }
      if (url.pathname === '/api/articles/job-1' && req.method() === 'GET')
        return route.fulfill({ status: api.getStatus ?? 200, json: api.job })
    }
    errors.push(req.url())
    return route.abort()
  })
  await page.goto(api ? 'https://trio.test/' : file.href)
  await page.locator('.metric').first().waitFor()
  return page
}

const button = (p, name) => p.getByRole('button', { name, exact: true })
const link = (p, name) => p.getByRole('link', { name, exact: true })
const start = (p) => button(p, '記事を作成')
const checkWidth = async (p) => {
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0)
}

test('単体HTMLの9定義は実際の指示文・モデル・スキーマ・入出力例と一致し、通信しない', async (t) => {
  assert.doesNotMatch(
    html,
    /NEBIUS_API_KEY|NEO4J_PASSWORD|api\.tokenfactory|\/chat\/completions|Bearer [A-Za-z0-9._-]+/,
  )
  const p = await open(t, 1366)
  await link(p, 'AIエージェント').click()
  await p.getByText(/自動実行されません/).waitFor()
  assert.equal(await p.locator('.stage.waiting').count(), agents.length)
  assert.equal(await p.locator('.agentCard').count(), agents.length + 1)
  assert.equal(await p.locator('.stage.running,.isActive').count(), 0)
  const outputs = {}
  for (const [i, agent] of [...agents, analyze].entries()) {
    const card = p.locator('.agentCard').nth(i)
    assert.equal((await card.locator('.agentModel').textContent()).trim(), agent.model)
    await card.getByRole('button').click()
    const dialog = p.getByRole('dialog')
    const code = dialog.locator('pre')
    assert.equal(await code.textContent(), agent.system)
    await button(dialog, '出力スキーマ').click()
    assert.deepEqual(JSON.parse(await code.textContent()), agent.schema)
    await button(dialog, '入出力例').click()
    const sample = JSON.parse(await code.textContent())
    if (agent === analyze) {
      const { analyze: output, ...input } = example.weekly
      assert.deepEqual(sample, { input, output })
    } else {
      if (agent === review) {
        outputs.write = assemble(outputs)
        for (const section of outputs.write.sections)
          section.sources = section.sources.filter((id) => id.startsWith('F'))
      }
      assert.deepEqual(sample.input, { ...example.input, outputs })
      assert.deepEqual(sample.output, example.outputs[agent.name])
      outputs[agent.name] = sample.output
    }
    await p.keyboard.press('Escape')
  }
  for (const width of [320, 360, 375, 390, 521, 621, 675, 751, 781, 911, 991, 1081, 1201, 1366]) {
    await p.setViewportSize({ width, height: 800 })
    await checkWidth(p)
    await button(p, '校閲エージェントの定義を見る').click()
    const dialog = p.getByRole('dialog')
    await button(dialog, '出力スキーマ').click()
    assert.ok(
      await dialog.evaluate(
        (el) =>
          el.scrollWidth === el.clientWidth &&
          el.querySelector('pre').scrollWidth === el.querySelector('pre').clientWidth,
      ),
    )
    await button(dialog, '閉じる').click()
  }
})

test('単体の模擬再生は明示して停止でき、ページ移動しても原稿を作らない', async (t) => {
  const p = await open(t, 390)
  await link(p, 'AIエージェント').click()
  await button(p, '進行例を再生').click()
  await p.locator('.progressTitle').getByText('模擬再生', { exact: true }).waitFor()
  await p.locator('.stage.running').waitFor()
  await link(p, '記事作成に戻る').click()
  await button(p, '再生を停止').click()
  assert.equal(await p.locator('.stage.running').count(), 0)
  assert.equal(await start(p).count(), 0)
  await link(p, '記事一覧').click()
  await p.getByRole('heading', { name: '記事一覧' }).waitFor()
  await p.getByText('下書きはまだありません').waitFor()
})

test('通常の8工程：準備中は稼働なし。画面往復・連打で二重起動せず、別の下書きに保存', async (t) => {
  const api = { posts: [], job: { status: 'running', steps: [] } }
  const p = await open(t, 1366, api)
  await p.getByText('このテーマで記事を作成').click()
  const confirmation = p.getByRole('radio', { name: '確認モード' })
  assert.ok(await confirmation.isChecked())
  await start(p).evaluate((b) => {
    b.click()
    b.click()
  })
  await p.getByText('記事の準備中').waitFor()
  assert.equal(await p.locator('.stage.running').count(), 0)
  api.job.steps = running(3)
  await p.getByText('構成エージェントを実行中').waitFor()
  await p.getByText(/test-outline/).waitFor()
  await p.getByText(/経過 [1-9]/).waitFor()
  await link(p, 'AIの定義を見る').click()
  await p.locator('.agentCard.outline.isActive').getByText('実行中').waitFor()
  await link(p, '記事作成に戻る').click()
  assert.ok(await confirmation.isChecked())
  assert.ok(await start(p).isDisabled())
  await link(p, '記事一覧').click()
  await p.getByText('構成エージェントを実行中').waitFor()
  api.job = { status: 'done', steps: steps.slice(0, agents.length), article }
  await link(p, '下書きを開く').click()
  assert.equal(await p.locator('.editor input').inputValue(), article.title)
  assert.equal(await p.locator('.stage.done').count(), agents.length)
  assert.equal(await p.locator('.editor textarea').inputValue(), article.body)
  await p.locator('.editor textarea').fill('本人が編集した本文')
  await p.reload()
  assert.equal(await p.locator('.editor textarea').inputValue(), '本人が編集した本文')
  await link(p, '記事一覧').click()
  await p.getByRole('heading', { name: '記事一覧' }).waitFor()
  assert.equal(await p.locator('.draft').count(), 1)
  assert.deepEqual(api.posts, [{ queryId: example.queryId }])
})

test('スマホの差し戻し：再読み込み後も同じジョブで再執筆・再校閲を区別', async (t) => {
  const api = { posts: [], job: { status: 'running', steps: running(agents.length) } }
  const p = await open(t, 320, api)
  await p.emulateMedia({ reducedMotion: 'reduce' })
  await p.getByText('このテーマで記事を作成').click()
  await start(p).click()
  await p.getByText('執筆エージェント（2回目）を実行中').waitFor()
  await checkWidth(p)
  await link(p, 'AIエージェント').click()
  await p.locator('.isActive').waitFor()
  await p.reload()
  await p.getByText('執筆エージェント（2回目）を実行中').waitFor()
  assert.equal(await p.locator('.stage').count(), agents.length + 2)
  assert.match(await p.locator('.stage.returned').innerText(), /差し戻し/)
  assert.match(await p.locator('.stage.running').innerText(), /再執筆/)
  assert.equal(
    await p.locator('.stage.running span svg').evaluate((el) => getComputedStyle(el).animationName),
    'none',
  )
  await checkWidth(p)
  api.job.steps = running(agents.length + 1)
  await p.getByText('校閲エージェント（2回目）を実行中').waitFor()
  assert.match(await p.locator('.stage.running').innerText(), /再校閲/)
  assert.equal(await p.locator('.stage time').first().innerText(), '1.2秒')
  await link(p, '記事作成に戻る').click()
  api.job = { status: 'done', steps, article }
  await p.getByText('下書きが完成しました').waitFor()
  await checkWidth(p)
  await link(p, 'AIエージェント').click()
  await p.locator('.agentGrid').waitFor()
  assert.equal(await p.locator('.stage.running,.isActive').count(), 0)
  await link(p, '下書きを開く').click()
  assert.equal(await p.locator('.editor input').inputValue(), article.title)
  assert.deepEqual(api.posts, [{ queryId: example.queryId }])
})

test('通信断は同じIDを再確認。全体エラーなら実行中表示を消して保存しない', async (t) => {
  const api = { posts: [], job: { status: 'running', steps: running(4) } }
  const p = await open(t, 390, api)
  await p.getByText('このテーマで記事を作成').click()
  await start(p).click()
  await p.getByText('執筆エージェントを実行中').waitFor()
  api.getStatus = 503
  await p.getByText(/実行状況は未確認/).waitFor()
  assert.ok(await start(p).isDisabled())
  assert.equal(await p.locator('.stage.running').count(), 0)
  await link(p, 'AIエージェント').click()
  await p.locator('.agentGrid').waitFor()
  api.getStatus = 200
  api.job.status = 'error'
  await button(p, '同じ記事の状況を確認').click()
  await p.getByText('執筆エージェントでエラーが発生しました').waitFor()
  assert.match(await p.locator('.stage.error').innerText(), /執筆/)
  assert.equal(await p.locator('.stage.running,.isActive').count(), 0)
  assert.equal(api.posts.length, 1)
  await link(p, '記事一覧').click()
  await p.getByText('下書きはまだありません').waitFor()
  await p.reload()
  assert.equal(await p.locator('.progressBox').count(), 0)
})

test('他の記事が処理中なら起動失敗を伝え、再試行できる', async (t) => {
  const api = { posts: [], postStatus: 409 }
  const p = await open(t, 390, api)
  await p.getByText('このテーマで記事を作成').click()
  await start(p).click()
  await p.getByText(/別の記事を作成中/).waitFor()
  assert.equal(await p.locator('.stage.running').count(), 0)
  assert.ok(await start(p).isEnabled())
  assert.equal(api.posts.length, 1)
  assert.equal(api.posts.length, 1)
})

test('再校閲の実行完了後も、記事全体がエラーなら下書きの完成と扱わない', async (t) => {
  const api = { posts: [], job: { status: 'error', steps } }
  const p = await open(t, 1180, api)
  await p.getByText('このテーマで記事を作成').click()
  await start(p).click()
  await p.getByText('再校閲後にエラーが発生しました').waitFor()
  assert.equal(await p.locator('.stage.running').count(), 0)
  assert.equal(await link(p, '下書きを開く').count(), 0)
  await link(p, '記事一覧').click()
  await p.getByText('下書きはまだありません').waitFor()
})

async function useExample(p, source) {
  await button(p, source + 'のデータを取り込む').click()
  const dialog = p.getByRole('dialog')
  await button(dialog, '記入例を入れる').click()
  await button(dialog, '取り込む').click()
  await dialog.waitFor({ state: 'hidden' })
}

test('単体HTMLの検索語ごとの取り込みと週次比較。前週のないデータで更新すると古い判定を消す', async (t) => {
  const p = await open(t, 320)
  await link(p, 'AIエージェント').click()
  const compare = button(p, '前週と比較する')
  assert.ok(await compare.isDisabled())
  const gsc = 'Google Search Console'
  await useExample(p, gsc)
  await compare.click()
  await p
    .locator('.feedback')
    .getByText(/8位から12位/)
    .waitFor()
  await checkWidth(p)
  const picker = p.locator('.topicPicker select')
  await picker.selectOption('tires')
  await p.waitForURL(/#agents\/tires/)
  assert.equal(await p.locator('.sourceState.ready').count(), 0)
  assert.ok(await compare.isDisabled())
  await picker.selectOption('puncture')
  await p.locator('.feedback').waitFor()
  await button(p, gsc + 'のデータを取り込む').click()
  const d = p.getByRole('dialog')
  await checkWidth(p)
  assert.ok(await d.evaluate((el) => el.scrollWidth === el.clientWidth))
  await d.locator('textarea').fill('期間,表示回数,クリック数,平均掲載順位\n今週,2,3,1')
  await button(d, 'データを更新').click()
  await d.getByRole('alert').waitFor()
  await d.locator('input[type=file]').setInputFiles({
    name: 'sample.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('期間,表示回数,クリック数,平均掲載順位\n今週,20,3,1'),
  })
  await button(d, 'データを更新').click()
  await d.waitFor({ state: 'hidden' })
  assert.equal(await p.locator('.feedback').count(), 0)
  assert.ok(await compare.isDisabled())
  await button(p, gsc + 'のデータを取り込む').click()
  await button(d, '取り込みを解除').click()
  assert.equal(await p.locator('.sourceState.ready').count(), 0)
})
test('API版の4つの入力と分析結果を統括に渡し、二重起動せず、SEO・GEO・校閲の進行を表示', async (t) => {
  const feedback = example.weekly.analyze
  const { promise, resolve: finish } = Promise.withResolvers()
  const analyses = []
  const api = {
    posts: [],
    job: { status: 'running', steps: running(0) },
    analyze: async (route, body) => {
      analyses.push(body)
      await promise
      await route.fulfill({ json: feedback })
    },
  }
  const p = await open(t, 1180, api)
  await link(p, 'AIエージェント').click()
  for (const channel of ['ラッコキーワード', 'Google Search Console', 'Meta広告', 'Google 広告'])
    await useExample(p, channel)
  assert.equal(await p.locator('.sourceState.ready').count(), 4)
  assert.equal(analyses.length, 0)
  assert.equal(api.posts.length, 0)
  await button(p, 'AIで効果を分析').click()
  await p.locator('.agentCard.analyze.isActive').waitFor()
  assert.ok(await start(p).isDisabled())
  finish()
  await p.locator('.feedback').waitFor()
  assert.deepEqual(Object.keys(analyses[0]).sort(), ['gsc', 'queryId'])
  await start(p).click()
  await p.locator('.agentCard.manager.isActive').waitFor()
  assert.equal(api.posts.length, 1)
  const { sources } = api.posts[0]
  assert.deepEqual(sources.feedback, feedback)
  assert.deepEqual(sources.gsc, analyses[0].gsc)
  assert.equal(sources.googleAds.leads, 6)
  assert.equal(sources.meta.length, 2)
  assert.equal(sources.rakko.length, 2)
  for (const name of ['seo', 'geo', 'review']) {
    api.job.steps = running(agents.findIndex((a) => a.name === name)).map((s) => ({
      ...s,
      name: { seo: 'SEO対策', geo: 'GEO対策', review: '校閲' }[s.name] ?? s.name,
    }))
    await p.locator('.agentCard.' + name + '.isActive').waitFor()
  }
  api.job = {
    status: 'error',
    steps: steps.map((s, i) =>
      s.name === 'review'
        ? { ...s, score: 90, verdict: i === agents.length - 1 ? 'rewrite' : 'hold' }
        : s,
    ),
    error: '95点に届きませんでした。',
  }
  await p.locator('.stage.hold').getByText('90点').waitFor()
  await p.locator('.agentCard.review').getByText('保存保留').waitFor()
  assert.equal(await link(p, '下書きを開く').count(), 0)
  assert.equal(await p.locator('.isActive').count(), 0)
})
