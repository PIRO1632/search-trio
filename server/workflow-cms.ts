import type { Site } from './workflow-input.ts'

export type Edition = { title: string; body: string; revision: string }
export type Publication = { url: string; revision: string; publishedAt: string }

export async function publishToCms(
  cms: NonNullable<Site['cms']>,
  key: string,
  edition: Edition,
  before: string | undefined,
  authorizeWrite = () => true,
): Promise<Publication | undefined> {
  const token = process.env[cms.tokenEnv]
  if (!token) throw new Error('CMSの接続トークンを設定してください。')
  const target = cms.endpoint + '/' + key
  const headers = { authorization: 'Bearer ' + token, accept: 'application/json' }
  const signal = () => AbortSignal.timeout(15_000)
  async function read() {
    const response = await fetch(target, { headers, redirect: 'error', signal: signal() })
    if (response.status === 404) return
    if (!response.ok) throw new Error('CMSの保存内容を確認できません。')
    const saved: { revision?: unknown; url?: unknown } = await response.json()
    if (typeof saved.revision !== 'string' || typeof saved.url !== 'string')
      throw new Error('CMSの応答に原稿の版と公開URLが必要です。')
    return { revision: saved.revision, url: saved.url }
  }

  let saved = await read()
  if (saved?.revision !== edition.revision) {
    if (saved?.revision !== before)
      throw new Error('CMSの公開済み原稿が変わりました。担当者の確認が必要です。')
    if (!authorizeWrite()) return
    try {
      const response = await fetch(target, {
        method: 'PUT',
        headers: {
          ...headers,
          'content-type': 'application/json',
          'idempotency-key': edition.revision,
          ...(before ? { 'if-match': '"' + before + '"' } : { 'if-none-match': '*' }),
        },
        body: JSON.stringify(edition),
        redirect: 'error',
        signal: signal(),
      })
      if (!response.ok) throw new Error('CMSが公開を受け付けませんでした。')
    } catch (error) {
      saved = await read()
      if (saved?.revision !== edition.revision) throw error
    }
    if (saved?.revision !== edition.revision) saved = await read()
  }
  if (saved?.revision !== edition.revision) throw new Error('CMSで公開結果を確認できません。')
  if (!URL.canParse(saved.url) || new URL(saved.url).origin !== cms.publicOrigin)
    throw new Error('CMSの応答が設定済みの公開先と一致しません。')
  const page = await fetch(saved.url, { redirect: 'error', signal: signal() })
  await page.body?.cancel()
  if (!page.ok) throw new Error('公開URLにアクセスできません。')
  return { url: saved.url, revision: edition.revision, publishedAt: new Date().toISOString() }
}
