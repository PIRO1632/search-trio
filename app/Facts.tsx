import { useEffect, useState } from 'react'
import {
  ArrowLeft,
  Bike,
  CalendarClock,
  ChevronRight,
  Droplets,
  MapPin,
  ReceiptText,
  type LucideIcon,
} from 'lucide-react'
import type { FactSections, FactUsage } from '../server/facts'
import { call, messageOf } from './api'

function useApi<T>(path: string) {
  const [data, setData] = useState<T>()
  const [error, setError] = useState('')
  useEffect(() => {
    let left = false
    call<T>(path).then(
      (body) => left || setData(body),
      (e) =>
        left ||
        setError(
          messageOf(e, 'サーバーにつながりませんでした。時間をおいて、ページを開き直してください。'),
        ),
    )
    return () => {
      left = true
    }
  }, [path])
  return { data, error }
}

function Status({ error }: { error: string }) {
  return error ? (
    <p role="alert" className="warning">
      {error}
    </p>
  ) : (
    <p role="status">読み込んでいます</p>
  )
}

const icons: Record<string, LucideIcon> = {
  修理費: ReceiptText,
  出張料金: ReceiptText,
  見積もりの内訳: ReceiptText,
  対応エリア: MapPin,
  予約時の確認事項: CalendarClock,
  修理の流れ: CalendarClock,
  交換時期: CalendarClock,
  手入れのタイミング: Droplets,
  掃除の手順: Droplets,
}
function FactIcon({ topics }: { topics?: string[] }) {
  const Icon = icons[topics?.[0] ?? ''] ?? Bike
  return (
    <span className="factIcon" aria-hidden="true">
      <Icon size={21} />
    </span>
  )
}

const scope =
  '検索語ごとに最新の記事1本を対象に、AIが書いた時点で「使った」と答えた記録をたどっています。記録にない段落に同じ内容が書かれていることもあるので、記事全体も読み返してください。'

export function Facts() {
  const { data, error } = useApi<FactUsage[]>('/api/facts')
  return (
    <div className="facts">
      <div className="titleRow">
        <h1>店舗情報</h1>
        <p>料金などを変えるときに、見直す記事と段落を探せます。変える情報を選んでください。</p>
      </div>
      {!data ? (
        <Status error={error} />
      ) : (
        <>
          <ul className="factList">
            {data.map(({ id, text, topics, articles, sections }) => (
              <li key={id}>
                <a href={'#facts/' + id}>
                  <FactIcon topics={topics} />
                  <div>
                    {!!topics?.length && <span className="factTopic">{topics.join('・')}</span>}
                    <h2>{text}</h2>
                  </div>
                  <span className="factUse">
                    {sections ? (
                      <>
                        <b>{sections}段落</b>
                        {articles}本の記事で使用
                      </>
                    ) : (
                      '使った記録なし'
                    )}
                  </span>
                  <ChevronRight size={18} />
                </a>
              </li>
            ))}
          </ul>
          <p className="foot">{scope}</p>
        </>
      )}
    </div>
  )
}

export function FactImpact({ id }: { id: string }) {
  const { data, error } = useApi<FactSections>('/api/facts/' + encodeURIComponent(id) + '/sections')
  const count = data?.articles.reduce((sum, a) => sum + a.sections.length, 0)
  return (
    <div className="facts">
      <div className="titleRow">
        <h1>この情報を変えるときに見直す段落</h1>
      </div>
      {!data ? (
        <Status error={error} />
      ) : (
        <>
          <div className="factChosen">
            <FactIcon topics={data.topics} />
            <div>
              <span className="factTopic">
                {data.topics?.length ? data.topics.join('・') : '店舗情報'}
              </span>
              {data.text}
            </div>
          </div>
          <p className="factCount" role="status">
            {count
              ? `${data.articles.length}本の記事の${count}段落に、この情報を使った記録があります。`
              : 'この情報を使った記録のある段落はありません。'}
          </p>
          {data.articles.map((article) => (
            <section className="box impact" key={article.id}>
              <small>検索語: {article.query}</small>
              <h2>{article.title}</h2>
              {article.sections.map(({ heading, text }, i) => (
                <div className="impactSection" key={i}>
                  <h3>{heading}</h3>
                  <p>{text}</p>
                </div>
              ))}
            </section>
          ))}
          <p className="foot">{scope}本文は、AIが書いた時点のものです。</p>
        </>
      )}
      <a className="link back" href="#facts">
        <ArrowLeft size={15} />
        店舗情報の一覧に戻る
      </a>
    </div>
  )
}
