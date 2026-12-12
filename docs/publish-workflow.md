# Search Trioの公開ワークフロー

承認モードでは、校閲済み原稿が承認されると公開します。自走実行モードでは、サイトに設定した検索語・合格点・公開上限を満たすと公開まで進みます。どちらも公開先・起点・出典・原稿の版・公開結果を実行履歴に残します。画面はなく、APIで操作します。

## テスト用CMSで実行する

`SEARCH_TRIO_WORKFLOW_CONFIG` を設定しない限り、APIも定期処理も動きません。設定するときは、24文字以上のアクセスキーが必須です。

1. READMEに沿ってNeo4j・Nebiusを設定し、架空データを投入します。
2. `data/workflow-inbox` を作り、`data/workflow-config.json` に次の内容を入れます。

```json
{
  "stateDir": "workflow-state",
  "inbox": "workflow-inbox",
  "sites": [
    {
      "id": "demo",
      "name": "サンプル自転車店",
      "queryIds": ["puncture", "tires", "brakes", "chain"],
      "mode": "approval",
      "maxPerWeek": 2,
      "minScore": 95
    }
  ]
}
```

3. `.env` に次を設定します。アクセスキーは例えば `openssl rand -hex 32` で生成できます。

```
SEARCH_TRIO_WORKFLOW_CONFIG=data/workflow-config.json
SEARCH_TRIO_WORKFLOW_TOKEN=
```

4. `npm run serve` で起動し、`POST /api/workflows` に `{"siteId":"demo","source":"manual","reference":"手動実行","version":"1","queryId":"puncture"}` を送ります。`GET /api/workflows` で実行履歴を見られます。
5. 承認モードでは、`POST /api/workflows/<id>/review` に `{"revision":"<原稿の版>","decision":"approve"}` を送ると公開します。`POST /api/workflows/sites/<サイトID>` に `{"mode":"autonomous"}` を送ると、次の実行から承認待ちを挟まずに公開まで進みます。上の設定例では同じサーバーの `/published/…` でテスト記事を開けます。

パスは設定ファイルを基準に解決します。状態と記事は `stateDir/state.json` に保存します。1つの状態フォルダは1つのサーバープロセスで使います。公開の結果が不明な場合は `POST /api/workflows/<id>/retry` で同じ版を再確認します。

## データ更新で起動する

正規化したJSONを受け取りフォルダに置きます。サーバーは起動時と30秒ごとにフォルダを確認します。外部のデータ取得処理からは、同じJSONを `POST /api/workflows` に送れます。アクセスキーを `Authorization: Bearer <key>` に指定してください。

```json
{
  "siteId": "demo",
  "queryId": "puncture",
  "source": "ads",
  "reference": "架空の広告検索語句レポートと検索実績",
  "start": "2026-11-30",
  "end": "2026-12-06",
  "version": "2026-W49-v1",
  "current": { "leads": 6, "clicks": 8, "impressions": 800, "cost": 12000 },
  "research": {
    "keywords": ["出張パンク修理 料金"],
    "searchResults": [
      {
        "title": "出張修理の料金と範囲",
        "url": "https://example.test/repair",
        "snippet": "料金と対応地域を確認"
      }
    ]
  }
}
```

| source           | 比較・選定に使う項目                                                                                                       |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `ads`            | `current.leads` は広告の問い合わせ、`current.clicks/impressions` は自然検索。問い合わせがありCTRが5%未満なら記事候補になる |
| `search-console` | 同じページ（`page`）の `previous` と `current` のクリック数・平均順位を比較                                                |
| `analytics`      | 同じページの `previous.sessions` と `current.sessions` を比較                                                              |
| `keywords`       | `research.keywords` と `research.searchResults` の両方から候補を作る                                                       |
| `weekly`         | 同じページの連続する前週と当週を比較。前週を `previous`、当週を `current` とし、`start/end` は当週の7日間を指定            |
| `manual`         | 手動実行。検索語と起点を指定                                                                                         |

`availableAt` にUTCのISO日時を入れると、その時刻以降に処理します。サイト・検索語・データ元・期間・版が同じ入力は既存の実行を返します。元の集計が訂正されたときは `version` を更新してください。Search Console・GA4・Google広告・ラッコキーワードのデータ取得や認証は、各サービスから上記の入力を作る連携側で行います。

## 外部CMSとリサーチAPIにつなぐ

- サイト設定の `cms` に、HTTPSの `endpoint`、公開ページの `publicOrigin`、トークンを格納した環境変数の名前 `tokenEnv`、そのサイトの根拠が入ったNeo4jの `neo4jDatabase` を指定します。記事の検索語・店舗事実・読者の疑問には対象サイトのデータを使います。
- `research` にHTTPSの `endpoint` と `tokenEnv` を設定すると、サーバーが `siteId` と `queryId` を付けてGETし、`{ "keywords": [...], "searchResults": [...] }` を取得します。外部CMSへ公開するには、調査APIか入力JSONで関連語と検索結果を渡してください。
- CMSアダプターは `GET <endpoint>/<記事ID>` で、公開済みの記事の `{ "revision": "...", "url": "https://..." }` または404を返します。
- 同じパスへの `PUT` で `{ "title": "...", "body": "<Markdown>", "revision": "..." }` を受け取り、記事を公開します。新規作成は `If-None-Match: *`、更新は現行版を `If-Match` に送ります。記事IDは同じサイト・検索語で一定です。`Idempotency-Key` は原稿の版です。アダプターは条件に合う版だけを保存してください。
- 保存後にCMSの版を再読し、指定の公開オリジンのURLにアクセスできると公開済みになります。外部CMSサービスごとの認証とAPI変換は接続先に合わせて設定してください。

`npm test` では、架空のAI応答を使った両モード、週次データの定期取り込み、同じ版の二重公開防止を確認します。
