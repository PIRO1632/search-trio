import { test } from 'node:test'
import assert from 'node:assert/strict'
import example from '../seo/agents/example.json' with { type: 'json' }
import { articleContext, channels, readSignals, weeklyInput } from '../ads/signals.ts'
import { importTable, template } from '../app/sourceImport.ts'
import { createArticle } from '../server/article.ts'
import { agents, assemble } from '../agents/index.ts'

const { query, page } = example.input
const sources = Object.assign(
  {},
  ...Object.keys(channels).map((k) => importTable(k, query, template(k, query))),
)
test('4種類の記入例と表の貼り付け、選択した検索語の抽出、引用符付きの金額', () => {
  assert.equal(sources.rakko[0].volume, 320)
  assert.equal(sources.meta[1].leads, 3)
  assert.deepEqual(sources.googleAds, { clicks: 60, leads: 6, cost: 12000 })
  const csv =
    '\uFEFF検索語句,クリック数,コンバージョン,費用\r\n別の検索語,4,2,3000\r\n' +
    query +
    ',60,6,"￥12,000"'
  assert.deepEqual(importTable('googleAds', query, csv).googleAds, sources.googleAds)
  assert.deepEqual(
    importTable('gsc', query, template('gsc', query).replaceAll(',', '\t')).gsc,
    sources.gsc,
  )
  const w = weeklyInput(example.queryId, page, sources)
  assert.equal(w.previous.ctr, 2)
  assert.equal(w.current.ctr, 1)
  assert.equal(w.current.organic, 8)
})
test('未入力、重複、別の検索語、不正な値があれば取り込まない', () => {
  for (const [key, text] of [
    ['googleAds', template('googleAds', '別の語')],
    ['meta', '広告名,クリック数,問い合わせ数\nA,0,'],
    ['gsc', template('gsc', query) + '\n前週,800,14,9'],
    ['gsc', '期間,表示回数,クリック数,平均掲載順位\n前週,3,2,1'],
    ['rakko', 'キーワード,月間検索数\n出張,-10'],
    ['gsc', '表示回数,クリック数,平均掲載順位\n100,101,2'],
  ])
    assert.throws(() => importTable(key, query, text))
  for (const value of [
    null,
    {},
    { rakko: [] },
    { meta: Array(11).fill(sources.meta[0]) },
    { googleAds: { ...sources.googleAds, cost: -1 } },
    { gsc: { current: sources.gsc.current }, feedback: example.weekly.analyze },
  ])
    assert.throws(() => readSignals(value))
  assert.throws(() => weeklyInput(example.queryId, page, { gsc: { current: sources.gsc.current } }))
})
test('一部だけ取り込んだ場合にサンプルの広告や自然検索の数字が混ざらない', () => {
  const raw = { query, organic: { clicks: 8 }, ad: { leads: 6 }, campaign: 'sample' }
  assert.equal(articleContext(raw).ad.leads, 6)
  const imported = JSON.parse(JSON.stringify(articleContext(raw, { meta: sources.meta })))
  assert.deepEqual(imported, { query, dataOrigin: 'import', meta: sources.meta })
})
test('統括が受け取る数値から、SEOとGEOを反映した校閲対象、Neo4jに保存する本文と根拠まで一致する', async (t) => {
  for (const name of ['NEO4J_URI', 'NEO4J_PASSWORD', 'NEO4J_USERNAME', 'NEBIUS_API_KEY']) {
    const before = process.env[name]
    t.after(() => (before === undefined ? delete process.env[name] : (process.env[name] = before)))
    process.env[name] = name === 'NEO4J_URI' ? 'neo4j+s://example.invalid' : 'test'
  }
  let saved
  const calls = []
  const candidate = assemble(example.outputs)
  const { evidence, outputs, ...topic } = example.input
  const feedback = example.weekly.analyze
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const data = JSON.parse(options.body)
    if (new URL(url).hostname === 'example.invalid') {
      if (data.parameters.article) saved = data.parameters
      const rows = saved ? [] : calls.length ? [...evidence] : [topic]
      calls.push('graph')
      return Response.json({
        data: { fields: Object.keys(rows[0] ?? {}), values: rows.map((row) => Object.values(row)) },
      })
    }
    const name = data.response_format.json_schema.name
    calls.push(name)
    const input = JSON.parse(data.messages[1].content)
    assert.equal(input.dataOrigin, 'import')
    assert.deepEqual(input.ad, sources.googleAds)
    assert.deepEqual(input.meta, sources.meta)
    assert.deepEqual(input.keywords, sources.rakko)
    assert.deepEqual(input.organic, sources.gsc.current)
    assert.deepEqual(input.feedback, feedback)
    if (name !== 'manager') assert.deepEqual(input.outputs.manager, example.outputs.manager)
    if (name === 'review') {
      assert.deepEqual(input.outputs.write, {
        title: candidate.title,
        sections: candidate.sections.map((s) => ({
          ...s,
          sources: s.sources.filter((id) => id.startsWith('F')),
        })),
      })
    }
    return Response.json({
      choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(example.outputs[name]) } }],
    })
  })
  const progress = []
  const output = await createArticle(
    example.queryId,
    (steps) => progress.push(steps.at(-1).status),
    undefined,
    undefined,
    {
      ...sources,
      feedback,
    },
  )
  assert.deepEqual(calls, ['graph', 'graph', ...agents.map((a) => a.name), 'graph'])
  assert.deepEqual(
    progress,
    agents.flatMap(() => ['running', 'done']),
  )
  assert.equal(saved.article.title, candidate.title)
  assert.deepEqual(saved.article.sections, candidate.sections)
  assert.deepEqual(output.article, saved.article)
  assert.match(saved.article.body, /3,520円/)
})
