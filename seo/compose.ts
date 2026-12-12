import articles from './articles.json'
export const articleFor = (key: string) => articles[key as keyof typeof articles]
export type Plan = {
  title: string
  headings: { label: string; include: boolean }[]
  note: string
  compact: boolean
}
export type Ground = { heading: string; sources: { id: string; kind: 'fact' | 'voice'; text: string }[] }
export type Post = { status: 'held' } | { status: 'posted'; at: number; title: string; body: string }
export type Draft = {
  id: string
  queryId: string
  updated: number
  title: string
  body: string
  grounds?: Ground[]
  post?: Post
}
export const postOf = ({ title, body }: Pick<Draft, 'title' | 'body'>): Post => ({
  status: 'posted',
  at: Date.now(),
  title,
  body,
})
export const changedSincePost = ({ title, body, post }: Draft) =>
  post?.status === 'posted' && (post.title !== title || post.body !== body)
export const fullyGrounded = (grounds: Ground[]) =>
  grounds.length > 0 && grounds.every((g) => g.sources.length > 0)
export function planFor(key: string): Plan {
  const article = articleFor(key)
  return {
    title: article.title,
    headings: article.sections.map((s) => ({ label: s.heading, include: true })),
    note: '',
    compact: false,
  }
}
export function compose(key: string, plan: Plan): Draft {
  const article = articleFor(key)
  const sections = plan.headings.flatMap((h, i) => {
    if (!h.include) return []
    const body = article.sections[i].text
    return ['## ' + h.label.trim(), plan.compact ? body.split('\n\n')[0] : body]
  })
  const note = plan.note.trim() ? ['## 店舗からのご案内', plan.note.trim()] : []
  return {
    id: crypto.randomUUID(),
    queryId: key,
    updated: Date.now(),
    title: plan.title.trim(),
    body: [article.intro, ...sections, ...note].join('\n\n'),
  }
}

const prefix = 'search-trio:v1:'
export function readDrafts() {
  const items: Draft[] = []
  try {
    for (const key of Object.keys(localStorage).filter((k) => k.startsWith(prefix))) {
      try {
        const d = JSON.parse(localStorage.getItem(key) ?? 'null')
        if (
          d &&
          key === prefix + d.id &&
          typeof d.title === 'string' &&
          typeof d.body === 'string' &&
          typeof d.updated === 'number' &&
          Object.hasOwn(articles, d.queryId)
        )
          items.push(d)
      } catch {
        /* One broken record should not hide the other drafts. */
      }
    }
    return { items, persisted: true }
  } catch {
    return { items, persisted: false }
  }
}
export function writeDraft(d: Draft, remove = false) {
  try {
    if (remove) localStorage.removeItem(prefix + d.id)
    else localStorage.setItem(prefix + d.id, JSON.stringify(d))
    return true
  } catch {
    return false
  }
}
export type Mode = 'confirm' | 'auto'
const modeKey = 'search-trio:mode'
export function readMode(): Mode {
  try {
    return localStorage.getItem(modeKey) === 'auto' ? 'auto' : 'confirm'
  } catch {
    return 'confirm'
  }
}
export function writeMode(mode: Mode) {
  try {
    localStorage.setItem(modeKey, mode)
  } catch {
    /* 覚えられなくても、選んだモードでの投稿は続けられる */
  }
}
export const markdown = (d: Draft) => '# ' + d.title + '\n\n' + d.body + '\n'
export function download(d: Draft) {
  const url = URL.createObjectURL(new Blob([markdown(d)], { type: 'text/markdown;charset=utf-8' }))
  const a = document.createElement('a')
  a.download = (d.title.trim() || '記事').slice(0, 64).replace(/[\\/:*?"<>|]/g, '-') + '.md'
  a.href = url
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
