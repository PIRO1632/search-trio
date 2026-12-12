import { readFileSync } from 'node:fs'
import { cypher } from './neo4j.ts'

const read = (file: string) => readFileSync(new URL('../graph/' + file, import.meta.url), 'utf8')
const listQuery = read('facts.cypher')
const sectionsQuery = read('fact-sections.cypher')

type Fact = { id: string; text: string; topics: string[] }
export type FactUsage = Fact & { articles: number; sections: number }
export type FactSections = Fact & {
  articles: {
    id: string
    title: string
    query: string
    sections: { heading: string; text: string }[]
  }[]
}
export type FactStore = {
  list(): Promise<FactUsage[]>
  sections(id: string): Promise<FactSections | undefined>
}

export const neo4jFacts: FactStore = {
  list: () => cypher<FactUsage>(listQuery),
  sections: async (id) => (await cypher<FactSections>(sectionsQuery, { id }))[0],
}
