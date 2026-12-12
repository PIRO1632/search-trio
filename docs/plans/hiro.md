# HIRO担当　全体統括マネージャーと8つの専門エージェント

[Issue #6](https://github.com/PIRO1632/search-trio/issues/6) ／ [Kakeruの連携計画](kakeru.md) ／ [9つの定義](../../seo/agents/definitions.ts) ／ [実行順](../../agents/index.ts) ／ [架空の入出力例](../../seo/agents/example.json)

**「自転車 パンク 出張修理」から、出張料金・対応エリア・予約方法が分かる記事を作ります。** 広告では60クリックで問い合わせ6件。自然検索では800回表示され、8クリックでした。出張料金が書かれていないページをどう補うかが今回の題材です。

## Kakeruさんが接続を試すとき

まず次をリポジトリ直下で実行すると、外部通信なしで執筆エージェント単体の設定と入力を確認できます。

```sh
node --experimental-strip-types --input-type=module <<'JS'
import { write } from './agents/index.ts'
import example from './seo/agents/example.json' with { type: 'json' }
console.log(JSON.stringify({ agent: write, input: example.input }, null, 2))
JS
```

実際の生成では [記事作成処理](../../server/article.ts) がNeo4jから集めた情報と前工程の出力を渡します。各定義は `name`・`model`・`system`・`schema` の4項目で、[Nebius呼び出し](../../server/nebius.ts) がJSON Schemaを指定します。接続設定済みの環境での実行手順は [README](../../README.md#aiで記事を1本作る) にあります。

## 記事を作成するときの8工程

共通の入力は検索語 `query`、目的 `intent`、既存ページ名 `page`、広告 `campaign`・`ad`、自然検索 `organic`、根拠 `evidence`、前工程の結果 `outputs` です。実行が終わるごとに `outputs[agent.name]` が増えます。

| 工程 | 確認すること | 出力 |
| --- | --- | --- |
| 全体統括 `manager` | 選択した検索語の課題を絞り、検索・広告実績と前回の改善提案を見て方針を決める | 優先課題と理由、企画指示、SEO・GEOの方針、校閲の重点 |
| 記事企画 `plan` | 選ばれた検索語で、依頼直前の読者が何を知りたいか。広告と自然検索の数字はどう違うか | 疑問 `readerQuestion`、理由 `reason`、優先順の話題 `topics` |
| 取材 `interview` | 店舗の事実と読者の疑問を分け、該当する修理の情報だけを集める | 出典付きの `facts`、許可済みの `photoIds`、未確認の `questions` |
| 構成 `outline` | 不足話題をどの順で説明するか。検索結果があれば上位10件まで論点を比較する | 2〜4組の見出しと目的 `sections`、比較件数 `compared` |
| 執筆 `write` | 各節を店舗情報と結びつける。未確認の点は読者が店に聞ける形にする | `title` と `sections`。各節に `heading`・`text`・`sources` |
| SEO対策 `seo` | 本文と検索意図に合うタイトルと見出しに整える | `title`、元の段落と同じ数・同じ順の `headings`、理由 `reason` |
| GEO対策 `geo` | 生成AIが参照する際に条件が伝わる短い回答を作る | 質問 `question`、回答 `answer`、店舗の事実を示す `sources`。出典がなければ記事に挿入しない |
| 校閲 `review` | 事実40点、疑問への回答25点、話題の網羅20点、読みやすさと次の行動15点 | 合計 `score`、重大な問題 `blockers`、修正指示 `fixes` |

### 根拠の扱い

- `evidence` の各要素は、話題 `topic`、既存ページでの不足 `missing`、店舗情報 `facts`、お客様の声 `voice`、関連ページ名 `related` です。各節の `sources` には使ったIDだけを入れます。例の「勤務先の駐輪場にも来てもらえる？」では、相談のきっかけが `V2`、8km以内で管理者の許可が必要という根拠が `F5` です。
- 12,000円は広告費です。出張料は `F3` に従って店から3km以内で1,100円、3kmを超えて8km以内で2,200円です。`F6` の水曜定休を「平日受付」に言い換えると、土日の扱いまで変わるため差し戻します。
- 関連語 `keywords`、掲載許可のある写真ID `allowedPhotoIds`、順位順の `searchResults` は任意です。ラッコキーワードの集計を取り込んだ場合に関連語を渡します。写真は空配列、検索結果の比較は0件とし、検索や取材をしたと装いません。実績・日報・応対メモは匿名化と利用許可の確認が済んだ事実のみを対象とします。

## 校閲と画面への受け渡し

1. **95点以上、重大な指摘なし**なら、SEOとGEOを反映し、実際に校閲した `outputs.write` を使います。サーバーが各節の `sources` を入力のIDと照合し、見出しと本文からMarkdownの `body` を作ります。violaさんの画面には `article.title` と `article.body`、根拠表示には `article.sections` と `evidence` を使えます。校閲には店舗情報の出典だけを見せ、読者の声の参照は保存時に残します。記事作成画面の投稿はデモです。[公開画面の運用](../publish-workflow.md) は別途サイト設定に従います。
2. **95点未満、または重大な指摘あり**なら、前稿 `outputs.write` と指摘 `outputs.review` を執筆エージェントへ渡して1回だけ書き直します。再校閲には最初の採点を渡しません。例として、広告費を修理料金と誤記した場合は98点でも書き直します。
3. **再校閲でも未達**なら、保存前にエラーで止まります。進捗の `steps` は通常8件、再試行時は10件です。画面では初回・再執筆・再校閲を区別します。

## 公開後の効果分析

「AIエージェント」でGoogle Search Consoleの2週分を取り込み、「AIで効果を分析」を選びます。比較結果は同じ検索語の次の依頼の `feedback` です。検索実績を取り込み直すと古い比較結果を消します。

`analyze` には [分析結果](../../graph/results.json) と同じ検索語・同じページの前週と今週を `{ previous, current }` で渡します。平均掲載順位があれば `position` を加えます。比較例は `example.json` の `weekly` にあります。

- 順位が悪化するか、自然検索のクリック数が減ったら `replan`。理由 `reason` と次に確かめる話題 `nextStep` を担当者に返します。
- 維持・改善なら `monitor`。前週がない、対象が違う、比較できる指標がなければ `insufficient` です。

## 外部接続なしでの確認

`node --experimental-strip-types --test tests/agents.test.mjs` で、入出力例の対応、採点の境界、書き直しの上限を確認できます。例は[架空の店舗情報](../../graph/shop.json)を使ったテスト用データです。実際の生成品質、週次データの取得と定期実行、記事の公開はこのテストの対象外です。
