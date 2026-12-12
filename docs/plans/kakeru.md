# Kakeru の plan: Nebius と Neo4j の連結

## ゴール

**検索語を選んでボタンを1回押すと、ブログ記事が1本できあがる。** 記事は Neo4j にある根拠をもとに Nebius が書き、Cloudflare Tunnel の URL から使える。

それ以外の画面（ダッシュボード、分析レポートなど）は、今あるモックのままにします。

## 構成

```mermaid
flowchart LR
  B["ブラウザ"] --> T["Cloudflare Tunnel"]
  T --> S["サーバー（Kakeru のPC）"]
  S -->|画面を配信| B
  S -->|根拠を読む・結果を保存| N[("Neo4j Aura")]
  S -->|根拠と指示文を渡す| L["Nebius"]
  A["エージェントの定義（Hiro）"] --> S
```

API キーを使うのはサーバーだけで、ブラウザには渡しません。

ボタンを押したあとは、次の順に自動で進みます。段階の数と中身は Hiro が決めます。

```text
根拠を取り出す（Neo4j）→ 統括 → 企画 → 取材 → 構成 → 執筆 → SEO対策 → GEO対策 → 校閲 → 保存（Neo4j）
                                                                            └ 不合格なら、書き直し → 校閲をもう1回だけ
```

校閲が95点未満か、重大な問題があるときは不合格です。2回目も不合格なら記事を保存せず、点数と主な指摘を `error` で返します。

## 今の状態

- Nebius: 接続済み。日本語の JSON 出力を確認した
- Neo4j Aura: 接続済み。データはまだ0件
- アプリ: 単体の HTML。用意済みの文案を表示し、操作中に Nebius と Neo4j は呼ばない

## 作るもの

| 順 | 作るもの | 完了の目安 | 目標 |
| --- | --- | --- | --- |
| 1 | `examples/search.csv` と `graph/pages.json` を Aura に入れる | 何度実行しても重複せず、取り出した結果が `graph/results.json` と一致する | 14:05 |
| 2 | 根拠を取り出し、仮のエージェントで記事を1本作る | 「自転車 パンク 出張修理」の記事が、コマンド1回でできる | 14:30 |
| 3 | 画面の配信と API を1つのサーバーにまとめ、Tunnel で公開する | 別の端末で URL を開き、記事を1本作れる | 14:45 |
| 4 | 結果を Neo4j に保存する | どの根拠を使い、どのモデルが何を書いたかを、検索語からたどれる | 15:00 |

15:00 以降は不具合の修正とデモの準備だけにします。

## Hiro との受け渡し

エージェント1つを、[agents/index.ts](../../agents/index.ts) に次の項目で定義します。サーバーが並び順に実行し、Nebius の呼び出しと Neo4j の読み書きを行います。

| 項目 | 内容 |
| --- | --- |
| `name` | エージェントの名前。例: `write`。`write` と `review` は、書き直しの判断に使う |
| `model` | 使うモデル。速さを優先するなら `openai/gpt-oss-120b`、書いたモデルと別のモデルで採点するなら `Qwen/Qwen3-30B-A3B-Instruct-2507` |
| `system` | 指示文 |
| `schema` | 出力の JSON Schema |

エージェントには、検索語、読者の目的、広告と自然検索の数字、既存記事、足りない話題、ほかのエージェントの出力を渡します。`write` と `review` が受け取るものと返すものは、README の「[AIで記事を1本作る](../../README.md#aiで記事を1本作る)」にあります。

## viola との受け渡し

| 呼び出し | 送るもの | 返るもの |
| --- | --- | --- |
| `POST /api/articles` | `queryId`（例: `puncture`） | `id` |
| `GET /api/articles/<id>` | なし | `status`、`steps`、`article`、`evidence` |
| `GET /api/facts` | なし | 店舗情報ごとの `id`、`text`、`articles`（記事の数）、`sections`（段落の数） |
| `GET /api/facts/<id>/sections` | なし | `id`、`text`、`articles`（`id`・`title`・`query`・`sections`） |

- 記事づくりは時間がかかるので、`POST` はすぐに `id` を返す。画面は `GET` を1秒ごとに呼び、進み具合を表示する
- `status` は `queued`（順番待ち）、`running`、`done`、`error` のどれか。`queued` の間、`steps` は空
- 受け付けた順に1本ずつ作る。待てるのは10件までで、超えると `POST` が `429` と `error`（画面に出せる日本語の文）を返す
- 結果は Neo4j に残るので、サーバーを起動し直しても同じ `id` で取り出せる
- `steps` は各エージェントの `name` と状態、校閲の点数と判定。書き直しと2回目の校閲も別の工程として入る。`article` は `title` と `body`（Markdown）と `sections`、`evidence` は集めた根拠
- `article.sections[].sources` は段落に使った根拠の `id`。画面は `evidence` の文と合わせ、下書きの `grounds`（任意の項目）に保存して、編集画面に見出しごとに並べる
- `error` のときは `seo/articles.json` の文案を表示すれば、通信が止まってもデモを続けられる

## Cloudflare Tunnel

Cloudflare のアカウントもドメインも要らない Quick Tunnel を使います。

```bash
npm run tunnel
```

- ログインは付けない。URL を知っている人は誰でも Nebius のクレジットを使えるので、URL はチームの中だけで共有し、ハッカソンが終わったら止める
- サーバーは自分のPCの中からの接続だけを受け付け、外からは Tunnel だけを通す。記事づくりの同時実行は1本までにする
- URL は起動のたびに変わり、稼働の保証はない。Tunnel が止まったら、デモは Kakeru のPCで `http://localhost:8787` を開いて続ける

## Neo4j に入れるデータ

今の [投入処理](../../graph/load.cypher) の形（広告、検索語、既存記事、話題）をそのまま使い、作った記事を加えます。

```text
(Campaign)-[:TRIGGERED]->(Query)-[:LANDS_ON]->(Page)-[:COVERS]->(Topic)
                         (Query)-[:NEEDS]->(Topic)
(Fact)-[:ABOUT]->(Topic)
(Article)-[:FOR]->(Query)
(Article)-[:MADE_BY]->(Step)
(Article)-[:HAS]->(Section)-[:BASED_ON]->(Fact または Voice)
(Job)-[:FOR]->(Query)
(Job)-[:MADE]->(Article)
```

- `Fact` は店舗情報、`Voice` はお客様の声。`Voice` には話題を付けず、ベクトル検索で話題と結び付ける
- `Step` には、エージェントの名前（`agent`）、進み具合に出す名前（`name`）、使ったモデル、出力、かかった時間を入れる。校閲の点数と指摘もここに残る。不合格の記事は保存しないので、その工程の出力も残らない
- `Section` から `Fact` をたどると、段落ごとの根拠がわかる。`Fact` から `Section` をたどると、店舗情報を変えるときに見直す段落がわかる。後者は、検索語ごとに `createdAt` が最も新しい `Article` だけを対象にする
- `Job` は記事づくりの依頼1件。`id`、`queryId`、`status`、`steps`、`result`（記事と根拠）、`error`、`createdAt` と、受け付けたサーバーを表す `server` を入れる。`steps` と `result` は JSON の文字列。`server` は API では返さない

## 変更する場所

新しく作る `server/` と、`graph/`、`scripts/`、`package.json`。`agents/` は見本だけを置き、中身は Hiro が書きます。`app/` と `seo/` は変えません。

## 決めてほしいこと

- **Hiro**: エージェントの数と順番、各エージェントの `system` と `schema`。14:30 までに1つあれば、仮のエージェントと差し替えて試せる
- **viola**: 上の API の形で画面から使えるか

## 範囲に入れないもの

サーチコンソールや広告管理画面との接続、記事のブログへの公開、広告の配信。
