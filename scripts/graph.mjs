import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'

if (!process.env.NEO4J_HOME)
  throw new Error('Set NEO4J_HOME to the extracted Neo4j Community 5.26 directory.')
const read = (file) => readFileSync(file, 'utf8')
const catalog = JSON.parse(read('graph/pages.json'))
const [header, ...lines] = read('examples/search.csv').trim().split(/\r?\n/)
const keys = header.split(',')
const inputs = lines.map((line) => {
  const [query, ...nums] = line.split(',')
  const item = catalog.find((p) => p.query === query)
  if (!item || nums.length !== keys.length - 1 || nums.some((n) => !/^\d+$/.test(n))) {
    throw new Error('Check sample CSV columns and graph/pages.json key: ' + query)
  }
  return { ...item, ...Object.fromEntries(nums.map((n, i) => [keys[i + 1], Number(n)])) }
})
if (new Set(inputs.map((row) => row.id)).size !== inputs.length) throw new Error('Duplicate keyword')
const work = mkdtempSync(join(tmpdir(), 'trio-graph-'))
try {
  writeFileSync(join(work, 'inputs.json'), JSON.stringify(inputs))
  const java = process.env.JAVA_HOME ? join(process.env.JAVA_HOME, 'bin', 'java') : 'java'
  execFileSync(
    java,
    ['-Xmx512m', '-cp', join(process.env.NEO4J_HOME, 'lib', '*'), 'graph/Recommend.java', work],
    { stdio: 'inherit' },
  )
  const rows = JSON.parse(read(join(work, 'results.json')))
  if (!rows.length || rows.length !== inputs.length) throw new Error('Unexpected result count')
  const fields =
    'id query intent campaign leads paid cost page impressions organic ctr missing action'.split(' ')
  writeFileSync('graph/results.json', JSON.stringify(rows, fields, 2) + '\n')
  console.table(
    rows.map(({ query, leads, ctr, missing, action }) => ({
      query,
      leads,
      ctr,
      missing: missing.join('・'),
      action,
    })),
  )
} finally {
  rmSync(work, { recursive: true, force: true })
}
