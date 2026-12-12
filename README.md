# Search Trio

**広告で問い合わせにつながった検索語を、次のSEO記事に。自然検索で反応が良いページを、次の広告文に。**

Search Trio is a three-person hackathon team building AI agents that turn paid and organic search data into concrete actions for small businesses.

[Applied AI Hackathon Tokyo](https://luma.com/zw9ciuhc?locale=ja) · 2026年12月12日 · 3人チーム · [締切・提出・審査の要点](docs/hackathon.md)

## 最初に動かすデモ

地元の自転車店が、限られた時間でどのページを改善するか決める場面です。[架空の検索データ（CSV）](examples/search.csv) を使います。

1. **広告担当AI** が、検索広告から問い合わせが多かった検索語を選びます。
2. **SEO担当AI** が、同じ検索語の自然検索での反応を調べ、記事の見出しと構成を提案します。
3. **担当者** が、2つのAIが見た数字と提案を1画面で確認して、採用するか判断します。

> **出力イメージ**　「自転車 パンク 出張修理」は広告で60クリック・問い合わせ6件。自然検索では800回表示され、クリックは8回でした。まずは既存ページで料金や対応地域が分かるか確認し、不足していれば「自転車の出張パンク修理、料金と対応エリアは？」という見出しを追加します。

最初のコミットは企画とサンプルデータです。AI連携と画面はこれから実装します。記事の公開や広告の配信は行いません。

## レポート画面の出力イメージ例

分析結果をそのまま担当者へ共有する際の完成イメージとして、[examples/report-sample.html](examples/report-sample.html) を置いています（ブラウザで開くと「SEO（ブログ）」「広告」「すべて表示」のタブ切替や印刷・PDF保存ができる単体HTMLです）。中身は [examples/search.csv](examples/search.csv) の4つの検索語と連動した、地元自転車店の完全な架空データです。

<details>
<summary>画面イメージを見る（SEOタブ／広告タブ）</summary>

<table>
  <tr>
    <th>🔍 SEO（ブログ）タブ</th>
    <th>📣 広告タブ</th>
  </tr>
  <tr>
    <td valign="top"><img src="examples/report-sample-seo.png" alt="SEOレポートの出力イメージ例" width="420"></td>
    <td valign="top"><img src="examples/report-sample-ads.png" alt="広告レポートの出力イメージ例" width="420"></td>
  </tr>
</table>

</details>

## 3人の分担案

| 担当 | 最初に作るもの | 作業場所の例 |
| --- | --- | --- |
| 広告分析 | 検索語ごとの費用・問い合わせ数を比較し、候補と根拠を1件返す | `ads/` |
| SEO企画 | 候補の検索語と自然検索の数字を受け取り、記事構成を1案返す | `seo/` |
| 画面・統合 | データ選択、各AIの進捗、提案と根拠を表示する | `app/` |

全員が同じ [search.csv](examples/search.csv) を使います。1行は同じ期間の検索語1つ分です。広告費は円、問い合わせ数は広告経由のみです。問い合わせが0件の場合、1件あたりの費用は「算出不可」とします。

## 開発を始める

1. このリポジトリを自分のPCにコピーします。GitHub Desktopなら **Code → Open with GitHub Desktop** を選びます。
2. 最新の `main` から担当別のブランチ（例：`feature/ads`、`feature/seo`、`feature/app`）を作ります。
3. 担当部分を変更したら、変更内容と確認方法を書いたプルリクエストを作り、別のメンバーに確認してもらいます。

公開リポジトリです。実在のお客様のデータ、メールアドレス、APIキー、管理画面のスクリーンショットは載せず、動作確認には架空のデータを使ってください。
