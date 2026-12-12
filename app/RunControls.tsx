import { Play } from 'lucide-react'
import { queries, type Query } from '../ads/metrics'
import { offline, type ArticleJob } from './useArticleJob'

type Props = {
  run: ArticleJob
  topic: Query
  manual: boolean
  choose: (manual: boolean) => void
}
export function RunControls({ run, topic, manual, choose }: Props) {
  const busy = run.busy || !!run.sources.analyzing
  return (
    <div className="runControls">
      <div className="segments" role="group" aria-label="実行のしかた">
        <button aria-pressed={!manual} disabled={busy} onClick={() => choose(false)}>
          自動実行
        </button>
        <button aria-pressed={manual} disabled={busy} onClick={() => choose(true)}>
          手動実行
        </button>
      </div>
      {manual ? (
        <>
          <p>
            {offline
              ? '検索語を選ぶと、工程の進み方を模擬再生できます。記事を作るにはサーバー版をお使いください。'
              : '検索語を選んで「実行」を押すと、エージェントがすぐに記事を1本作ります。'}
          </p>
          <div className="runRow topicPicker">
            <label>
              対象の検索語
              <select
                value={topic.id}
                disabled={busy}
                onChange={(e) => (location.hash = 'agents/' + e.target.value)}
              >
                {queries.map((q) => (
                  <option key={q.id} value={q.id}>
                    {q.query}
                  </option>
                ))}
              </select>
            </label>
            <button className="primary" disabled={busy} onClick={() => run.start(topic.id)}>
              <Play size={16} />
              {offline ? '進行例を再生' : '実行'}
            </button>
          </div>
        </>
      ) : (
        <p>
          本来の使い方です。決まった日時に検索と広告のデータを調べ、記事が必要な検索語を選んで、エージェントが記事を作ります。
          <strong>定期実行は準備中で、デモでは動きません。</strong>
          いま試すときは「手動実行」を選んでください。
        </p>
      )}
    </div>
  )
}
