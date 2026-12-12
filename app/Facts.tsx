import { useEffect, useState } from 'react'
import { ArrowLeft, ChevronRight } from 'lucide-react'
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

const scope =
  '検索語ごとに最新の記事1本を対象に、AIが書いた時点で「使った」と答えた記録をたどっています。記録にない段落に同じ内容が書かれていることもあるので、記事全体も読み返してください。'

export function Facts() {
  const { data, error } = useApi<FactUsage[]>('/api/facts')
  return (
    <div className="narrow">
      <div className="titleRow">
        <h1>店舗情報</h1>
        <p>料金などを変えるときに、見直す記事と段落を探せます。変える情報を選んでください。</p>
      </div>
      {!data ? (
        <Status error={error} />
      ) : (
        <>
          <section className="box choices">
            {data.map(({ id, text, articles, sections }) => (
              <a href={'#facts/' + id} key={id}>
                <h3>{text}</h3>
                <span className={sections ? 'tag article' : 'tag'}>
                  {sections ? `${articles}記事・${sections}段落` : '記録なし'}
                </span>
                <ChevronRight size={19} />
              </a>
            ))}
          </section>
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
    <div className="narrow">
      <div className="titleRow">
        <h1>この情報を変えるときに見直す段落</h1>
      </div>
      {!data ? (
        <Status error={error} />
      ) : (
        <>
          <div className="intent">
            <b>店舗情報</b>
            {data.text}
          </div>
          <p className="foot" role="status">
            {count
              ? `${data.articles.length}本の記事の${count}段落に、この情報を使った記録があります。`
              : 'この情報を使った記録のある段落はありません。'}
          </p>
          {data.articles.map((article) => (
            <section className="box form impact" key={article.id}>
              <small>検索語: {article.query}</small>
              <h2>{article.title}</h2>
              {article.sections.map(({ heading, text }, i) => (
                <div key={i}>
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
