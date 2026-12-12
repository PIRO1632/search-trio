import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { cypher } from '../server/neo4j.ts'
import { embed } from '../server/nebius.ts'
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
console.log(`${rows.length}件の検索語が graph/results.json と一致`)

const { facts, voices } = JSON.parse(read('graph/shop.json'))
const names = (await cypher('MATCH (t:Topic) RETURN t.name AS name')).map((topic) => topic.name)
const unknown = facts.flatMap((fact) => fact.topics).filter((name) => !names.includes(name))
assert.deepEqual(unknown, [], 'graph/shop.json の話題が graph/pages.json にありません')

const vectors = await embed([...voices.map((voice) => voice.text), ...names])
await cypher(
  `CREATE VECTOR INDEX voice_embedding IF NOT EXISTS FOR (v:Voice) ON (v.embedding)
   OPTIONS {indexConfig: {\`vector.dimensions\`: ${vectors[0].length}, \`vector.similarity_function\`: 'cosine'}}`,
)
await cypher('MATCH (:Fact)-[r:ABOUT]->() DELETE r')
await cypher(read('graph/shop.cypher'), {
  facts,
  voices: voices.map((voice, i) => ({ ...voice, embedding: vectors[i] })),
  topics: names.map((name, i) => ({ name, embedding: vectors[voices.length + i] })),
})
await cypher('CALL db.awaitIndexes(60)')
console.log(`店舗情報 ${facts.length}件とお客様の声 ${voices.length}件を登録`)
