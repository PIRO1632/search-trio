import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { cypher } from '../server/neo4j.ts'
import { readInputs } from './inputs.mjs'

const read = (file) => readFileSync(file, 'utf8')

// load.cypher only adds or updates, so a topic removed from pages.json would stay linked.
await cypher('MATCH (:Campaign|Query|Page)-[r:TRIGGERED|LANDS_ON|COVERS|NEEDS]->() DELETE r')
await cypher(read('graph/load.cypher'), { inputs: readInputs() })

const rows = await cypher(read('graph/recommend.cypher'))
assert.deepEqual(
  rows,
  JSON.parse(read('graph/results.json')),
  'Neo4j の結果が graph/results.json と違います',
)
const [{ nodes, links }] = await cypher(
  `MATCH (n:Campaign|Query|Page|Topic)
   OPTIONAL MATCH (n)-[r:TRIGGERED|LANDS_ON|COVERS|NEEDS]->()
   RETURN count(DISTINCT n) AS nodes, count(r) AS links`,
)
console.log(`${rows.length}件の検索語が graph/results.json と一致（ノード ${nodes}、関係 ${links}）`)
