function settings(database?: string) {
  const { NEO4J_URI, NEO4J_USERNAME, NEO4J_PASSWORD, NEO4J_DATABASE } = process.env
  if (!NEO4J_URI || !NEO4J_USERNAME || !NEO4J_PASSWORD)
    throw new Error('.env に NEO4J_URI、NEO4J_USERNAME、NEO4J_PASSWORD を設定してください')
  const { host } = new URL(NEO4J_URI.replace(/^neo4j(\+s)?:/, 'https:'))
  return {
    url: `https://${host}/db/${encodeURIComponent(database ?? (NEO4J_DATABASE || 'neo4j'))}/query/v2`,
    authorization: 'Basic ' + Buffer.from(NEO4J_USERNAME + ':' + NEO4J_PASSWORD).toString('base64'),
  }
}

export async function cypher<Row>(
  statement: string,
  parameters: Record<string, unknown> = {},
  database?: string,
) {
  const { url, authorization } = settings(database)
  const response = await fetch(url, {
    method: 'POST',
    headers: { authorization, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ statement, parameters }),
    signal: AbortSignal.timeout(20_000),
  })
  const result = await response.json()
  // The Query API can answer 2xx and still report a failed statement in `errors`.
  if (!response.ok || result.errors?.length)
    throw new Error('Neo4j: ' + (result.errors?.[0]?.message ?? 'HTTP ' + response.status))
  const { fields, values } = result.data as { fields: string[]; values: unknown[][] }
  return values.map((row) => Object.fromEntries(row.map((value, i) => [fields[i], value])) as Row)
}
