import type { Agent } from '../server/nebius.ts'

// Sample that only proves the flow works. Agents run from top to bottom, and the last one
// must return the article in this shape.
const article = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    sections: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          heading: { type: 'string' },
          text: { type: 'string' },
          sources: { type: 'array', items: { type: 'string' } },
        },
        required: ['heading', 'text', 'sources'],
        additionalProperties: false,
      },
    },
  },
  required: ['title', 'sections'],
  additionalProperties: false,
}

export const agents: Agent[] = [
  {
    name: 'write',
    model: 'openai/gpt-oss-120b',
    system:
      '自転車店のブログ記事を日本語で書く。evidence にある事実だけを使い、sources にその段落で使った facts と voice の id を入れる。',
    schema: article,
  },
]
