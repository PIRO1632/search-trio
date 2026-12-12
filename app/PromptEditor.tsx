import { useState } from 'react'
import { RotateCcw, Save } from 'lucide-react'
import { messageOf } from './api'
import type { Prompt, Prompts } from './usePrompts'

type Props = { label: string; prompt: Prompt; change: Prompts['change'] }
export function PromptEditor({ label, prompt, change }: Props) {
  const [text, setText] = useState(prompt.system)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ text: string; failed?: boolean }>()
  const changed = text !== prompt.system

  async function send(system: string | undefined, done: string) {
    setBusy(true)
    setMessage(undefined)
    try {
      setText((await change(prompt.name, system)).system)
      setMessage({ text: done })
    } catch (error) {
      setMessage({
        text: messageOf(error, '保存できませんでした。少し待ってからお試しください。'),
        failed: true,
      })
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="promptEditor">
      <textarea
        aria-label={label + 'の指示文'}
        value={text}
        maxLength={8000}
        disabled={busy}
        onChange={(e) => {
          setText(e.target.value)
          setMessage(undefined)
        }}
      />
      <p>
        保存した指示文は、次に作る記事から使います。このサイトを使う全員に反映されます。出力の形は変えられません。
      </p>
      <div className="row">
        <small role="status" className={message?.failed ? 'failed' : undefined}>
          {message?.text ?? (changed ? '未保存の変更があります' : '')}
        </small>
        <div className="tools">
          <button
            className="secondary"
            disabled={busy || (!prompt.edited && !changed)}
            onClick={() => send(undefined, '最初の指示文に戻しました')}
          >
            <RotateCcw size={14} />
            元に戻す
          </button>
          <button
            className="primary"
            disabled={busy || !changed || !text.trim()}
            onClick={() => send(text, '保存しました')}
          >
            <Save size={14} />
            保存
          </button>
        </div>
      </div>
    </div>
  )
}
