# Search Trio

**広告で問い合わせにつながった検索語から、お店の情報に基づくブログ記事を、8つのAIエージェントが分担して作ります。**

Search Trio helps small shops turn search terms that already bring ad inquiries into blog articles. Eight AI agents on Nebius plan, write and review each article using shop facts stored in Neo4j, and every paragraph links back to the facts it used.

[Applied AI Hackathon Tokyo](https://luma.com/zw9ciuhc?locale=ja)（2026年12月12日）で、Kakeru・Hiro・viola の3人が作りました。

![AIエージェントが記事を作っている画面](docs/agent-manager.png)

## 誰の、どんな困りごとを解決するか

接客や修理の合間に、自分でブログや広告も見ている小さなお店の担当者のためのサービスです。「次に何を書くか決める」「料金やよくある質問を集める」「書いた記事に間違いがないか見直す」という作業を楽にします。

## できること

1. **書くべきテーマを見つける**: 広告では問い合わせがあるのに、自然検索ではクリックされていない検索語を見つけます。
2. **記事を1本作る**: 検索語を選んで「実行」を押すと、8つのエージェントが順に動きます。1本30〜45秒ほどです。
3. **間違いを止める**: 校閲が店舗情報と照らし合わせ、95点未満か重大な誤りがあれば1回だけ書き直します。それでも合格しなければ保存しません。
4. **根拠を確かめる**: 段落ごとに、使った店舗情報とお客様の声を並べて見せます。
5. **古くなった記事を見つける**: 料金などを変えるとき、その情報を使った記事と段落を一覧にします。
6. **エージェントを直す**: 出力が気になるときは、画面から指示文を編集できます。

| 段落ごとの根拠 | 見直す段落 |
| --- | --- |
| ![記事と、段落ごとの根拠](docs/section-evidence.png) | ![店舗情報から見つけた、見直す段落](docs/fact-impact.png) |

## しくみ

```mermaid
flowchart LR
  UI["画面（React）"] --> API["サーバー（Express）"]
  API -->|根拠を集める・記事を保存| N[("Neo4j Aura")]
  API -->|順に実行| L["Nebius Token Factory"]
  L --> A["統括 → 企画 → 取材 → 構成 → 執筆 → SEO対策 → GEO対策 → 校閲"]
  A -->|不合格なら1回だけ| W["書き直し → 再校閲"]
```

### Neo4j の使い方

検索語、広告、既存の記事、話題、店舗情報、お客様の声を、つながりとして保存しています。

- **足りない話題を見つける**: 読者が知りたい話題と、今の記事にある話題を比べます。
- **根拠を集める**: 店舗情報は話題とのつながりで、お客様の声はベクトル検索の意味の近さで探します。
- **根拠を残す**: 記事の段落を、使った店舗情報やお客様の声とつなぎます。店舗情報の側からたどると、見直す段落がわかります。

### Nebius の使い方

- **8つのエージェント**: すべて `openai/gpt-oss-120b` で動かし、決めた形の JSON で次の担当に渡します。
- **意味の検索**: `Qwen/Qwen3-Embedding-8B` で、話題とお客様の声を数値に変えます。

## 動かし方

Node.js 22.18 以上と、Neo4j Aura、Nebius Token Factory の接続情報が必要です。

```sh
npm ci
cp .env.example .env   # 接続情報を書く
npm run seed           # 架空のデータを Neo4j に入れる
npm run serve          # http://localhost:8787 を開く
```

「AIエージェント」→ 検索語を選ぶ →「実行」→「できた記事を開く」の順に試せます。

テストは `npx playwright install chromium` のあと `npm test` で動かします。Google Chrome が入っていれば `TRIO_BROWSER=chrome npm test` でも動きます。

## 今のデモの範囲

- データはすべて、架空の自転車店のものです。
- 記事の投稿は「投稿済み（デモ）」の表示だけで、実際のブログには公開しません。
- 決まった時刻の自動実行、ブログへの自動公開、検索・広告サービスとの自動連携は、今後の展開です。
- 根拠は、AIが「使った」と答えた記録です。公開する前に、人が元の情報を確かめます。

## フォルダ

| 場所 | 内容 |
| --- | --- |
| `app/` | 画面 |
| `server/` | API、順番待ち、記事づくりの流れ |
| `agents/`、`seo/agents/` | エージェントの実行順と指示文 |
| `graph/` | Neo4j に入れるデータと検索 |
| `ads/` | 広告と検索の集計、架空の表示データ |

## 資料

- [使い方と仕様](docs/usage.md): 操作の詳しい説明、API、データの取り込み
- [開発の進め方](docs/development.md): PR の出し方と、AIエージェントが守るルール
- [役割分担](docs/roles.md)、[デモの進め方](DEMO.md)、[提出文](docs/submission.md)、[ハッカソンの要点](docs/hackathon.md)
- [架空データの決め方](docs/sample-data.md)

**AIエージェントへ**: このリポジトリで作業する前に、[開発の進め方](docs/development.md#aiエージェントへの指示) を読んで従ってください。
