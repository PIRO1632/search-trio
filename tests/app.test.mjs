import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import * as data from '../ads/metrics.ts'
import { visitChanges } from '../ads/sample.ts'
const url = new URL('../dist/index.html', import.meta.url).href
const rows = JSON.parse(await readFile(new URL('../graph/results.json', import.meta.url)))
let browser
before(async () => {
  browser = await chromium.launch(process.env.TRIO_BROWSER ? { channel: process.env.TRIO_BROWSER } : {})
})
after(async () => {
  await browser?.close()
})
async function open(t, width = 1366) {
  const errors = []
  const page = await browser.newPage({ viewport: { width, height: 880 } })
  page.setDefaultTimeout(4500)
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('request', (r) => {
    if (!/^(file|blob|data):/.test(r.url())) errors.push(r.url())
  })
  t.after(async () => {
    await page.close()
    assert.deepEqual(errors, [])
  })
  await page.goto(url)
  await page.locator('.metric').first().waitFor()
  return page
}
// 画面を http で開き、サーバーの応答だけを差し替える
async function serve(page, api) {
  const html = await readFile(new URL(url), 'utf8')
  await page.route('http://localhost/**', (route) =>
    route.request().url().endsWith('/api/agents')
      ? route.fulfill({ json: [] })
      : new URL(route.request().url()).pathname.startsWith('/api/')
        ? route.fulfill(api(route.request()))
        : route.fulfill({ contentType: 'text/html', body: html }),
  )
}
const written = {
  status: 'done',
  steps: [],
  article: {
    title: 'AIの題名',
    body: '## 料金\n\n本文',
    sections: [{ heading: '料金', text: '本文', sources: ['F3'] }],
  },
  evidence: [{ facts: [{ id: 'F3', text: '出張料' }], voice: { id: 'V1', text: '声' } }],
}
const writesArticle = (request) =>
  request.method() === 'POST' ? { status: 202, json: { id: 'a1' } } : { json: written }
test('all CSV rows and graph output agree', async () => {
  const csv = await readFile(new URL('../examples/search.csv', import.meta.url), 'utf8')
  const [, ...lines] = csv.trim().split(/\r?\n/)
  assert.equal(lines.length, rows.length)
  for (const line of lines) {
    const [term, ...values] = line.split(',')
    const r = rows.find((a) => a.query === term)
    assert.deepEqual([r.paid, r.cost, r.leads, r.impressions, r.organic], values.map(Number))
    assert.equal(r.ctr, (100 * r.organic) / r.impressions)
    assert.ok(r.missing.length)
  }
  assert.deepEqual(
    rows.filter((r) => r.action === 'article').map((r) => r.id),
    ['puncture', 'tires'],
  )
})
const sum = (list, key) => list.reduce((total, row) => total + row[key], 0)
test('sample totals agree across keywords, campaigns, articles and months', () => {
  const { store, campaigns, keywords, restQueries } = data
  assert.equal(keywords.length, 20)
  assert.equal(new Set(keywords.map((r) => r.query)).size, keywords.length)
  for (const key of ['paid', 'cost', 'leads', 'impressions', 'organic']) {
    assert.equal(sum(keywords, key) + restQueries[key], store[key], key)
    assert.ok(restQueries[key] > 0, key)
  }
  for (const key of ['paid', 'cost', 'leads']) {
    assert.equal(sum(campaigns, key), store[key], key)
    for (const c of campaigns) {
      const own = keywords.filter((r) => r.campaign === c.name)
      assert.ok(sum(own, key) <= c[key], c.name + ' ' + key)
    }
  }
  for (const r of keywords) {
    assert.ok(
      campaigns.some((c) => c.name === r.campaign),
      r.campaign,
    )
    assert.ok(r.leads <= r.paid && r.organic <= r.impressions, r.query)
  }
  assert.ok(data.otherArticleLeads > 0)
  assert.equal(
    data.topPages.reduce((n, [, v]) => n + v, data.otherArticleLeads),
    data.articleLeads,
  )
  assert.equal(data.visits.at(-1), store.organic)
  assert.equal(data.leads.at(-1), store.leads)
  const visits = (from, to) => data.visits.slice(from, to).reduce((a, b) => a + b, 0)
  const { broken, topTwo, others, added } = visitChanges
  assert.equal(visits(12, 15) - visits(6, 9), broken + topTwo + others + added)
})
test('keyword table shows totals and links only the writable queries', async (t) => {
  const p = await open(t)
  assert.equal(await p.locator('tbody tr').count(), data.keywords.length)
  assert.equal(await p.locator('tbody a').count(), 0)
  assert.match(await p.locator('tfoot').innerText(), /その他の検索語[\s\S]*店舗全体\s+68件\s+¥285,000/)
  await p.getByLabel('キーワードを検索').fill('電動')
  assert.equal(await p.locator('tfoot').count(), 0)
})
test('compare, trend, recommendations, filter and reports', async (t) => {
  const p = await open(t)
  await p.getByLabel('比較期間').selectOption('1')
  assert.match(await p.locator('.delta').first().innerText(), /前月比/)
  await p.getByLabel('推移の表示期間').selectOption('3')
  assert.equal(await p.locator('.tick').count(), 3)
  await p.locator('.tick button').last().hover()
  assert.match(await p.locator('.tip').innerText(), /1,150/)
  await p.getByRole('button', { name: '広告クリック数', exact: true }).click()
  assert.equal(await p.locator('.plot svg').count(), 1)
  await p.getByLabel('次の提案').click()
  assert.match(await p.locator('.suggestion').innerText(), /タイヤ/)
  await p.getByLabel('キーワードを検索').fill('該当なし')
  await p.getByText('検索をクリア').click()
  await p.getByLabel('キーワードを検索').fill('ブレーキ　調整')
  assert.equal(await p.locator('tbody tr').count(), 1)
  await p.getByLabel('キーワードを検索').fill('')
  await p.locator('th button').first().click()
  assert.match(await p.locator('tbody tr').first().innerText(), /チェーン/)
  await p.getByText('分析レポート', { exact: true }).first().click()
  await p.locator('.report').waitFor()
  await p.getByText('広告', { exact: true }).click()
  await p.getByText(/算出不可/).waitFor()
  await p.getByText('すべて表示').click()
  await p.locator('.report').nth(1).waitFor()
  assert.equal(await p.locator('.monthBars').count(), 3)
  assert.equal(await p.locator('main a[href^="#agents"]').count(), 0)
})
for (const [i, r] of rows.entries())
  test('edit, persist, preview and export ' + r.id, async (t) => {
    const p = await browser.newPage({ viewport: { width: i % 2 === 0 ? 1280 : 390, height: 880 } })
    t.after(() => p.close())
    p.setDefaultTimeout(4500)
    await serve(p, writesArticle)
    await p.goto('http://localhost/#agents')
    await p.getByLabel('対象の検索語').selectOption(r.id)
    await p.waitForURL('**/#agents/' + r.id)
    const create = p.getByRole('button', { name: '実行', exact: true })
    await create.waitFor()
    await create.click()
    await p.getByRole('link', { name: 'できた記事を開く' }).click()
    const evidence = await p.locator('.evidence').last().innerText()
    for (const text of [r.query, ...r.missing]) assert.ok(evidence.includes(text), text)
    const area = p.locator('.editor textarea')
    const body = await area.inputValue()
    assert.equal(body, written.article.body)
    await area.fill(body + '\n\n追記 <script>test</script>')
    await p.getByText('プレビュー', { exact: true }).click()
    assert.match(await p.locator('article').innerText(), /<script>test/)
    await p.reload()
    assert.match(await area.inputValue(), /追記/)
    const pending = p.waitForEvent('download')
    await p.getByRole('button', { name: 'Markdownを保存' }).click()
    const download = await pending
    assert.match(download.suggestedFilename(), /\.md$/)
    assert.equal(
      await readFile(await download.path(), 'utf8'),
      '# ' + (await p.locator('.editor input').inputValue()) + '\n\n' + (await area.inputValue()) + '\n',
    )
    await p.getByText('記事一覧へ').click()
    await p.locator('.draft a').first().click()
    assert.match(await area.inputValue(), /追記/)
    await p.getByText('記事一覧へ').click()
    await p.getByLabel('下書きを削除').click()
    await p.getByText('削除する').click()
    await p.getByText('下書きはまだありません').waitFor()
  })
test('responsive pages', async (t) => {
  const p = await open(t)
  for (const width of [320, 376, 390, 440, 728, 781, 800, 945, 1001, 1101, 1280]) {
    await p.setViewportSize({ width, height: 850 })
    for (const route of ['home', 'report/all', 'agents/puncture', 'drafts']) {
      await p.goto(url + '#' + route)
      await p.waitForFunction(
        (route) =>
          document.querySelector(
            {
              home: '.trend',
              'report/all': '.ads',
              'agents/puncture': '.runControls',
              drafts: '.empty',
            }[route],
          ),
        route,
      )
      const overflow = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)
      assert.equal(overflow, 0, width + ' ' + route)
    }
  }
})
test('private mode without storage still allows writing and local download', async (t) => {
  const p = await browser.newPage()
  t.after(() => p.close())
  p.setDefaultTimeout(4500)
  await serve(p, writesArticle)
  await p.addInitScript(() =>
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw Error('Blocked')
      },
    }),
  )
  await p.goto('http://localhost/#agents/puncture')
  await p.getByRole('button', { name: '実行', exact: true }).click()
  await p.getByRole('link', { name: 'できた記事を開く' }).click()
  await p.locator('.posting').getByText('まだ投稿していません').waitFor()
  assert.match(await p.getByRole('alert').innerText(), /保存できません/)
  const download = p.waitForEvent('download')
  await p.getByRole('button', { name: 'Markdownを保存' }).click()
  assert.match((await download).suggestedFilename(), /\.md$/)
})
test('AI article links to the editor, stays put after leaving, and explains failures', async (t) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 880 } })
  t.after(() => page.close())
  page.setDefaultTimeout(4500)
  const html = await readFile(new URL(url), 'utf8')
  const article = {
    title: 'AIの題名',
    body: '## AIの見出し\n\nAIの本文',
    sections: [
      { heading: 'AIの見出し', text: 'AIの本文', sources: ['F3', 'V1'] },
      { heading: '根拠のない見出し', text: '本文', sources: [] },
    ],
  }
  const evidence = [
    { facts: [{ id: 'F3', text: '出張料の店舗情報' }], voice: { id: 'V1', text: '出張料を聞く声' } },
    { facts: [{ id: 'F9', text: '使われなかった情報' }], voice: { id: 'V1', text: '出張料を聞く声' } },
  ]
  const running = { status: 'running', steps: [{ name: 'write', status: 'running' }] }
  const done = { status: 'done', steps: [], article, evidence }
  let posted = { status: 202, json: { id: 'a1' } }
  let job = running
  const calls = []
  await page.route('http://localhost/**', (route) => {
    const request = route.request()
    const { pathname } = new URL(request.url())
    if (!pathname.startsWith('/api/')) return route.fulfill({ contentType: 'text/html', body: html })
    if (pathname === '/api/agents') return route.fulfill({ json: [] })
    calls.push([request.method(), pathname, request.postDataJSON()])
    return route.fulfill(request.method() === 'POST' ? posted : { json: job })
  })
  const button = page.getByRole('button', { name: '実行', exact: true })
  const working = page.getByText('執筆エージェントを実行中')
  const result = page.getByRole('link', { name: 'できた記事を開く' })

  await page.goto('http://localhost/#agents/puncture')
  await button.waitFor()
  assert.deepEqual(calls, [])
  job = { status: 'queued', steps: [] }
  await button.click()
  await page.getByText('順番待ちです').waitFor()
  job = running
  await working.waitFor()
  assert.ok(await button.isDisabled())
  await page.getByText(/経過 [1-9]/).waitFor()
  job = done
  await result.click()
  assert.equal(await page.locator('.editor input').inputValue(), article.title)
  assert.equal(await page.locator('.editor textarea').inputValue(), article.body)
  const grounds = page.locator('.grounds > div')
  const checkGrounds = async () => {
    assert.match(
      await grounds.nth(0).innerText(),
      /AIの見出し[^]*店舗情報[^]*出張料の店舗情報[^]*お客様の声/,
    )
    assert.match(await grounds.nth(1).innerText(), /根拠のない見出し[^]*根拠の記録がない段落/)
    assert.doesNotMatch(await page.locator('.grounds').innerText(), /使われなかった情報/)
  }
  await checkGrounds()
  await page.locator('.editor textarea').fill('直した本文')
  await page.reload()
  assert.equal(await page.locator('.editor textarea').inputValue(), '直した本文')
  await checkGrounds()
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0)
  assert.deepEqual(calls[0], ['POST', '/api/articles', { queryId: 'puncture' }])
  assert.deepEqual(calls[1], ['GET', '/api/articles/a1', null])

  job = running
  await page.goto('http://localhost/#agents/tires')
  await button.click()
  await working.waitFor()
  await page.goto('http://localhost/#drafts')
  assert.equal(await page.locator('.draft').count(), 1)
  job = done
  await page.locator('.draft').nth(1).waitFor()
  assert.equal(new URL(page.url()).hash, '#drafts')

  const fails = async (message) => {
    await button.click()
    await page.getByText(message).waitFor()
    await page.getByText('もう一度押すと、やり直せます').waitFor()
    assert.ok(await button.isEnabled())
  }
  await page.goto('http://localhost/#agents/brakes')
  job = { status: 'error', steps: [], error: '記事を作れませんでした。' }
  await fails('記事を作れませんでした。')
  posted = { status: 429, json: { error: '順番待ちがいっぱいです。' } }
  await fails('順番待ちがいっぱいです。')
  posted = { status: 502, contentType: 'text/html', body: 'Bad gateway' }
  await fails('AIのサーバーにつながりませんでした。')
  await page.goto(url + '#agents/brakes')
  await page.getByRole('button', { name: '進行例を再生' }).waitFor()
  assert.equal(await button.count(), 0)
  await page.getByText(/記事の生成にはサーバー版/).waitFor()
  assert.equal(await page.locator('.grounds').count(), 0)
})

test('手動実行でできた記事を、根拠を確かめてから投稿する', async (t) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 880 } })
  t.after(() => page.close())
  page.setDefaultTimeout(4500)
  const [section] = written.article.sections
  const doneWith = (...sections) => ({ ...written, article: { ...written.article, sections } })
  let job
  let posts = 0
  await serve(page, (request) => {
    if (request.method() !== 'POST') return { json: job }
    posts++
    return { status: 202, json: { id: 'a1' } }
  })
  const button = page.getByRole('button', { name: '実行', exact: true })
  const result = page.getByRole('link', { name: 'できた記事を開く' })
  const posting = page.locator('.posting')
  const post = posting.getByRole('button', { name: '投稿する', exact: true })
  const body = page.locator('.editor textarea')
  const stages = page.locator('.progress li')
  const seesPosted = async () => {
    await posting.getByText('投稿済み（デモ）', { exact: true }).waitFor()
    assert.match(await posting.innerText(), /本番ではここでブログに公開します/)
    assert.equal(await posting.getByRole('button').count(), 0)
  }

  await page.goto('http://localhost/#agents/puncture')
  await button.waitFor()
  job = {
    status: 'running',
    steps: [
      { name: 'outline', status: 'done' },
      { name: 'write', status: 'running' },
    ],
  }
  await button.click()
  await page.locator('.progress .running').waitFor()
  assert.deepEqual(await stages.allInnerTexts(), [
    '根拠を集める',
    '記事の制作と校閲',
    '人の確認',
    '投稿（デモ）',
  ])
  assert.match(await page.locator('.stage.done').innerText(), /構成/)
  assert.match(await page.locator('.stage.running').innerText(), /執筆/)
  job = doneWith(section)
  await result.click()
  await posting.getByText('まだ投稿していません').waitFor()
  await post.click()
  await seesPosted()

  await body.fill('投稿後に直した本文')
  await posting.getByText('投稿済み（デモ）・投稿後に変更あり').waitFor()
  await page.reload()
  assert.equal(await body.inputValue(), '投稿後に直した本文')
  await page.goto('http://localhost/#drafts')
  await page.locator('.draft').getByText('投稿後に変更あり').waitFor()
  await page.locator('.draft a').first().click()
  await posting.getByRole('button', { name: 'もう一度投稿する' }).click()
  await seesPosted()

  for (const sections of [[section, { ...section, sources: [] }], [{ ...section, sources: ['F99'] }]]) {
    job = doneWith(...sections)
    await page.goto('http://localhost/#agents/brakes')
    await button.click()
    await result.click()
    await page.getByText('根拠の記録がない段落です').waitFor()
    await posting.getByText('まだ投稿していません').waitFor()
  }
  assert.equal(posts, 3)
  await page.goto('http://localhost/#drafts')
  assert.equal(await page.locator('.draft').count(), 3)
  assert.equal(await page.getByText('投稿済み（デモ）').count(), 1)
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0)
})
test('記事づくりの入口は AIエージェントだけ。古い URL もそこを開き、自動実行は動かない', async (t) => {
  const p = await browser.newPage({ viewport: { width: 390, height: 844 } })
  t.after(() => p.close())
  p.setDefaultTimeout(4500)
  const posts = []
  await serve(p, (request) => {
    if (request.method() === 'POST') posts.push(request.url())
    return { json: [] }
  })
  for (const route of ['home', 'report/all', 'drafts', 'facts']) {
    await p.goto('http://localhost/#' + route)
    await p.locator('h1').waitFor()
    assert.equal(await p.locator('main').getByText('記事を作成').count(), 0, route)
    assert.equal(await p.locator('a[href^="#new"], a[href^="#plan"], a[href^="#workflow"]').count(), 0)
  }
  for (const route of ['new', 'plan/tires']) {
    await p.goto('http://localhost/#' + route)
    await p.getByRole('heading', { name: 'AIエージェント', exact: true }).waitFor()
  }
  assert.equal(await p.getByLabel('対象の検索語').inputValue(), 'tires')
  const run = p.getByRole('button', { name: '実行', exact: true })
  const box = await run.boundingBox()
  assert.ok(box.height >= 44 && box.y + box.height < 844, JSON.stringify(box))
  await p.getByRole('button', { name: '自動実行' }).click()
  await p.getByText('デモでは動きません').waitFor()
  assert.equal(await run.count(), 0)
  await p.getByRole('button', { name: '手動実行' }).click()
  await run.waitFor()
  assert.deepEqual(posts, [])
})
test('drafts saved before posting existed still open, edit and post', async (t) => {
  const p = await open(t)
  await p.evaluate(() =>
    localStorage.setItem(
      'search-trio:v1:old',
      JSON.stringify({
        id: 'old',
        queryId: 'puncture',
        updated: 1,
        title: '前の記事',
        body: '前の本文',
      }),
    ),
  )
  await p.goto(url + '#drafts')
  await p.reload()
  assert.match(await p.locator('.draft').innerText(), /前の記事\s+下書き/)
  await p.locator('.draft a').first().click()
  await p.locator('.editor textarea').fill('直した本文')
  assert.equal(await p.locator('.grounds').count(), 0)
  await p.getByText('まだ投稿していません').waitFor()
  await p.getByRole('button', { name: '投稿する', exact: true }).click()
  await p.locator('.posting').getByText('投稿済み（デモ）', { exact: true }).waitFor()
})

test('facts lead to the sections written from them', async (t) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 880 } })
  t.after(() => page.close())
  page.setDefaultTimeout(4500)
  const html = await readFile(new URL(url), 'utf8')
  const facts = [
    { id: 'F3', text: '出張料は1,100円。', topics: ['出張料金'], articles: 1, sections: 2 },
    { id: 'F4', text: '使われていない情報。', topics: [], articles: 0, sections: 0 },
  ]
  const article = {
    id: 'a1',
    title: '出張修理の記事',
    query: '自転車 パンク 出張修理',
    sections: [
      { heading: '出張料', text: '出張料の本文' },
      { heading: 'まとめ', text: 'まとめの本文' },
    ],
  }
  const replies = {
    '/api/facts': { json: facts },
    '/api/facts/F3/sections': { json: { ...facts[0], articles: [article] } },
    '/api/facts/F4/sections': { json: { ...facts[1], articles: [] } },
    '/api/facts/F99/sections': { status: 404, json: { error: '見つかりません。' } },
  }
  const calls = []
  await page.route('http://localhost/**', (route) => {
    const { pathname } = new URL(route.request().url())
    if (!pathname.startsWith('/api/')) return route.fulfill({ contentType: 'text/html', body: html })
    calls.push(pathname)
    return route.fulfill(replies[pathname])
  })
  await page.goto('http://localhost/')
  await page.locator('.metric').first().waitFor()
  assert.deepEqual(calls, [])

  const main = page.locator('main')
  await page.getByRole('link', { name: '店舗情報', exact: true }).click()
  await page.getByText('1本の記事で使用').waitFor()
  assert.match(await main.innerText(), /出張料金[^]*出張料は1,100円。[^]*2段落/)
  assert.match(await main.innerText(), /使われていない情報。[^]*記録なし/)
  await page.getByText(facts[0].text).click()
  await page.getByText('1本の記事の2段落に、この情報を使った記録があります。').waitFor()
  const shown = await main.innerText()
  for (const text of [facts[0].text, article.title, article.query, '出張料の本文', 'まとめの本文'])
    assert.ok(shown.includes(text), text)
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0)

  await page.goto('http://localhost/#facts/F4')
  await page.getByText('この情報を使った記録のある段落はありません。').waitFor()
  await page.goto('http://localhost/#facts/F99')
  await page.getByText('見つかりません。').waitFor()
  replies['/api/facts'] = { status: 502, contentType: 'text/html', body: 'Bad gateway' }
  await page.goto('http://localhost/#facts')
  await page.getByText('サーバーにつながりませんでした。').waitFor()
  await page.goto(url + '#facts')
  await page.getByText('サーバーにつながりませんでした。').waitFor()
})
