import { useRef, useState } from 'react'
import { readAnalysis, type Analysis, type Channel, type Signals } from '../ads/signals'

function localComparison(gsc: NonNullable<Signals['gsc']>): Analysis {
  const { current: c, previous: p } = gsc
  if (!p) throw Error()
  const revise = c.position > p.position || c.clicks < p.clicks
  return {
    action: revise ? 'replan' : 'monitor',
    reason:
      '前週から今週にかけて、平均掲載順位は' +
      p.position +
      '位から' +
      c.position +
      '位、クリック数は' +
      p.clicks +
      '回から' +
      c.clicks +
      '回になりました。',
    nextStep: revise
      ? '読者の疑問にタイトルと冒頭で答えられているか、次の企画で見直します。'
      : '来週も同じページの掲載順位とクリック数を確認します。',
  }
}

export function useSources(offline: boolean) {
  const [byQuery, setByQuery] = useState<Record<string, Signals | undefined>>({})
  const [analyzing, setAnalyzing] = useState<string>()
  const [failure, setFailure] = useState<string>()
  const posting = useRef(false)
  function change(queryId: string, type: Channel, value?: Signals) {
    if (posting.current) return
    setFailure(undefined)
    setByQuery((all) => {
      const next = { ...all[queryId] }
      if (type === 'gsc') delete next.feedback
      delete next[type]
      Object.assign(next, value)
      return { ...all, [queryId]: Object.keys(next).length ? next : undefined }
    })
  }
  async function compare(queryId: string) {
    const gsc = byQuery[queryId]?.gsc
    if (!gsc?.previous || posting.current) return
    posting.current = true
    setAnalyzing(queryId)
    setFailure(undefined)
    setByQuery((all) => {
      const updated = { ...all[queryId] }
      delete updated.feedback
      return { ...all, [queryId]: updated }
    })
    try {
      let feedback: Analysis
      if (offline) feedback = localComparison(gsc)
      else {
        const res = await fetch('/api/analysis', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ queryId, gsc }),
          signal: AbortSignal.timeout(190000),
        })
        if (!res.ok) throw Error()
        feedback = readAnalysis(await res.json())
      }
      setByQuery((all) => ({ ...all, [queryId]: { ...all[queryId], feedback } }))
    } catch {
      setFailure(queryId)
    } finally {
      posting.current = false
      setAnalyzing(undefined)
    }
  }
  return { byQuery, change, compare, analyzing, failure }
}
