const base = 'https://api.tokenfactory.nebius.com/v1'

async function post(path: string, body: unknown) {
  const key = process.env.NEBIUS_API_KEY
  if (!key) throw new Error('.env に NEBIUS_API_KEY を設定してください')
  for (let attempt = 1; ; attempt++) {
    const response = await fetch(base + path, {
      method: 'POST',
      headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(60_000),
    })
    if (response.ok) return response.json()
    if (attempt < 3 && (response.status === 429 || response.status >= 500)) {
      await new Promise((resolve) => setTimeout(resolve, attempt * 1000))
      continue
    }
    throw new Error(`Nebius: HTTP ${response.status} ${(await response.text()).slice(0, 200)}`)
  }
}

export async function embed(texts: string[]): Promise<number[][]> {
  const { data } = await post('/embeddings', { model: 'Qwen/Qwen3-Embedding-8B', input: texts })
  return data.map((item: { embedding: number[] }) => item.embedding)
}

export type Agent = { name: string; label?: string; model: string; system: string; schema: object }

export async function runAgent<Output>(agent: Agent, input: unknown): Promise<Output> {
  const { choices } = await post('/chat/completions', {
    model: agent.model,
    max_tokens: 6000,
    temperature: 0.3,
    messages: [
      { role: 'system', content: agent.system },
      { role: 'user', content: JSON.stringify(input) },
    ],
    response_format: {
      type: 'json_schema',
      json_schema: { name: agent.name, strict: true, schema: agent.schema },
    },
  })
  if (choices[0].finish_reason !== 'stop')
    throw new Error(`Nebius: ${agent.name} の出力が途中で終わりました（${choices[0].finish_reason}）`)
  return JSON.parse(choices[0].message.content)
}
