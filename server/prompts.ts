import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { agents, analyze } from '../agents/index.ts'
import type { Agent } from './nebius.ts'

export const maxPromptLength = 8000
const originals = new Map([...agents, analyze].map((agent) => [agent.name, agent.system]))

// 担当者にそのまま見せてよい理由だけを入れる
export class PromptRejected extends Error {}

function readPrompt(value: unknown) {
  const system = typeof value === 'string' ? value.replace(/\r\n/g, '\n').trim() : ''
  if (!system) throw new PromptRejected('指示文を入力してください。')
  if (system.length > maxPromptLength)
    throw new PromptRejected(
      `指示文は${maxPromptLength.toLocaleString('ja-JP')}文字以内にしてください。`,
    )
  return system
}

function load(file: string) {
  const edits = new Map<string, string>()
  if (!existsSync(file)) return edits
  // 指示文を読めないだけで、記事づくりのサーバー全体を止めない
  try {
    for (const [name, system] of Object.entries(JSON.parse(readFileSync(file, 'utf8')))) {
      if (!originals.has(name)) continue
      try {
        edits.set(name, readPrompt(system))
      } catch (error) {
        console.error(`保存した ${name} の指示文が正しくないため、最初の指示文を使います:`, error)
      }
    }
  } catch (error) {
    console.error('保存した指示文を読み込めないため、最初の指示文を使います:', error)
  }
  return edits
}

export function promptStore(file?: string) {
  let edits = file ? load(file) : new Map<string, string>()

  function save(next: Map<string, string>) {
    if (file) {
      mkdirSync(dirname(file), { recursive: true })
      const temporary = file + '.' + randomUUID()
      // 直接書くと、途中で止まったときに前の内容まで失う
      writeFileSync(temporary, JSON.stringify(Object.fromEntries(next), null, 2), { mode: 0o600 })
      renameSync(temporary, file)
    }
    edits = next
  }
  const view = (name: string) => ({
    name,
    system: edits.get(name) ?? originals.get(name)!,
    edited: edits.has(name),
  })

  return {
    has: (name: string) => originals.has(name),
    list: () => [...originals.keys()].map(view),
    edit(name: string, value: unknown) {
      const system = readPrompt(value)
      const next = new Map(edits)
      if (system === originals.get(name)) next.delete(name)
      else next.set(name, system)
      save(next)
      return view(name)
    },
    reset(name: string) {
      const next = new Map(edits)
      next.delete(name)
      save(next)
      return view(name)
    },
    apply: (agent: Agent): Agent => ({ ...agent, system: edits.get(agent.name) ?? agent.system }),
  }
}
