import { readFileSync } from 'node:fs'

const read = (file) => readFileSync(file, 'utf8')

export function readInputs() {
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
  return inputs
}
