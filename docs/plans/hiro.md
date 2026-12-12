# HIRO担当　記事を作る5つのAIと、公開後に振り返る分析AI

[担当の宣言 #6](https://github.com/PIRO1632/search-trio/issues/6) ／ [連携案 #5](https://github.com/PIRO1632/search-trio/pull/5) ／ [6つの定義](../../seo/agents/index.mjs) ／ [入出力例](../../seo/agents/example.json)

**最初の接続は執筆AIだけで試せます。** 画面から届いた `queryId` でNeo4jから1件選び、`{ evidence }` を渡すと、執筆AIには題名とMarkdown本文を返すよう指示しています。接続処理はKakeru、進捗と下書きの表示はviolaの担当です。

## Kakeruさんが最初に試すこと

リポジトリ直下で次を実行すると、外部通信なしで執筆用の設定と入力を確認できます。

```sh
node --input-type=module <<'JS'
import { write } from './seo/agents/index.mjs'
import rows from './graph/results.json' with { type: 'json' }
const evidence = rows.find(row => row.id === 'puncture')
console.log(JSON.stringify({ agent: write, input: { evidence } }, null, 2))
JS
```

サーバーでは各定義の `model` を使い、`system` をシステム指示、入力をJSON文字列にしてユーザーメッセージにします。`schema` は出力のJSON Schemaです。返答はJSONとして解析し、スキーマに合うことを確認して次に渡します。実際の呼び出し、検証、保存はサーバー側で行います。

例の「自転車 パンク 出張修理」は広告経由の問い合わせが6件、自然検索は800回表示で8クリックです。**12,000円は広告費**です。出張料は不明なので、記事では「出張料を含めた総額を聞きましょう」と案内します。

## ボタンを押したときの5工程

`articleAgents` を順に使います。毎回 `evidence` を渡し、成功した出力を `input[agent.name] = output` で追加します。たとえば執筆前には `input.plan`、`input.interview`、`input.outline` がそろいます。

| 工程 | 確認すること | 出力 |
| --- | --- | --- |
| 企画 `plan` | 選択した検索語で、依頼直前の読者が何を知りたいか。広告と自然検索の数字が選定理由を裏付けるか | 疑問 `readerQuestion`、理由 `reason`、優先順の話題 `topics` |
| 取材 `interview` | 実績・日報・応対メモでどこまで確認できたか。足りない情報は店舗に聞く | 出典付きの `facts`、許可済みの `photoIds`、未確認の `questions` |
| 構成 `outline` | 検索上位最大10件の論点と不足話題を照らし、どの順で疑問に答えるか | 2〜4組の見出しと目的 `sections`、実際の比較件数 `compared` |
| 執筆 `write` | 根拠のある案内と、読者が店に尋ねることを区別できているか | `title` と `body`。本文は導入と `## ` の見出しを使う |
| 校閲 `review` | 事実40点、疑問への回答25点、話題の網羅20点、読みやすさと次の行動15点 | 合計 `score`、重大な問題 `blockers`、修正指示 `fixes` |

追加の資料は任意です。未提供の場合は空配列にします。

- `keywords` は関連語の文字列配列です。検索語の選択は画面の指定を優先します。
- `sources` は `{ sourceId, kind, text, photoIds }` の配列です。匿名化し、利用許可を確認した資料だけを渡します。返答の出典IDと写真IDは入力の範囲内かサーバーで照合します。写真の公開は担当者が確認します。
- `searchResults` は検索順位順の `{ title, headings }` の配列です。未取得なら `compared` は0です。既存ページの題名だけで本文を読んだとは扱いません。

## 校閲から担当者へ

スキーマ検証後に `afterReview(input.review, rewrites)` を呼びます。初回の `rewrites` は0です。

| 結果 | サーバーが次に行う処理 |
| --- | --- |
| `human_review` | 95点以上で重大な問題がない。画面の `article` に `input.write` を渡し、人が下書きを確認する |
| `rewrite` | 95点未満または重大な問題あり。前稿と指摘を含めて `write` を1回だけ再実行し、前稿を差し替える。古い `review` を除いて再採点し、`rewrites = 1` で再判定する |
| `hold` | 再採点でも基準未達。指摘を残して手動修正に回す。合格した記事として画面へ渡さない |

例として「出張料は12,000円」と書いた前稿に対し、校閲が `{"score":98,"blockers":["広告費を料金と誤記"],"fixes":["料金の断定を削除し、総額の確認を促す"]}` を返した場合も書き直します。形式不正や通信失敗時は処理を止め、画面には連携案の `error` を返します。**どの結果でも自動公開しません。**

## 公開後の週次分析

`analyze` は独立して使います。連続する同じ長さの2週間分を `{ previous, evidence }` で渡します。検索語とページをそろえ、平均掲載順位があれば各週に `position` を追加します。

- 順位の悪化、または自然検索クリックの減少があれば `replan`。理由 `reason` と次に確かめる話題 `nextStep` を担当者へ返します。
- 維持・改善なら `monitor`。前週がない、対象が違う、比較できる指標がなければ `insufficient` です。

[例](../../seo/agents/example.json) の `weekly` は架空の比較用データです。今週は `graph/results.json` の1件に `weekly.position` を加え、前週には `weekly.previous` を使います。現行のCSVだけでは週次の変化を判断できません。

## 確認方法

`node --test tests/agents.test.mjs` で6定義と出力例、94点と95点の境界、再校閲、週次の比較例を確認できます。出力例は手作りのテストデータです。Nebiusの実生成、Neo4jへの保存、定期実行はこの変更に含みません。
