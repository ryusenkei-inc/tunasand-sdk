# @tunasand/sdk ガイド

`@tunasand/sdk`の詳しい使い方（日本語）。インストールと入口の一覧は[README](../README.md)。

## 責務

導入先のサイトとアプリがTunasandを使う唯一の入口で、npmへ公開する`@tunasand/sdk`。複数のアプリが使う型つきの読み取り（レコードの値、参照、暦の日付、エンドユーザーの表示名）と画面の文脈を持ち、アプリはそれぞれに定義しない（アプリのサーバーの側は`./app/server`、文言の表はICU MessageFormatで、書式はintl-messageformat）。

## エントリポイント

SDKが出す列挙と上限のうち契約の文書にあるもの（`LABEL_COLORS`、`EMBED_SLOTS`、`REPORT_BUCKETS`ほか）は、`@tunasand/spec`の文書から生成した値で、並びは文書の順。画面の目録（`CORE_SCREENS`）とエラーの状態（`errorStatusOf`、`RETRYABLE_ERRORS`）は、文書の`definitions/screens.json`と`definitions/errors.json`を読む。

入口は拡張の種類で分ける。`app/*`はアプリ（サイトを含む）のコードが使うコアの約束、`skill`はスキル、接頭辞なしはだれでも使うAPIのクライアントと値の部品と手元の道具。

| エントリポイント | 内容 |
| --- | --- |
| `@tunasand/sdk/app/server` | アプリのサーバーのコード。アプリの定義`AppDefinition`、口と部品の型（`AppServer`、`AppServerParts`、`AppServerContext`、別のモジュールの部品の型`AppPartOf`）、口のID、経路の補助（`PERSON`、`DELEGABLE`、`getMe`、`getAppPermissions`、`appCollectionCan`、`boundedList`）、サイトのパスの正規の形`sitePathOf`（入口`app/build`と同じ関数）、エラーのレスポンス（`appFailure`、`appPortResponse`）、本文の値の形の判定`isBody`、照らすイベントの解釈`heldEventOf`、アプリの定義を作る`defineApp`、ホスティングするアプリのコードへの変換`appServerCode`。口の型が使うスキーマの型（`Collection`、`CollectionSchema`、`FieldDef`、`SelectOption`、`FormDef`、`FormFieldDef`、`FormSubmitter`、`ResolvedCollection`、`ResolvedField`、`ReadableSchema`）は文書`openapi/app.json`と`openapi/workspace.json`から生成した型。サーバーの側の型`AppServer`などは実験的（同梱のアプリのための形で、#801で変わる） |
| `@tunasand/sdk/app/ports` | 口を提供するアプリと使うアプリの約束（決済、メッセージ、メール、メディア、カレンダー、検索、ホスティング、チャネル、接続、表示名の要求と応答の型と上限） |
| `@tunasand/sdk/app/manifest` | マニフェストの文書（`tunasand-app.json`）の読み取り`manifestDocumentOf`（Node、ビルド） |
| `@tunasand/sdk/app/code` | ホスティングするコード（サイト、アプリのサーバー）の呼び出しの種類と操作の型、`defineCode`、`codeErrorOf` |
| `@tunasand/sdk/site/operations` | 処理している呼び出しの操作を引数で渡さずに使う`operations()`（`call`は操作の名前から文書の`SiteOperationCall`の入力と`SiteOperationResult`の結果の型で、結果が文書の形でなければ`operation_result_unexpected`の例外）、`scopedValue`ほか |
| `@tunasand/sdk/site/resources` | ホスティングのサイトのコードが使うサイトの資源（`database`、`storage`、`expiringValues`、`tokenBuckets`）と成果物の静的ファイル、管理者のエンドユーザーとしての表示で表示する人（`previewEndUser`） |
| `@tunasand/sdk/site/preview` | サーバーのプレビューの転送のチケットの取り出し（`perspectiveTicketOf`） |
| `@tunasand/sdk/site/page-metrics` | 来訪者のブラウザーの画面の計測`reportPageMetrics` |
| `@tunasand/sdk/site/forms` | フォームの受付の定義の取得と送信`createFormsClient`、Tunasandに中継する受け取りの処理`formSubmissionHandler`、ボット対策のトークンの読み取り`botTokenOf`、web/formの届け先`formDestination`、ウィジェットのスクリプトとCSPの送り元`BOT_CHALLENGE_WIDGETS` |
| `@tunasand/sdk/site/end-users` | サイトのサーバーのエンドユーザーのAPIの呼び出し（`createEndUsersClient`、`createSelfClient`）と、権利からエンドユーザーだけの項目を見せてよいかの判定（`endUserAccess`、`visibleItem`） |
| `@tunasand/sdk/app/end-user-screen` | アプリのエンドユーザーの画面をサイトに置くローダー`mountEndUserScreen`とサイトのページ`/a/<名前空間>/<画面のパス>`の`mountEndUserScreenPage`、画面（iframeの中）の側の`connectEndUserScreen`、画面の中の実行`screenRuntime`と部品`screenKit`（サーバーが描いた本文のHTMLの要素`bodyOf`を含む。ブラウザ） |
| `@tunasand/sdk/app/screen` | ホスティングするアプリの画面（remote DOM）の画面のコード。入口`startRemoteScreens`、橋渡し`useBridge`、読みと書き込み（`useApiRead`、`useApiReads`、`useApiFetch`、`useApiWrite`、`useRead`、`useDisplayNames`、`useCan`、`readsStatusOf`）、一覧のページと送り（`ListPage`、`listPagingOf`。`/api`と同じもの）、公開の部品（ワークスペースが本体の部品で描く。HTMLの要素と`style`は描かれない）（React、ブラウザ） |
| `@tunasand/sdk/app/bridge` | 外の画面（ワークスペースのiframeの中）からワークスペースとやりとりする橋渡しのSDK。ワークスペースと同じ約束の依頼と知らせの型（`BridgeRequests`、`BridgeResults`、`BridgeEvents`）、上限、メッセージの判定、スロット`EmbedSlot`、ホスティングする画面の部品の表`REMOTE_COMPONENTS`と運びの形`REMOTE_FORMATS`、カスタム要素の名前`remoteElementOf`、木の上限と検査`remoteTreeProblem`（DOMを読み込まないので、描く側のサーバーとテストでも読める） |
| `@tunasand/sdk/app/integrations` | 外部関数・Webhookが受け取る本文の型と署名の検証、外の画面の文脈 |
| `@tunasand/sdk/app/build` | ビルドの出力の場所`tunasand-build.json`の形（`tunasand build`と枠組みのアダプターが書き、成果物を作る段が読む）と、サイトのページのパスの正規の形（区間を復号した形、`sitePathOf`） |
| `@tunasand/sdk/app/artifact` | ビルドの出力を検査して公開する成果物にする`buildArtifact`と、索引のダイジェスト`siteDigestOf`（Node。枠組みのアダプターとその試験が使う） |
| `@tunasand/sdk/app/screen-test` | `tunasand build`の`dist/`の画面を、画面のホストと同じ文書とCSPでブラウザーに開いて確かめる`screenProblems`（Node。ブラウザーは`playwright-core`をアプリの試験が起こす） |
| `@tunasand/sdk/app/server-test` | サーバーの処理の試験の部品。本物の口と同じ型のメモリの口（`memoryRecords<AppCollections>`、`memoryState`、`memoryNotify`、`memoryEvents`、`memoryFiles`）と、`create`の引数を組む`serverTestContext`、経路の処理を宣言の名前で呼ぶ`serverTestRoutes`と`serverTestDeliveryRoutes`、口に渡す`testScope`、サーバーを配る入口と同じ変換で偽の公開のAPIの上で呼ぶ`serverTestCode` |
| `@tunasand/sdk/app/eslint` | アプリのESLintの設定`tunasandApp`（公開のSDKの入口だけを読む、画面の束にzodを入れない、APIの経路を文字で書かない） |
| `@tunasand/sdk/app/tsconfig.json` | アプリのTypeScriptの設定（`extends`で読む） |
| `@tunasand/sdk/site/dev` | 導入先のサイトを手元で開発・テストするときの配信API（Node） |
| `@tunasand/sdk/skill` | スキルの形`SkillContent`と検査（`skillContentProblems`、`skillWarnings`）、入口のファイル`SKILL_ENTRY`と上限 |
| `@tunasand/sdk/site/delivery` | 公開のAPI `/v0`の配信の取得（一覧の絞り込み・`/bundle`・ETag・GraphQL）、画像のURLの変換`withImageParams`、本文のHTML`richTextToHtml`、本文の値の形の判定`isBody`。ルートは基点からの相対パス、レコードのルートは`recordsPath`、1件だけのコレクションの値のルートは`valuesPath` |
| `@tunasand/sdk/api` | 公開のAPIの操作ごとの関数と型（`openapi/workspace.json`の`/v0`の操作から生成。名前は操作のID、例`listCollectionRecords`）、接続から生成の関数に渡すクライアントを作る`createApiClient`、線の上の名前と値、一覧のページ`ListPage`とカーソルの送り（`LIST_START`、`listCursorOf`、`listPagingOf`）。失敗は`DataApiError` |
| `@tunasand/sdk/decimal` | 10進の小数の値と計算 |
| `@tunasand/sdk/tax` | 金額の値と税の計算（`Money`、通貨と国、`documentTax`、`withholdingTax`、`consumerPriceOf`）。`@tunasand/spec`の`./tax`をそのまま出す |
| `@tunasand/sdk/brand` | 製品の表示の名前`BRAND_NAME`、ロゴの形`BRAND_MARK`と`BRAND_WORDMARK` |
| `@tunasand/sdk/brand/palette.css` | 製品の原色のCSS変数（`--brand-*`） |
| `@tunasand/sdk/catalog` | Tunasandの人に見せる名前と文言のカタログ`CATALOGS`（操作、操作の履歴、スキルと作業、運営者の経路、設定の領域と管理の権限、イベントとWebhookの購読、画面、通知、申請、外部関数の時点、APIのエラーの文、検査の問題の文）と`catalogText`、エラーと問題の画面の文`errorLabel`、`errorTitle`、`issueLabel`、`problemLabel`、`mergeMessages`、エラーのコードの型`ErrorCode`と再試行できるコード`RETRYABLE_ERRORS`、本文の上限`FILE_SIZE_MAX`と`JSON_BODY_MAX` |
| `@tunasand/sdk/workspace` | ワークスペースの画面のパス（`workspaceRecordPath`、`workspaceDataPath`、`workspacePagePath`、`workspaceChannelPath`、`workspaceImportPath`、`workspaceApprovalPath`）と、レコードを持つアプリのページ`recordPagesOf` |
| `@tunasand/sdk/templates` | プロジェクトのテンプレート（パッケージ）の文書の読み。足りないアプリの引き当て`templateAppOf`（発行者の今の短い名前で引く）、当てる計画に使う`resolvedSuites`と`resolvedTemplateCollection`、確認の画面のパス`packageConfirmPath`。文書は`GET /v0/templates`が返す |
| `@tunasand/sdk/reports` | 集計の表とグラフの値の形。定義から集計の読み取り`summarizeRecords`の`body`を作る`summaryRequestOf` |
| `@tunasand/sdk/login` | `tunasand login`の資格（CLIの接続、設定のディレクトリは`TUNASAND_CONFIG_DIR`）で、プロジェクトの公開のAPIのアクセストークンを得る関数`loginProjectTokens`（Node） |

日付と時刻は`Temporal`（実行の環境にない所は`temporal-polyfill`）、数と金額と日付の表示は`Intl`、文言の表はICU MessageFormat（書式はintl-messageformat、差し込みの型はuse-intl）で受ける。金額と税の計算は`@tunasand/sdk/tax`で受ける。

配信のファイルの型は`DeliveredFile`、表示の素材は`Media`（`@tunasand/sdk/site/delivery`）。

署名と検証、トレースの仕組みはtoolkit（`@ryusenkei/web`、`@ryusenkei/core`）を直接importする。SDKはヘッダーの名前だけを持つ。

## サイトのトークン（0.13.0から）

```ts
import { tokenBuckets } from '@tunasand/sdk/site/resources';

const grant = await tokenBuckets().take('contact', { per_second: 1 / 60, burst: 3 }, 0, { scope: 'client' });
if (grant.state === 'denied') return new Response('too_many_requests', { status: 429, headers: { 'retry-after': String(Math.ceil(grant.retry_ms / 1000)) } });
```

- `scope`は区画の範囲。`site`（既定）はサイトの全体で1つ、`client`は接続元ごとに数える。`pause`にも同じ`scope`を渡す
- 接続元はTunasandが本番のリクエストから解決する。サイトのコードには接続元のIPと区画の鍵を渡さない
- プレビュー、起動の確認、イベント、定期の処理の`client`は、すべて1つの共通の区画で数える

## 接続（0.11.0から）

- 公開のAPIの基点: `https://<プロジェクトのID>--api.tunasand.app/v0`。サンドボックスのプロジェクトも、そのプロジェクトのIDで同じ形にする
- ルート: SDKの接続`Delivery`は基点からの相対パスとクエリ（`/collections`、`/bundle`、`/changes`、`recordsPath('post')`→`/collections/post/records`、1件だけのコレクションは`valuesPath('site')`→`/collections/site/values`）を受け取り、接続の側が基点を前に付ける
- バインディング（Cloudflare Workers）: `services: [{ "binding": "API", "service": "<API のサーバーの Worker>", "entrypoint": "Delivery" }]`。URLは公開のAPIと同じ形で、プロジェクトはホスト名から決まる
- 手元の開発（`@tunasand/sdk/site/dev`）: `relayDelivery({ base, apiKey })`は基点`base`へ中継する。`serveDelivery`は受けたパスを基点からのパスとして扱い、戻り値の`origin`を手元のサイトの基点にする
- CLI（`tunasand site`、`tunasand graphql`）: 環境変数`TUNASAND_DELIVERY_URL`に基点を指定する
- 鍵: プロジェクトのワークスペースの「設定 → 連携」で発行したAPIの鍵
- 鍵の権限: 鍵ごとに対象（コレクションのID、すべてのコレクションの`*`、エンドユーザーのAPIの`@end_users`）の段階`access`（`none`、`read`、`write`）と属性を選ぶ。`write`は`read`に加えて作成、更新、公開、削除を許す。読み取りの属性は`drafts`（公開中以外の版）と`entitled`（エンドユーザーだけの項目）で、`read`以上だけに付く。`submit`（フォームの送信）は段階と別に付く。権限のないコレクションのルートは403（`code: "api_key_forbidden"`）
  - `/collections`はどれかのコレクション、`/changes`とアプリのルートはすべてのコレクションの読み取りが要る。`fields`で展開する参照先のコレクションと、`/bundle`の各`path`も判定する
- 読むバージョン（0.9.0から）: クエリ`perspective=latest`（公開していない編集を含む最新のバージョン）、1件のルートの`revision=<変更の履歴のID>`、`at=<今以後の日時>`（その時刻に公開中になるバージョン）。なしは公開中のバージョン
  - 公開中以外のバージョンは未公開の読み取りの権限が要る。持てる認証情報は、未公開の読み取りを許したAPIの鍵、読み取りのトークン（`tns_ps_`）、サーバーのプレビューの転送のチケット（`tns_pt_`）。どれも`Authorization: Bearer`に載せる
  - 読み取りのトークンは「設定 → 配信」で範囲のコレクションと期限（最長90日）を選んで発行し、値は発行のときだけ表示される。サンドボックスのプロジェクトで静的にビルドするサイトなどに使う
  - 認証情報のないservice bindingのルートは401（`read_token_required`）、無効か期限切れの認証情報は401（`invalid_read_token`）
- 1件の形: `{ _id, _slug, ...項目, _created_at, _updated_at, _published_at }`。`_`で始まるキーはシステムの値で、`_published_at`は公開の管理があるコレクションだけ（0.25.0から。それまでは`_meta`の入れ子）
- 一覧: 本文の種類の項目を含めない、本文は1件の取得か`/bundle`で
- 契約のバージョン: パス`/v0`。バージョンはヘッダーで返さない。バージョンは上げず、変更はv1のまま置き換える（v2は作らない）
- 名前: JSONの項目・クエリの引数・エラーのコード・イベントの名前はsnake_case、パスの複数語はハイフン
- エラーの本文: RFC 9457の`application/problem+json`で`{ type, title, status, detail, code, request_id, params?, issues? }`（0.10.0から）。`type`は`https://tunasand.jp/errors/<code>`、`detail`は英語の文で、画面の文は`code`と`params`から`@tunasand/sdk/catalog`の`errorLabel`で引く。`issues`の各項目は`{ path, code, message, params?, severity }`（型`Issue`）、`request_id`はヘッダー`x-request-id`と同じ相関のIDで、問い合わせのときに添える。SDKの`DeliveryError`は`code`・`params`・`issues`・`requestId`を持つ
  - 権限が足りない: 403 `forbidden`の`params.required`（`{ operation, roles?, capability? }`）に足りないもの。所属していない・見えない対象は404の`not_found`（存在を漏らさない）

```ts
import { createDeliveryClient, recordsPath } from '@tunasand/sdk/site/delivery';

const base = 'https://<プロジェクトのID>--api.tunasand.app/v0';
const client = createDeliveryClient((path, init) =>
  env.API.fetch(`${base}${path}`, { ...init, headers: { ...init?.headers, authorization: `Bearer ${env.TUNASAND_API_KEY}` } }),
);
const posts = await client.page(recordsPath('post'), { limit: 10 });
```

## 取得の失敗の扱い

- SDKの取得は、失敗を`DeliveryError`の例外にする（`find`の404だけは`undefined`）。例外にする前に、構造化ログ`tunasand_delivery_failed`（`call`、`status`、`code`、`requestId`）を1行書く。本文の値は書かない
- `cachedDelivery`が保持した値で返したときは`tunasand_delivery_stale`、一部の経路が失敗した一式は`tunasand_delivery_partial`を書く
- ログは`@ryusenkei/core`の1行のJSONで、Workersのログは項目に分けて保存する。ログの行に相関の項目を足すときは`@ryusenkei/core`の`setLogContext`を使う
- サイトのコードは、取得の失敗を空の一覧や空のページにして状態200で返さない。例外をそのまま投げて5xxにするか、失敗を示すページを5xxで返す。最後に成功した値を見せたいときは、`cachedDelivery`かホスティングの`stale-if-error`を使う（どちらも失敗をログか応答のヘッダーに残す）
- ないことがある1件は`find`で取り、`undefined`を見て表示を省く。4xxと5xxを`catch`で握りつぶさない（4xxはクエリの誤りや契約の変更で、直すまで毎回失敗する）
- Tunasandの運営者は、配信APIのエンドポイントごとの4xxと5xxの率を監視する。サイトが失敗を隠しても、配信APIの側では失敗として数える

```ts
import { recordsPath, valuesPath } from '@tunasand/sdk/site/delivery';

// 失敗はそのまま投げる（サイトの応答は5xx。SDKはログを書き済み）
const columns = await client.page(recordsPath('column'), { limit: 20 });
// ないことがある1件: 404 だけが undefined、ほかの失敗は例外
const notice = await client.find(recordsPath('notice', 'top'));
// 1件だけのコレクションの値
const site = await client.get(valuesPath('site'));
```

## 読み取りの文法（0.14.0から）

コレクションの一覧`GET <基点>/collections/<コレクション>/records`のクエリの契約。仕様は先に一度に決め、Tunasandはインデックスの効く範囲から実装する。仕様にあって未実装の書き方は400（`code: "invalid_input"`、`issues`の`code`に未実装の理由`delivery_*_planned`）を返す。

```
filter[title][contains]=GPU
filter[_published_at][gte]=2026-01-01
filter[sources.url][begins]=https://example.com        # まとまりの中の項目
filter[_or][0][kind][eq]=interview&filter[_or][1][topics][in]=sns&filter[_or][1][topics][in]=culture
ids=a&ids=b&ids=c
fields=_id,title,writers.name                            # 参照の先の項目を書くと、その参照を展開
fields=*,writers.*
order=-_published_at
limit=20&cursor=…
limit=20&offset=40                                       # レスポンスに total
```

| 書き方 | 意味 | 実装 |
| --- | --- | --- |
| `filter[key]=v`、`filter[key][eq]=v` | 一致。複数の値の項目は値を含むレコード | 済み |
| `filter[key][ne]=v` | 不一致。値なしのレコードを含む | 済み（単数の項目） |
| `filter[key][in]=a&filter[key][in]=b` | いずれかに一致（パラメーターの繰り返し） | 済み |
| `filter[key][nin]=a&filter[key][nin]=b` | どれにも一致しない | 未実装 |
| `filter[key][gte]=v`、`filter[key][lte]=v` | 範囲（両端を含む） | 済み |
| `filter[key][gt]=v`、`filter[key][lt]=v` | 範囲（両端を含まない） | 未実装 |
| `filter[key][begins]=v` | 前方一致（大文字と小文字を区別） | 済み（単数の文字） |
| `filter[key][contains]=v` | 部分一致 | 未実装 |
| `filter[key][exists]=true` | 値あり（`false`は値なし。NULLの有無だけで、空の文字は値あり） | 済み（単数の項目） |
| `filter[or][i][…]`、`filter[and][i][…]`、`filter[not][i][…]` | 条件の入れ子 | 未実装 |
| `filter[group.key][…]` | まとまりの中の項目 | 未実装 |
| `ids=a&ids=b` | レコードのidかスラッグのいずれか（パラメーターの繰り返しで100個まで、見つからないスラッグは一致しない）。順は`order`の順 | 済み |
| `fields=…` | 返す項目の選択と参照の展開（下記） | 済み（展開は深さ1） |
| `order=-a` | 並べ替え（キーは1つ、先頭の`-`で降順、最後に`id`を自動で追加）。キーはインデックスのある項目と仕組みの列（`published_at`、`created_at`、`updated_at`）だけ | 済み |
| `limit`・`cursor` | ページ送り。レスポンスは指定がなくても`{ data, next_cursor }`（`limit`の既定は50、最大100） | 済み |
| `offset` | 番号のページ送り。レスポンスに`total` | 未実装 |

項目の種類ごとに実装済みの演算は次のとおり。非公開の項目とエンドユーザーだけの項目は使えない。

| 項目の種類 | 演算 |
| --- | --- |
| 文字（単数） | `eq`・`ne`・`in`・`begins`・`exists` |
| 選択肢・参照（単数） | `eq`・`ne`・`in`・`exists` |
| 選択肢・参照（複数） | `eq`・`in` |
| チェックボックス | `eq`（`true`・`false`） |
| 数値・日付 | `eq`・`ne`・`gte`・`lte`・`exists` |
| 日時 | `gte`・`lte`・`exists` |
| `_published_at`・`_created_at`・`_updated_at` | `gte`・`lte` |

- 暗号化した項目（機密度confidentialのコレクションの個人情報の項目）: 単数の文字の値の`eq`・`in`だけを使える。ほかの演算と並べ替えは400
- システムの値と論理の演算: `_`で始まる名前（`_id`、`_published_at`、`_or`・`_and`・`_not`）。項目のkeyは英小文字で始まるため重ならない
- 選択と展開: `fields`の中の点で参照を展開する。深さの上限は3で、Tunasandの実装は深さ1。参照の値は参照先の`{ _id, _slug }`、展開した参照は`{ _id, _slug, …項目 }`で、参照の先が非公開か削除済みなら、単数は`null`、複数は要素を除く
  - 選択した項目とシステムの値（`_id`、`_slug`、`_created_at`など）だけを返す。`*`はすべての項目とシステムの値
  - 展開した参照は`_id`と`_slug`を常に返し、本文の種類の項目とほかのシステムの値は含めない。一覧で本文の種類の項目を選ぶと400
- Tunasandが実装しない範囲: 部分一致・まとまりと複数の値の項目の条件・`total`・`or`の入れ子・深い展開は、DBで重く、クエリの多様さでキャッシュも効かない。重い検索や集計は、導入先が変更の一覧で自分の側にコピーして行う

SDKの`client.page`は、一覧の指定（`limit`、`cursor`、`order`、`ids`、`fields`、`filter`。絞り込みの型は`ListFilter`）をこのクエリにする。`client.find`と`client.get`はクエリの組（`fields`はコンマで区切った文字）を受ける。返す1件の型は、`tunasand types`の生成の`ContentTypes`から渡す（`fields`の選択と展開は型に表さないので、選んだ項目は`Pick`で絞る）。

```ts
import { createDeliveryClient, recordsPath } from '@tunasand/sdk/site/delivery';
import type { ContentTypes } from './content-types.ts';

const part = await client.page(recordsPath('parts'), { limit: 1, filter: { gtin: '4901234567894' } });
const fields = ['title', 'writers.name', 'series.*'] as const;
type Card = Pick<ContentTypes['post'], '_id' | '_slug' | 'title' | 'writers' | 'series'>;
const cards = await client.page<Card>(recordsPath('post'), { limit: 20, fields, filter: { title: { begins: 'GPU' } } });
const one = await client.find<Card>(recordsPath('post', 'p1'), { fields: fields.join(',') });
```

## 変更の一覧（0.16.0から）

`GET <基点>/changes?since=<cursor>&limit=N`は、コレクションをまたいだレコードの変更を順に返す。検索や静的なビルドのために導入先が自分の側へコピーするときの土台で、Webhookの取りこぼし（再送は約55時間半で止まる）もここで回収する。

```json
{ "data": [{ "collection": { "id": "<UUID>", "slug": "post" }, "id": "<UUID>", "slug": "p1", "change": "upsert", "event": "published", "at": "2026-11-12T00:00:00.000Z" }], "next_cursor": "…", "has_more": false }
```

- `collection`はコレクションのidとスラッグ（消したコレクションのスラッグは`null`）、`id`・`slug`はレコードのidと記録の時点のスラッグ。手元のコピーは`id`で突き合わせる（スラッグは変えられ、旧いスラッグを別のレコードが使える）
- `previous_slug`はスラッグを変えた記録だけに付く変更の前のスラッグ。サイトの旧いURLの転送に使う（配信APIは旧いスラッグを404で返す）
- `since`なしは初回の全件の取得。公開中の全行を`event: "snapshot"`で返し、終わったら記録の続きに移る
- `change`は取得した時点の状態。`upsert`のレコードは配信APIで取り直し、`delete`のレコードは手元から消す。同じレコードが何度も現れるので、レコードごとに最後の状態で上書きする
- `event`は記録のイベント（`created`・`updated`・`deleted`・`published`・`unpublished`）。予約の公開は、予約が当たった時刻に`published`で現れる
- `next_cursor`は変更がなくても返る。保存して次回の`since`に渡す。`has_more`が`true`ならすぐに続きを読む
- `limit`は1〜1000（既定は100）
- 記録は30日で消える。それより古い`since`は410（`code: "cursor_expired"`）を返すので、`since`なしで取り直す
- 公開の管理があるコレクションの下書きのレコードの作成、編集、削除と、ファイルは記録しない。下書きは公開したときに`published`で現れる

`readChanges`は`has_more`が`false`になるまで読み、ページごとに`apply`を呼んで次回の`since`を返す。

```ts
import { createDeliveryClient, DeliveryError, readChanges } from '@tunasand/sdk/site/delivery';

try {
  since = await readChanges(client, since, async ({ changes }) => {
    for (const c of changes) c.change === 'upsert' ? await upsert(c.collection.slug!, c.id) : await remove(c.id);
  });
} catch (e) {
  if (e instanceof DeliveryError && e.status === 410) since = null; // 次回は全件から
  else throw e;
}
```

## スキーマの取得（0.19.0から）

スキーマの正本はTunasand。サイトは`schema.json`のコピーを置かず、次の3つに分ける。

| 値 | 置き場所 | 取り方 |
| --- | --- | --- |
| コードが前提にする形（コレクションのid、項目のkeyと種類、複数か、選択肢の値） | リポに置く生成のファイル | `tunasand types`で生成し、`--check`でずれを止める |
| 編集で変わる値（表示名、文字数の上限） | 置かない | 実行時に`GET <基点>/collections`を読み、`optionLabels`・`limitOf`（`@tunasand/sdk/site/delivery`）に渡す |
| ページのパス | 置かない | レコードの`_path`と`_public_path`（Tunasandがコレクションの定義から作る）。それを持たない値（参照、選んだ項目）は`pagePath`・`publicRecordPathOf`で同じページの宣言から作る |
| 本文の設定と部品の定義 | 置かない | Tunasandが保存のときに検査する。知らない部品は描画しない |

```sh
# 生成（資格は tunasand login と project use。CI は TUNASAND_WORKSPACE_URL と TUNASAND_ACCOUNT_TOKEN）
npx tunasand types --out src/content-types.ts
# project use によらずプロジェクトを指定する（ID かホスト。login の資格だけ）
npx tunasand types --out src/content-types.ts --project <プロジェクトの ID>
# ずれの検査（CI と pre-push。ワークスペースで項目を足すと失敗し、生成し直してコミットする）
npx tunasand types --out src/content-types.ts --check
```

- 元: `GET /v0/schema`（`get_schema`）の`resolved_collections`の`delivered_values_schema`（配信の値のJSON Schema。配信しないコレクションは`null`で、型を作らない）。`json-schema-to-typescript`で型にする
- 生成のファイル: コレクションごとに`export interface <PascalCase のコレクションのスラッグ>`、コレクションの`$defs`の部品、全体の対応`ContentTypes`（キーはスラッグ）、スラッグの一覧`COLLECTION_SLUGS`。同じ名前の部品がコレクションによって違えば`conflicting_definition`で失敗する。表示名・上限・配信しない項目は含めないので、ワークスペースでの表示名の変更ではずれにならない
- 整形の対象から外す（`--check`は文字の一致で比べる。改行のCRLFは同じとみなす）
- 終了の状態（0.20.0から、`TYPES_EXIT_CODES`）: 成功は`0`、ずれは`1`、引数と資格の不足やTunasandの拒否（4xx）、応答の形の誤りは`2`、Tunasandに届かない（接続の失敗、5xx）ときは`3`。Tunasandが止まったときに検査を省くなら、`3`だけを通す
- MCPの`get_schema`も同じ文を返す（`format: "typescript"`）。ワークスペースの「設定 → データ」の型定義のエクスポートも同じ文

## GraphQLのエンドポイント

配信のAPIは、読み取りだけのGraphQLのエンドポイント`/v0/graphql`を持つ。

- フィールドの名前: RESTと同じキー。`-`を含むキーは`-`を`_`に置き換えた名前（`lab-note`は`lab_note`）、ほかのキーと重なる場合は`_2`から番号を付ける
- リクエスト: GraphQL over HTTPの`GET`（`query`、`variables`はJSONの文字列、`operationName`）か、同じ項目のJSONの本文の`POST`。読むバージョンの選択（`perspective`、`at`）はURLのクエリ
  - `GET`はRESTの配信と同じ条件でキャッシュの対象とし、`POST`はキャッシュの対象としない
  - サンドボックスでないプロジェクトは、実行しているサイトのコードの索引に含めた永続化クエリの`documentId`（`sha256:`に続くドキュメントのSHA-256）だけを受け付ける。`query`は400（`graphql_document_required`）、索引にないIDは404（`graphql_document_not_found`）、スキーマの変更で無効になったものは422（`graphql_document_invalid`）
  - サンドボックスのプロジェクトは、任意のクエリとintrospectionを受け付ける
  - 永続化クエリを環境へ登録、削除するAPIはない（0.49.0で`POST /v0/graphql/documents:register`と`DELETE /v0/graphql/documents/{digest}`をなくした）。一覧は`GET /v0/graphql/documents`（権限`manage:graphql_documents`）
- SDKの取得（0.13.0から）: `client.graphql(document, variables)`。`document`はGraphQL Code Generatorのclient presetが生成した型付きのドキュメントで、結果の型はドキュメントから決まる。変数のJSONはキーの順に並べて送る。`data`のない4xxと5xxは`DeliveryError`（`code`はエラーの`extensions.code`）。`/bundle`の`path`は`graphqlPath(document, variables)`
- 型の生成（0.13.0から）: client presetの`presetConfig`に`persistedDocuments: { hashAlgorithm: 'sha256' }`を指定し、出力の`persisted-documents.json`をサイトの成果物の索引に含める
  - `tunasand graphql schema --out schema.graphql [--check]`: SDLを書く（client presetの`schema`に渡す）。APIキーは`TUNASAND_API_KEY`、基点は`TUNASAND_DELIVERY_URL`
  - ホスティングのサイトは、`tunasand site build --graphql-documents <ファイル>`で成果物の索引に含める。Tunasandが切り替えの前に検証と見積もりをし、拒否したら切り替えない

```ts
// codegen.ts
const config: CodegenConfig = {
  schema: 'schema.graphql',
  documents: ['src/**/*.ts'],
  generates: { './src/gql/': { preset: 'client', config: { documentMode: 'string' }, presetConfig: { persistedDocuments: { hashAlgorithm: 'sha256' } } } },
};

// サイトのコード
const PostQuery = graphql(`query Post($id: ID!) { post(id: $id) { title } }`);
const { data } = await client.graphql(PostQuery, { id: 'p1' });
```
- 認証、APIキーの判定、エンドユーザーの範囲、レート制限はRESTの配信と同じ。APIキーの範囲の外のコレクションのフィールドは、エラー（`api_key_forbidden`）と`null`になる
- レスポンス: すべて`application/graphql-response+json`。エラーの`extensions`は、problem+jsonと同じ`code`、`request_id`、`params`、`issues`
  - 認証などの失敗と、検証、変数、コストの見積もりの誤りは、`errors`だけの4xxか5xx
  - 実行のエラーは`data`と`errors`の200。読み取りの失敗を含むレスポンスは`tunasand-partial`を付ける
- コスト: `extensions.cost`に見積もりのレコードの数（`estimated_records`）と、SQLクエリの数、DBが返した行の数、DBの時間を返す。上限は`GRAPHQL_LIMITS`
  - 見積もりは、一覧の`limit`（変数は最大の100、省略は50）と複数の参照の件数の上限（フィールドの`max_items`、宣言がなければ100）を入れ子ごとに掛ける。上限を超えるクエリは400（`graphql_cost_exceeded`）
  - リッチテキストは、1件の取得と1件だけのコレクションでだけ選択できる

## ログインとプロジェクト（0.23.0から）

CLI `tunasand login`は、ブラウザーのコンソールで「許可する」を押すと、CLIの資格を保存する。CLIはログインした人の権限で動き、MCPの接続と同じ操作を除く。秘密値の入力と手元への鍵の発行は、値がAIの文脈を通らないため、CLIでは行える。

```sh
# ログイン（--console は送り先のコンソール、--no-browser は URL を出すだけ）
npx tunasand login
# 組織とプロジェクト（作ったプロジェクトと use で選んだプロジェクトが、以後の命令の送り先）
npx tunasand org list
npx tunasand org create --name <名前> --slug <スラッグ>
npx tunasand project create --org <組織の ID かスラッグ> --slug <スラッグ> --name <名前>
npx tunasand project list
npx tunasand project use <プロジェクトの ID>
# 組織のアプリの登録簿（組織の owner だけ。鍵の置き換えはコンソールの画面で行う）
npx tunasand app list --org <組織の ID かスラッグ>
# --ui はホスティングするアプリの画面のコードのディレクトリ（入口は index.js。マニフェストと一緒に1つのバージョンで公開）
npx tunasand app register --org <組織の ID かスラッグ> [--app-name <短い名前>] [--ui <dir>] tunasand-app.json
# アプリの公開は「アプリの道具」の tunasand publish
# アプリの持ち主の秘密値（--app はアプリの ID か短い名前。値は .env か環境変数から読み、出力しない）
npx tunasand app secret list --org <組織の ID かスラッグ> --app <アプリ> [--env-file .env]
# 宣言に公開の値（public_value）のある秘密値は --public-value-from-env で組の公開の値も送る（Stripe の秘密鍵と公開可能キーなど）
npx tunasand app secret set --org <組織の ID かスラッグ> --app <アプリ> --name publisher:<キー> --mode <live|sandbox> --from-env <変数> [--public-value-from-env <変数>] [--env-file .env]
npx tunasand app secret set --org <組織の ID かスラッグ> --app <アプリ> --name connection:<接続の種類> --client-id-from-env <変数> --client-secret-from-env <変数> [--env-file .env]
npx tunasand app secret delete --org <組織の ID かスラッグ> --app <アプリ> --name <名前> [--mode <モード>]
npx tunasand whoami
npx tunasand logout
```

- 資格はOSの資格の保存に置く。WindowsはDPAPIで暗号化したファイル、macOSはキーチェーン、LinuxはSecret Service（`secret-tool`）とし、ない環境だけホームのファイル（権限600）に置く。値は標準出力に出さない
- マニフェスト（`tunasand-app.json`）の先頭に`"$schema": "./node_modules/@tunasand/spec/schemas/tunasand-app.schema.json"`を書くと、エディターが項目の補完と検査をする。スキーマは契約のマニフェストの型から生成する。`app register`と`publish`は、読んだマニフェストから`$schema`を外してから使う
- 取り消しは`tunasand logout`か、ワークスペースのつないだAIの一覧（Tunasand CLI）で行う。取り消すと、すべてのプロジェクトで次の要求から拒否される
- `api-key`、`secret`、`site`、`graphql`、`import`、`api`は、環境変数の資格（`TUNASAND_ACCOUNT_TOKEN`、アプリのアカウント）がなければ`tunasand login`の資格を使う。CIなど人のいない環境は環境変数の資格を使う
- `app secret`の`set`と`delete`は、`tunasand login`の本人の確認から10分の間だけ通る。過ぎたら`reauth_required`を出すので、`tunasand login`をし直す。`list`は名前、モード、状態、クライアントのID、末尾の4字、更新の日時を出し、`--env-file`を渡すと末尾が同じ`.env`のキーを`local:`に並べる。登録の反映は最大1分かかる
- 終了の状態（`LOGIN_EXIT_CODES`）: 成功は`0`、未ログインと引数の不足は`1`、拒否は`2`

## アプリの道具

アプリのテンプレート（1つのアプリの1つのリポ）を複製して作る。命令はどれも1つのアプリ（`--dir`、既定は今のディレクトリ）を対象とし、複数のアプリは`pnpm -r`で流す。

```sh
# 実行の入口（src/hosted.ts、なければ src/server/index.ts の既定のエクスポートのサーバーから作る既定の入口）と src/screens.tsx を束ね、dist/ を作り直す
npx tunasand build [--dir <アプリ>] [--env-dir <dir>]
# コレクションのあるアプリ: src/index.ts の app のマニフェストのコレクションの型を src/collections.ts に書く（build は要らない。--check はずれの検査）
npx tunasand types --app [--dir <アプリ>] [--org <組織>] [--out <ファイル>] [--check]
# dist/ のマニフェストを JSON Schema に当て、画面の束とコードの束の読み込みを確かめる（--manifest はそのファイルだけ）
npx tunasand check [--dir <アプリ>] [--manifest <tunasand-app.json>]
# dist/ を1つのバージョンで公開する。アプリは --app（ID か短い名前）か dist/app.json の名前で引き、なければ登録してから公開する
npx tunasand publish [--org <組織>] [--app <ID か短い名前>] [--dir <アプリ>] [--json]
# 複数のアプリ（アプリのリポ）
pnpm -r --no-bail exec tunasand publish --json
# テンプレート（template.json のあるディレクトリ）: check は文書の形だけを確かめ、publish は組織のテンプレートとして文書を公開する
npx tunasand check [--dir <テンプレート>]
npx tunasand publish [--org <組織>] [--dir <テンプレート>] [--json]
# ポート（port.json のあるディレクトリ）: check は文書の形だけを確かめ、publish は組織のポートとして文書を公開する
npx tunasand check [--dir <ポート>]
npx tunasand publish [--org <組織>] [--dir <ポート>] [--json]
```

- 実行の入口（0.63.0から）: `build`は、`src/hosted.ts`がなければ`src/server/index.ts`の既定のエクスポート（`AppServer<typeof app>`）を`appServerCode`で変換し、その`app`を出す入口を作って束ねる。`src/hosted.ts`（既定のエクスポートがコード、`app`が`src/index.ts`の`app`）があればそれを入口にする。どちらもなければ`app_entry_missing`で止まる
- `dist/`は`tunasand-app.json`（登録の形のマニフェスト）、`app.json`（短い名前）、`build/`（コードの束と`tunasand-build.json`）、`artifact/`（サーバーの側の成果物）、`ui/`（画面のコード`index.js`。マニフェストに画面のコードで描く画面があるときだけ）とする
- `build`と`check`はネットワークとTunasandの資格を使わない（`check`は`dist/build/server/index.js`を読み込む）
- コレクションの型: `tunasand types --app`は、`build`と同じ手順（esbuildで束ねて`app`を読み、`manifestDocumentOf`で登録の形にする）で`src/index.ts`の`app`の宣言から作ったマニフェストをコンソールの`check_organization_app_manifests`（`POST /v0/organizations/{organization}/app-manifests:check`）で検査し、コレクションの`name`ごとの`record_values_schema`（保存したレコードの値のJSON Schema。計算の項目とシステムの値`_id`、`_path`などを含む）から`json-schema-to-typescript`で型を書く（既定は`src/collections.ts`、`--out`で変える）。中身はコレクションごとの`export interface <PascalCase の name>`、全体の対応`AppCollections`（キーは`name`）、名前の一覧`COLLECTION_NAMES`。定義を`defineApp<AppCollections>()({ … })`で作ると、`records`の口の読み取り（`get`、`getMany`、`list`、`query`、`find`）は`AppCollections`にある名前のレコードを`AppCollections[K]`で、ほかの名前とコレクションのIDを`AppRecord`で返す。どちらのレコードも`conditionOf(collection, record)`で書き込みの条件（読んだ時点の`_version`と`_transition_id`）にできる。出力はコミットし、マニフェストのコレクションを変えたら生成し直す（`--check`は文字の一致で比べ、終了の状態は`TYPES_EXIT_CODES`）。束ねるのは`src/index.ts`から読み込むモジュールだけで、サーバーと画面のコード（`src/hosted.ts`ほか）は読まない。`dist/`と`build`の成功は要らないので、型がまだなくて`build`が通らないアプリや、サーバーのコードが消えた入口を読むアプリでも先に型を作れる。`src/index.ts`は`app`（`defineApp`が作る`AppDefinition`）を出し、`src/collections.ts`がない間は、そのファイルを`import type`でだけ読むこと（値を読むと束ねられない）。組織と資格は`publish`と同じ（`--org`か`TUNASAND_ORG`、`tunasand login`か`TUNASAND_PUBLISH_KEY`の組織の鍵）
- 画面の束はzodを含めない（含めば`ui_bundle_zod`で止まる）。画面の宣言と`src/screens.tsx`の有無が合わなければ止まる
- `publish`の組織は`--org`（IDかスラッグ）か`TUNASAND_ORG`。資格は`tunasand login`か、CIは`TUNASAND_PUBLISH_KEY`の秘密鍵のJWK（組織の公開鍵（ML-DSA-65）は登録と公開、アプリの公開の鍵はそのアプリの公開だけで`--app`はアプリのID）。鍵の資格の組織はIDで渡す
- `publish`の出力はバージョンのIDと、サイトのバージョンならプレビューのページのURLとする。`--json`は`id`、`name`、`version`、`published`、`published_at`、`previews`の1行のJSONを出す。最新と同じマニフェストとコードは公開せず、`published`が`false`
- テンプレート（0.72.0から）: `--dir`に`template.json`があるディレクトリはテンプレートとして扱い、`build`は要らない。`check`は文書をコンソールの`create_organization_template`（`POST /v0/organizations/{organization}/templates`）の本文の形に当て、合わない箇所を`<ファイル>: <箇所> (<理由>)`で出して拒む（`2`）。アプリが入れられるか、設定値、権限の対象、コレクションの参照は公開の経路が確かめ、合わなければ`invalid_input`と箇所を返す
- テンプレートの`publish`は、形を確かめてから文書をそのまま送る。版は文書の`version`で、作者が上げる。出力は`published: <ID> <slug> version <版>`で、最新と同じ文書は公開せず`unchanged:`とする。`--json`は`id`、`slug`、`version`、`published`の1行のJSONを出す。組織と資格はアプリと同じで、`TUNASAND_PUBLISH_KEY`は組織の公開の鍵だけを受ける（アプリの公開の鍵は`organization_key_required`）
- ポート（0.73.0から）: `--dir`に`port.json`があるディレクトリはポートとして扱い、`build`は要らない。`template.json`と`port.json`が両方あるディレクトリはテンプレートとして扱う。`check`は文書をコンソールの`create_organization_port`（`POST /v0/organizations/{organization}/ports`）の本文`PortDocument`の形に当て、合わない箇所を`<ファイル>: <箇所> (<理由>)`で出して拒む（`2`）。形は操作の`usage`（`dimensions`は4まで）と提供の`meters`を含む。同じメジャーの追加だけの規則、`usage`の参照の整合、IDの衝突は公開の経路が確かめ、合わなければ`invalid_input`と箇所を返す
- ポートの`publish`は、形を確かめてから文書をそのまま送る。IDは発行者が文書に決める。出力は`published: <ID> <slug> major <メジャー> revision <リビジョン>`で、最新と同じ文書は公開せず`unchanged:`とする。`--json`は`id`、`slug`、`major`、`revision`、`published`の1行のJSONを出す。組織と資格はテンプレートと同じで、アプリの公開の鍵は`organization_key_required`
- マニフェストの`requires`の`app`は、同じ組織のアプリの短い名前で書ける（登録簿がIDに置き換える）
- 設定は読むだけにする。`tsconfig.json`は`"extends": "@tunasand/sdk/app/tsconfig.json"`、`eslint.config.js`は`tunasandApp`（`@tunasand/sdk/app/eslint`）を`typescript-eslint`の構文の設定に広げる
- 画面の確かめは`screenProblems(browser, { dist, fixtures, paths, sources })`で、画面のコードで描く画面を新しいレコードと保存したレコードの文脈で開き、ボタンを押す。問題の行の配列を返す（空なら通る）
- 終了の状態（`APP_EXIT_CODES`）: 成功は`0`、引数とビルドの失敗は`1`、検査の拒否は`2`

### アプリの定義（0.57.0から）

マニフェストの宣言（経路、公開のAPIの経路、`schedules`、`checks`、`list_values`、`event_preview`、`publish_checks`ほか）は、`src/index.ts`の`app`に1回だけ書く。サーバーの部品は、宣言の名前のキーに結び付く処理だけを持つ。`tunasand types --app`と`build`は、同じ完全なマニフェスト（`app.manifest`）を読む。型は定義から流れ、処理は型引数と入力の手の解析を書かない。

```ts
// src/index.ts（zodを読むので、画面の束（src/screens.tsx）から読まない）
import { defineApp, NO_SETTINGS, PERSON } from '@tunasand/sdk/app/server';
import { z } from 'zod';
import type { AppCollections } from './collections.ts';

export const app = defineApp<AppCollections>()({
  key: 'notes',
  name: 'notes',
  settings: NO_SETTINGS,
  manifest: {
    manifest_version: 1,
    runtime: 'hosted',
    label: 'ノート',
    collections: [/* note ほか */],
    schedules: [{ name: 'notes-sweep', every: 'daily' }],
    checks: [{ collection: 'note', hook: 'save_check', on_error: 'block' }],
    publish_checks: ['notes.meta'],
  },
  routes: {
    list: { method: 'GET', path: '/notes', credentials: PERSON, summary: 'List notes.', request: { query: z.object({ ids: z.array(z.string()).max(100).optional(), limit: z.int().max(100).default(20) }) }, response: { status: 200 } },
    apply: { method: 'POST', path: '/notes/:id:apply', credentials: PERSON, effect: { external: [] }, summary: 'Apply a note.', request: { body: z.object({ kind: z.enum(['title', 'body']), reason: z.string().default('') }) }, response: { status: 200 } },
  },
  deliveryRoutes: { plans: { method: 'GET', path: '/plans', callers: ['end_user'], summary: 'List plans.', response: { status: 200 } } },
});

// src/server/index.ts（tunasand build が既定の入口で appServerCode に渡す。src/hosted.ts は書かない）
import type { AppServer } from '@tunasand/sdk/app/server';
import { app } from '../index.ts';
import { applyNote } from './apply.ts';

const server: AppServer<typeof app> = {
  app,
  create: (ctx) => ({
    routes: {
      list: async (request, { scope, query }) => Response.json(await listNotes(ctx, scope, query.ids, query.limit)), // query は { ids?: string[]; limit: number }
      apply: applyNote(ctx), // 別のモジュール
    },
    deliveryRoutes: { plans: listPlans },
    jobs: { 'notes-sweep': { label: '掃除', run: (scope) => sweep(ctx, scope) } },
    saveChecks: { note: ({ values }) => ({ values: { ...values, title: values.title?.trim() ?? null } }) }, // values は AppCollections の note の値
    publishChecks: { 'notes.meta': metaCheck },
  }),
};

export default server;

// src/server/apply.ts（別のモジュールの処理は、typeof app と名前から型を引く）
import { type AppPartOf, appPortResponse, type AppServerContext } from '@tunasand/sdk/app/server';
import type { app } from '../index.ts';

export const applyNote = (ctx: AppServerContext<typeof app>): AppPartOf<typeof app, 'routes', 'apply'> => async (request, { scope, params, body }) => {
  const note = await ctx.records.get(scope, 'note', params.id); // params は { id: string }、レコードは AppCollections の note
  if (!note.ok) return appPortResponse(request, note);
  return Response.json({ id: params.id, kind: body.kind }); // body は { kind: 'title' | 'body'; reason: string }
};
```

- `defineApp`はサーバーの`create`を呼ばずに完全な`manifest`を作る。`routes`と`delivery_routes`は`routes`と`deliveryRoutes`（名前→宣言）の並びで作り、名前は線に出ない。`manifest`に書かない`routes`と`delivery_routes`は、書くと型で止まる
- コレクションの型: `defineApp<AppCollections>()(…)`が`tunasand types --app`の`AppCollections`を定義に1回だけ結ぶ（`src/collections.ts`は`import type`で読む）。サーバーの部品の型（`records`の口、`saveChecks`、`on`の`record.saved`）は定義から引くので、部品と別のモジュールに型引数を書かない。型を結ばない定義は`defineApp(…)`
- 経路の入力: 宣言の`request`の`query`と`body`は zod で書く。SDKが処理の前に1か所で検査し、処理は`ctx.params`（パスの`:<名前>`の区間、`:<名前>:<操作>`は`<名前>`）、`ctx.query`、`ctx.body`で検査した値（`z.output`）を受ける。宣言のない入力は`undefined`。検査の誤りは処理を呼ばずに`invalid_input`の400（`issues`の`path`は`query.<名前>`か`body.<名前>`、壊れたJSONは`body`の`body_not_json`）。`query`の値は宣言のJSON Schemaの型で読む（`z.array`は繰り返しの値の並び、`z.int`と`z.number`は数、`z.boolean`は`true`と`false`、ほかは文字列）。本文を省けるのは zod の`optional`。公開のAPIの経路の`request`も同じ検査をする（マニフェストには載らない）。処理は`request`の本文も読める
- マニフェストだけから導く行: `list_values`の`route`と、`kind: 'route'`の指標の`route`は、`routes`に足す（`list_values`は人のログインの、指標は代理にも開くGET）。集計のコレクション（`kind: 'aggregate'`）は`schedules`に`aggregate-<名前>`（`every: 'frequent'`）を足す。Tunasandは種類`schedule`の名前`aggregate-<名前>`で直近（`recent`）、`@full:<名前>`で全体（`full`）の作り直しを呼ぶ
- サーバーの部品の結び付きは、すべて宣言の名前のキー: `routes`と`deliveryRoutes`は宣言の名前、`jobs`は`schedules`の`name`（`oneTime`の処理は`schedules`にない名前）、`aggregates`は集計のコレクションの名前、`saveChecks`は`checks`の`save_check`のコレクション、`rules`は`checks`の`publish_check`のコレクション（設定で選んだコレクションはIDのキー）、`publishChecks`は`publish_checks`のID、`recordListValues`は`list_values`の`key`、`indicators`は`route`の指標の名前、`sitePages`は`site_pages`の`path`（値はメソッドごとの処理、ないメソッドは405）、`inbound`は`inbound`の`name`、`preview`は`event_preview: true`。間隔は`schedules`の`every`で、`AppJob`に`frequent`はない
- 別のモジュールの部品の型: `AppPartOf<typeof app, '<部品>', '<名前>'>`（例: `AppPartOf<typeof app, 'routes', 'apply'>`、`AppPartOf<typeof app, 'saveChecks', 'note'>`）、`create`の引数は`AppServerContext<typeof app>`、部品の全体は`AppServerParts<typeof app>`、別に宣言するサーバーは`AppServer<typeof app>`
- 過不足の検査: `appServerCode`に渡す`create`の戻り値は、宣言の名前の処理がなくても、宣言にない名前の処理があっても型で止まる（`routes`と`deliveryRoutes`のキーが宣言に揃う）。`jobs`、`aggregates`、`saveChecks`、`rules`、`publishChecks`、`recordListValues`、`indicators`、`sitePages`、`preview`と、型を通らない組み立ては、`appServerCode`の呼び出し（モジュールの読み込み）で、既定の時間帯、設定値、空のスキーマで`create`を呼んで組み立て、`code_<種類>_unhandled: <名前>`（宣言に処理がない）、`code_<種類>_undeclared: <名前>`（処理に宣言がない）、`code_rule_unchecked: <コレクション>`（`checks`の宣言のない規則）の例外にする。`target`が名前。`build`はコードの束を読むのでこの例外で止まり、`check`も`dist/build/server/index.js`を読んで`app_server_unreadable`で拒む。`AppServer<typeof app>`で別に宣言したサーバーは、宣言の名前の処理がない組み立てだけを型で止める
- 照らすイベント（0.66.0から）: `events`の口の`holds`と`times`に渡す`AppHeldEvent`は、`type`ごとに`data`の形が分かれる（複数の種類の`AppEvent`も同じく分かれ、受けたイベントをそのまま渡せる）。覚えた起点のJSONは`heldEventOf(value)`で読み、種類、対象、人、種類ごとの`data`の形が合わなければ`null`。`data`は受けたイベントのまま覚える
- 保存の値の型: `saveChecks`のキーは`AppCollections`の名前で、`values`は`AppSavedValues`（レコードの型から`_`で始まるシステムの値を除いた項目の`Partial`）。答えの`values`は検査が変えた項目だけを返す。`record.saved`の`data.declared`と`declaredSaveOf`の結果は`collection`と`changed`の名前が`AppCollections`の名前になる。`AppCollections`に名前のないコレクションと、型を結ばない定義は、値を絞らない

### サーバーの処理の試験（0.58.0から）

`@tunasand/sdk/app/server-test`は、サーバーの部品の`create`の引数（`AppServerContext<typeof app>`）の口を、本物の口と同じ型のままメモリで作る。型の自前の写しを持たないので、`tunasand types --app`の`AppCollections`のままで、`as`と`as unknown as`なしに渡せる。

```ts
import { portValue } from '@tunasand/sdk/app/server';
import { memoryRecords, serverTestCode, serverTestContext, serverTestRoutes, testScope } from '@tunasand/sdk/app/server-test';
import { expect, it } from 'vitest';
import type { AppCollections } from '../collections.ts';
import { app } from '../index.ts';
import { listNotes, noteRoutes } from './notes.ts'; // listNotes: (ctx: AppServerContext<typeof app>, scope, ids, limit) => Promise<…>

it('レコードを読んで一覧にすること', async () => {
  const records = memoryRecords<AppCollections>({ note: [{ _id: 'n1', title: 'a' }] }); // AppRecordsPort<AppCollections>
  const ctx = serverTestContext(app, { records }); // AppServerContext<typeof app>
  const notes = await listNotes(ctx, testScope(), ['n1'], 20);
  expect(notes).toEqual([{ id: 'n1', title: 'a' }]);
  expect(portValue(await records.get(testScope(), 'note', 'n1'))?.title).toBe('a'); // AppCollections の note
});

it('口のメソッドの一部を渡し、経路を宣言の名前で呼ぶこと', async () => {
  const ctx = serverTestContext(app, { mail: { domains: { list: async () => ({ ok: true, value: [] }) } } }); // ctx.mail.send を読むと server_test_port_unset
  const call = serverTestRoutes(app.routes, noteRoutes(ctx)); // noteRoutes: (ctx) => AppServerParts<typeof app>['routes']
  const renamed = await call('rename', { params: { note: 'n1' }, body: { title: 'b' } }); // params と body は宣言の型
  expect(renamed).toMatchObject({ ok: true, status: 200 });
  if (renamed.ok) expect(renamed.body.title).toBe('b'); // 宣言の response の body の zod で検査した値
  expect((await call('rename', { params: { note: 'n1' }, body: { title: '' } })).status).toBe(400); // 処理の前の検査
});

// src/server/index.test.ts（配る入口と同じ変換で、偽の公開の API の上で呼ぶ）
import server from './index.ts';

it('一覧を公開の API から読んで返すこと', async () => {
  const { request } = serverTestCode(server, {
    api: ({ method, url }) => (method === 'GET' && url.pathname === '/app/collections/note' ? Response.json({ id: 'col-note', fields: {} }) : Response.json({ data: [], next_cursor: null })),
  });
  expect((await request('/notes?limit=5', { caller: { account: 'acc-1' } })).status).toBe(200);
});
```

- `memoryRecords<C>(seed?, options?)`: `AppRecordsPort<C>`。`seed`はコレクションの名前ごとのレコード（渡した値と別のコピーで持つ）。読み取り（`get`、`getMany`、`list`、`query`、`find`）は`C`にある名前を`C[K]`で、ほかの名前とコレクションのIDを`AppRecord`で返す
  - 本物の口と同じ既定で動く。`list`、`query`、`find`は作成の新しい順（`_created_at`があればそれ、なければ保存の後ろが新しい。`seed`は古い順に書く）。`limit`は既定50で1から100の整数（外れは`invalid_input`）、`cursor`で続きを読む
  - `query`の`where`は値の一致、値の一覧（どれか。`APP_RECORD_QUERY_LIMITS.valuesMax`件まで、超えは`invalid_input`）、`gte`、`lt`、`lte`の範囲、`null`（空の項目）で、複数の値の項目は値を含めば当たる。`q`は`options.search`の項目への、大文字小文字と全角半角とかなを問わない検索。`find`は`options.unique`の組の項目（組に合わない`key`は`invalid_input`）
  - `create`は`_id`（UUID v7。同じミリ秒の作成も作成の順に並ぶ）、`_created_at`と`_updated_at`（ISO 8601のUTC。`options.created_at`は`_created_at`に入る）、`_version`（1）、`_transition_id`（null）を付ける。`seed`の`_id`と日時はそのまま持つ。`update`は送った項目だけを置き換えて`_version`を進め、`_updated_at`を改める（`options.created_at`は今の作成の日時より前のときだけ改める）。ないレコードの更新と削除は`not_found`。`createLinked`は参照の項目に作ったレコードのIDを入れる。読んだレコードは`conditionOf`で書き込みの条件にでき、版の不一致と重なりの不在（`absent`、`where`、`except`、`overlaps`）の外れは`invalid_state`の`condition_unmet`。`create`、`createLinked`、`update`は`options.unique`の組の値が同じ行があれば`duplicate_id`で書かない（組の項目のどれかが空の行は重ならない。`createLinked`はどれかが重なれば何も作らない）
  - `options`の`collectionIds`（`collectionId`の値。そのIDでも同じコレクションを引ける）、`unbound`（`bound`が`false`の名前）、`intake`（`intake`の答え。なければ`null`）、`search`（`q`が当たる項目。コレクションの名前ごと）、`unique`（一意の組の一覧。`find`と書き込みの重なりの検査が使う。コレクションの名前ごと）。`rebuild`は呼び出しを`rebuilds`に残して行の数を返す（集計の行は保存しない）
  - 宣言を知らないと本物に揃えられない操作は`server_test_`で始まる例外にする。`search`のないコレクションの`q`は`server_test_search_unset`、`unique`のないコレクションの`find`は`server_test_unique_unset`（`collection`が名前）、`range`と`rollup`は`server_test_unsupported`（`port`が名前）
- `memoryState(seed?)`、`memoryNotify(requests?)`、`memoryEvents(holds?)`、`memoryFiles(files?)`: `state`、`notify`、`events`、`files`の口。`state`は値をJSONのコピーで持ち、`hold`はほかの`client`が持つレコードを`held: false`で返す。`notify`は渡した配列に要求を足し、アカウントの宛先を`queued`、`@members`を空で返す。`files`のキーは`<コレクション>/<レコード>/<項目>`
- `serverTestContext(app, ports?)`: `AppServerContext<typeof app>`。`ports`で渡した口と値が先で、渡さない`records`、`state`、`events`、`notify`、`files`はメモリの口、`site`は`Asia/Tokyo`の既定、`settings`は定義の設定の解釈に空の入力を通した値。口はメソッドの一部を渡せる（入れ子の`mail.domains`ほかも一部。型は`ServerTestPorts<typeof app>`）。渡さないメソッドを読むと`server_test_port_unset`の例外（`port`が口、`method`が口の中の道。例: `domains.list`）、ほかの口を渡さずに読むと同じ例外（`port`が名前）になる。使う口とメソッドだけを`ports`に渡す
- `serverTestRoutes(app.routes, handlers, context?)`、`serverTestDeliveryRoutes(app.deliveryRoutes, handlers, context?)`: 経路の処理（サーバーの`routes`と`deliveryRoutes`の一部）を、宣言の名前と型の付いた入力（`params`、`query`、`body`は宣言のzodの入力の型、`headers`）で呼ぶ関数を返す
  - 本物の経路と同じく、`query`はURLに、`body`はJSONの本文にして処理の前に宣言のzodで検査し、誤りは処理を呼ばずに`invalid_input`の400を返す
  - 応答は`{ ok, status, headers, body }`。`ok`が`true`の`body`は宣言の`response`の`body`のzodで検査した値（宣言がなければ`unknown`、合わなければ`server_test_response_invalid`の例外）、`ok`が`false`の`body`はJSONの本文。JSONでない本文は文字列、空の本文は`undefined`
  - `context`は処理の文脈の一部。渡さない`scope`（と公開のAPIの経路の`appScope`）は`testScope()`、`caller`と`endUser`は`null`、`workspace`、`egress`、`visible`は呼ぶと`server_test_port_unset`の例外。`handlers`にない名前は`server_test_route_unset`の例外（`route`が名前）
- `serverTestCode(server, operations?)`（0.63.0から）: サーバー（`AppServer<typeof app>`）を、`build`の既定の入口と同じ`appServerCode`の変換で、偽の操作の上で呼ぶ。返す値は次のとおり
  - `request(route, init?)`、`deliver(route, init?)`: 管理のAPIと公開のAPIの経路（`route`は`/v0/apps/<短い名前>`からの相対、`init`は`RequestInit`）。`init.caller`は呼んだ人（省くと人のない呼び出し）、`init.endUser`はエンドユーザーの代理の本人（省くと`null`）
  - `provide(port, method, input)`: コアが呼ぶポートの操作（`input`はJSONにする値か、multipartの`FormData`）。`screen(apiOrigin?)`: エンドユーザーの画面の部品（既定のオリジンは`https://api.example.jp`）。`check(name, input)`: 保存と公開の前の検査の答え
  - `code`と`operations`: 変換したコードと渡す操作（イベントと定期の処理は`code(call, operations)`で呼ぶ）。応答を返さない呼び出しは`server_test_response_expected`、検査の答えでなければ`server_test_checked_expected`の例外
  - `operations`の`api`は公開のAPIの偽（操作`open`の`api`）で、`{ method, path, url, headers, body }`（`path`は`/v0`からの相対で検索を含み、`url`はそのURL、`body`は本文の文字列か`null`）を受ける。`call`、`fetch`は操作のまま、`log`は省くと何もしない。渡さない操作を呼ぶと`server_test_operation_unset`の例外（`operation`が名前。公開のAPIは`open:api`）
- `testScope()`: 口と処理の`scope`に渡す値（メモリの口は読まない）

## 一括のインポートの命令（0.23.0から）

```sh
# JSON Lines（.jsonl）か JSON（行の配列、batches の配列の配列、{ "batches": [...] }）。複数のファイルは順に1つのインポートに入れる
npx tunasand import end_users --source mypage --dry-run students.jsonl
npx tunasand import records --source mypage parents.jsonl children.json
```

- 公開のAPIの`/v0/imports`を`importRows`で呼ぶ（50行ずつの追加、`Idempotency-Key`の再送、完了）。先のファイルの行への参照（`{ "$origin": "<元のID>" }`）は、同じインポートの中で解ける
- 出力は、1行目がインポートの件数のJSON、続く行が`conflict`と`skipped`とエラーの行の番号、コレクション、結果、コード、パス、拒否の理由のコード（タブ区切り）とする。パスが`-`の拒否は、レコードの全体への拒否である。値は出力しない
- 終了の状態（`IMPORT_EXIT_CODES`）: 問題のない完了は`0`、引数とファイルの誤りは`1`、拒否は`2`、問題のある行があれば`3`

## 公開のAPIの呼び出しの命令

```sh
# 専用の命令のない操作（レコードの読み書き、出典、公開など）を1回呼ぶ。本文は JSON のファイル
npx tunasand api get /v0/collections/article/records/<ID>
npx tunasand api patch /v0/collections/article/records/<ID> body.json
```

- 資格は`api-key`と同じ（`tunasand login`と`project use`、CIは`TUNASAND_WORKSPACE_URL`と`TUNASAND_ACCOUNT_TOKEN`）。権限、検査、本番の申請は画面とMCPと同じ
- パスは`/v0/`から始める。出力は応答の本文
- 終了の状態（`API_EXIT_CODES`）: 成功は`0`、引数と資格の誤りは`1`、APIの4xxと5xxは`2`

## ホスティングするサイト

CLI `tunasand site`は、サイトの成果物と公開の鍵を作り、インストールのバージョンを切り替える。サイトのコードは`tunasand publish --org <組織> --app <アプリ> --artifact .tunasand tunasand-app.json`でアプリのバージョンと一緒に公開し、インストールをそのバージョンに切り替えると配信される。アプリのマニフェストに`hosting`（種類`site`だけ）を書き、インストールの管理者が能力`deploy_site`に同意したインストールだけが配信できる。

- `hosting: true`は資源もCronもないサイト。サイトのデータベース、ファイルの保存先、Cronは定義の形`hosting: { "database": ["DB"], "storage": ["MEDIA"], "crons": ["*/15 * * * *"] }`で書く（bindの名前は大文字と数字と`_`、`ASSETS`は使えない。資源は合わせて8つ、Cronは5つまで。式はUTCの5欄を1つの空白で区切る）
- 定義は要素ごとに能力（`site_database:DB`、`site_storage:MEDIA`、`site_cron:<式>`）になり、増えた要素は管理者の再同意まで付かない。資源は同意の後の最初のアップロードでTunasandが作り、そのサイトにだけ付ける。同意から外したCronはすぐに止まり、同意から外した資源はTunasandが最後に上げたバージョンを上げ直して外す（データは残る）。アンインストールした後の資源は30日で消える

```sh
# 公開の鍵を作る。出た公開鍵（use が tunasand-publish）をアプリの鍵に足して登録する
npx tunasand site keygen --out publish-key.json
# 成果物を作る（.tunasand に index.json、blobs/<sha256>、bundle）
npx tunasand site build --manifest-version 3 --graphql-documents src/gql/persisted-documents.json
# インストールを公開したバージョンに切り替える（--version はバージョンの ID）
npx tunasand site switch --installation <インストールの ID> --version <バージョンの ID>
```

- Astroのサイトは、別のパッケージ`@tunasand/astro`のアダプターでビルドする（設定の項目はそのREADME）
- `tunasand publish --artifact .tunasand tunasand-app.json`は、索引を送り、Tunasandにない中身だけを送る。出力はバージョンのIDと、インストールごとのプレビューのページのURLとする。`--json`は[アプリの道具](#アプリの道具)と同じ1行のJSONを出す
- 索引の知らないキー、上限を超える索引、同意したマニフェストのバージョンと違う索引、ハッシュと長さの一致しないファイルは拒まれる
- `tunasand-build.json`のURLのパス（`pages`の値、`errors`、`immutable`、`rules`）は、%符号化したパス（レコードの`_path`と`_public_path`）でも復号した文字でもよい。成果物を作るときに区間を復号した正規の形（日本語は%符号化、`!$&'()*+,;=:@`はそのまま）にそろえる。`/`を符号化した区間と`?`、`#`は使えない
- 公開はサイトを替えない。切り替えと前のバージョンへの戻しは、`site switch`か、ワークスペースのインストールのバージョンの一覧で行う。`site switch`は新しいバージョンにも前のバージョンにも同じ道（計画の`preview_installations`、そのダイジェストでの適用`apply_installations`）で切り替える。増える能力かデータの扱いの同意が要るバージョンと、ほかのアプリも替える計画は適用せず、`consent_required`か`plan_changes_other_apps`と出す（同意はワークスペースで行う）。資格は`tunasand api`と同じ
- 秘密の値と変数は送らない。サイトのコードに秘密の値を渡さず、宣言した宛先への送信でTunasandが付ける
- 公開の鍵は交換の鍵（`TUNASAND_APP_KEY`）と別にし、サイトの秘密の値に入れない。交換の鍵では公開できず、公開の鍵ではトークンを取れず切り替えもできない
- 終了の状態（`SITE_EXIT_CODES`）: 成功は`0`、引数や環境変数の不足と送れないときは`1`、Tunasandの拒否は`2`

## APIキーの発行と秘密値の入力（0.21.0から）

CLI `tunasand api-key`と`tunasand secret`は、値を標準出力に出さずに、APIキーを発行し、秘密値を入れる。AIがCLIを動かしても、値はAIの文脈を通らない。資格はアカウントの代理（`TUNASAND_WORKSPACE_URL`と、`TUNASAND_ACCOUNT_TOKEN`か、アプリのアカウントの`TUNASAND_APP_ID`、`TUNASAND_APP_KEY`、`TUNASAND_DELEGATION`）で、CLIのアプリの同意に`manage:api_keys`、`manage:secrets`、`settings:integrations`の`update`を明示する。

```sh
# 手元の .env のキーに発行する（使い捨ての公開鍵で封じた値を受けて書く。期限は既定で90日、--expires-in-days で90日まで）
npx tunasand api-key create --label e2e --permissions '{"<コレクションの ID>":{"access":"read"}}' --env-file .env --env-key TUNASAND_API_KEY
# Tunasand の中の秘密値へ発行する（--installation <ID> か --channel <ID> と、宣言された秘密値のキー）
npx tunasand api-key create --label LINE --channel <チャネルの ID> --key channel_access_token
# 再発行（秘密値の届け先はその届け先へ。手元の鍵は新しく発行して .env を書き換え、古い鍵を削除する）と取り消し
npx tunasand api-key rotate --id <鍵の ID> --env-file .env --env-key TUNASAND_API_KEY
npx tunasand api-key delete --id <鍵の ID>
# 外部で発行された値を .env のキーから入れる（--env-file なしは環境変数）
npx tunasand secret set --channel <チャネルの ID> --key channel_secret --from-env LINE_CHANNEL_SECRET --env-file .env
```

- 出力は鍵のIDと末尾と届け先だけ。発行する鍵の権限は、資格の実効の権限を超えない
- 終了の状態（`CREDENTIALS_EXIT_CODES`）: 成功は`0`、引数や環境変数の不足は`1`、Tunasandの拒否と`.env`に同じキーがあるときは`2`

## ホスティングするサイトのコードのファイルの読み取り

サイトのコードは、実行環境の`env`を使わずにファイルを読む。成果物の静的ファイルは`@tunasand/sdk/site/resources`の`staticFile`で、プロジェクトの公開中のファイルは公開のAPIで読む。

```ts
import { createDeliveryClient } from '@tunasand/sdk/site/delivery';
import { staticFile } from '@tunasand/sdk/site/resources';

// OG の画像の生成: 成果物に含めたフォントと、導入先のロゴ（配信の API のファイルの ID）を読む
const font = await (await staticFile('/fonts/NotoSansJP-Bold.woff')).arrayBuffer();
const logo = await createDeliveryClient().file(settings.logo.id);
```

- `staticFile(path)`: 実行しているデプロイの成果物の静的ファイル。パスはリクエストのパスで、配信の静的ファイルと同じ対応で引く。ないパスは404。5MBを超えるファイルは413（`SITE_RESOURCE_LIMITS.fileBytes`）
- `createDeliveryClient().file(id)`: プロジェクトの公開中のファイル（公開のAPIの`GET /v0/files/<id>/content`）。資格が能力`files`の`read`（か`*`の`read`）を持つ。公開していないファイルは`undefined`で、画像は位置などのメタ情報を除いたファイルを返す。ホスティングのサイトと自前のWorkerで同じ関数を使う

## ホスティングするサイトの失敗の時の応答

レスポンスのキャッシュの対象の応答（GET、200、`s-maxage`、長さの宣言、`Cookie`と`Set-Cookie`がない）に`stale-if-error=<秒>`を付けると、Tunasandは失敗の時に返すコピーも保存する。

```ts
return new Response(html, { headers: { 'cache-control': 'public, s-maxage=60, stale-if-error=86400', 'content-length': String(length) } });
```

- 同じパスとクエリのコードの実行が失敗する（例外、上限の超過、500、502、503、504）と、前に成功した応答を`tunasand-stale: error`を付けて返す
- コピーの期限は`s-maxage`と`stale-if-error`の和で、24時間まで。デプロイの切り替えと再同意の後は、前のコピーを返さない
- `stale-while-revalidate=<秒>`を付けると、公開で配信のバージョンが替わった後と、`s-maxage`を過ぎた後の最初の要求に、前の応答を`tunasand-stale: revalidate`を付けてすぐに返し、応答の後にコードを実行して保存し直す。期限は`s-maxage`と`stale-while-revalidate`の和で、24時間まで

## フォーム

フォームの定義（コレクションの`form`）のあるコレクションは、toolkitの`@ryusenkei/web/form`の形で送信を受け付け、1件を1レコードとして保存する。鍵は操作`submit`が要る（送信の内容は読み戻せない）。

- `GET <基点>/forms/<コレクション>`: 項目の定義`{ form, label, fields, labels, choices, bot_challenge }`。`fields`はweb/formの定義のまま（`parseForm`と画面の検査にそのまま渡せる）、`labels`は項目の名前、`choices`は選択肢の表示。選択肢と上限はコレクションから作るので、サイトはコピーを持たない
- `POST <基点>/forms/<コレクション>`: 本文は項目の値のJSONかフォーム。受け付けは`201 { ok: true, request_id, id }`（`id`はレコードのid）、失敗はTunasandのAPIと同じエラーの本文で、検査の失敗は`400 { code: "invalid_input", detail, issues, request_id }`（problem+json）（`issues`の`code`は`form_<web/form のコード>`、画面の文は`@tunasand/sdk/catalog`の`issueLabel`で引く）。定義の外の項目が本文にあれば`form_unwritable`で拒む
- 送信者が`end_user`のフォーム: 本文に本人のIDトークン`id_token`を付ける。`?version=<設問のバージョン>`（省略は`default`）の同じ人とバージョンの送り直しは、前のレコードの`id`を返す。`@end_users`が`write`の鍵でも送れる
- ボット対策: 匿名の送信を受けるフォームは、既定でTunasandがボット対策のトークンを検証する（定義の`bot_challenge: false`で外す）。定義の`bot_challenge`の`{ provider, site_key, token_field }`でページにウィジェットを置き、トークンを本文の`bot_token`で送る。トークンがないか検証を通らなければ`403 bot_challenge_failed`、環境にボット対策の設定がなければ`503 not_configured`。トークンを発行できるのは、プロジェクトのサイトのホスト名のページだけ。シークレットの鍵はTunasandが持ち、サイトは持たない
  - ウィジェットのスクリプトとCSPで許可する送り元は`BOT_CHALLENGE_WIDGETS`（Turnstileは`script-src`と`frame-src`に`https://challenges.cloudflare.com`）
  - サイトのサーバーで中継する場合: `formSubmissionHandler(<コレクション>, { forms })`を受け取りの処理にする（web/formの`submissionHandler`に、受け取った本文のトークンを付けて送る届け先を付ける）。Tunasandの業務の失敗（4xx）は、Tunasandの応答と同じ状態とコードで返す（`403 bot_challenge_failed`など）。サイトのサーバーでは検証しない
  - ほかの届け先と組み合わせる場合: `formSubmissionHandler`の`destinations`に足す。`submissionHandler`を直接使う場合は、`botTokenOf(request)`で読んだトークンを`formDestination(<コレクション>, { bot_token })`に渡す（届け先がすべて失敗した応答は`submissionHandler`の`502 unavailable`）
- 送信元ごとの回数の制限はサイトの受け取りの処理で行う（web/formの`submissionHandler`の`rateLimiter`）

## 回数の制限

- 対象は公開のエンドポイント（`https://<プロジェクトのID>--api.tunasand.app/v0/…`）だけ。service bindingの`Delivery`は数えない。上限はプロジェクトとAPIの鍵ごとに1分で600回で、データセンターごとの近似で数える
- 数えるのは、Tunasandがキャッシュから返せずにDBで計算するリクエストだけ。キャッシュから返すレスポンスと、`If-None-Match`に対する304は数えない
- 上限を超えると429（`code: "rate_limited"`）を返す。`Retry-After`の秒数だけ待ってから再試行する
- 呼び出しを減らす方法: 1ページの取得を`prefetch`（`/bundle`）かGraphQLのエンドポイントの`GET`で1回にまとめ、接続を`cachedDelivery`で包む

## 接続のキャッシュ（0.13.0から）

`cachedDelivery`は同じパスとクエリの取得を保持し、配信APIへの呼び出しを減らす。

- 保持から`freshSec`秒（既定は30）は呼び出さずに返す。過ぎたら前回のETagで再検証し、304は回数の制限に数えない
- 429・5xx・接続の失敗のときは、保持した値を`tunasand-stale: 1`つきで返す
- 公開中以外のバージョン（`perspective`・`revision`・`at`）・主体を名指す取得（エンドユーザーの代理のヘッダー`tunasand-end-user`、`Authorization`、`Cookie`）・GET以外・`prefetch`の`ifNoneMatch`を付けた取得は保持しない。キーはパスとクエリだけで、主体ごとの応答（`/me`など）を保持すると、ほかの人の応答を返すため
- 保持の場所: Workersは`caches.default`（データセンターごとに共有）、ほかの実行環境は`memoryDeliveryCache()`
- `origin`はキーの前半で、プロジェクトごとに別の値にする

```ts
import { cachedDelivery, createDeliveryClient } from '@tunasand/sdk/site/delivery';

const base = 'https://<プロジェクトのID>--api.tunasand.app/v0';
const origin = base;
const delivery = (path: string, init?: RequestInit) =>
  fetch(`${base}${path}`, { ...init, headers: { ...init?.headers, authorization: `Bearer ${env.TUNASAND_API_KEY}` } });
const client = createDeliveryClient(cachedDelivery(delivery, { cache: caches.default, origin }));
```

公開の操作の反映は、Tunasandの側の遅れに加えて最大で`freshSec`秒遅れる。

## 本文の描画（0.17.0から）

`richTextToHtml`は本文のブロックのJSONをHTMLにする。サイトがブロックを自分で解釈しなくて済む。

- 文字と属性はエスケープし、リンク先は`https:`・`http:`・`mailto:`・ページ内だけを通す
- 本文の形は`@tunasand/spec`の本文のJSON Schemaから作った型`Body`。画像とファイルのブロックはファイルのID（`BodyFile`の`{ id }`）だけを持ち、URLは`image`と`file`で渡す
- 文字の色・背景・大きさ: 本文の設定で定義した名前（`style.color.name`など）があれば`named`の対応で、なければ元のCSSの値で描く。値は色と大きさの形だけを通す
- 名前のついた装飾（`style.styles`、microCMSのカスタムclass）: `class`に名前を出す（`styleClass`で変えられる）
- 埋め込み（`embed`）: YouTube・Vimeo・X・Instagram・Spotify・Apple Podcastsの決まったhttpsのURLだけを、制限つきの`iframe`で描く。ほかの提供元は描かない。本文は`iframe`のHTMLを持たない
- 表の結合（`colspan`・`rowspan`）、見出しのセル、揃え、画像のリンクと横の位置、コードのファイル名を描く
- HTMLのブロックは既定で描かない（`allowHtml: true`で生のまま）。コンポーネントは`component`が文字列を返せばそれ、`null`なら既定（`link-card`・`embed`・`gallery`）
- 値の形（0.66.0から）: `isBody(value)`は値が本文の値か（文書の本文の部品で検査する）。JSONで受けた値や設定の値を`Body`として読むときに使う
- アプリの画面（0.66.0から）: サーバーが`richTextToHtml`で描いたHTMLは、画面の`screenKit`の`bodyOf(html)`で`div.body`に入れる。渡すのは`allowHtml`なしで描いた値だけで、エンドユーザーの入力や外から受けたHTMLは渡さない（画面のオリジンで動く）

```ts
import { richTextToHtml } from '@tunasand/sdk/site/delivery';

const html = richTextToHtml(record.body, {
  image: (f) => ({ url: `https://${PROJECT_ID}.tunasandusercontent.com/${f.id}` }),
  named: (kind, name) => (kind === 'color' ? `var(--color-${name})` : undefined),
});
```

本文の値から作る値は、`richTextToHtml`と同じ入口（`@tunasand/sdk/site/delivery`と`@tunasand/sdk/app/server`）の関数で作る。サーバーが保存のときに作る計算の項目と同じ規則で、保存の前の値（プレビュー）にも使える。

- `plainOf(content)`: 断片の列の文字（装飾とリンクは文字、インラインのコンポーネントは中の文字）。章の分割などで見出しの文字を使うときに使う
- `excerptOf(body)`: 最初の見出しより前の段落の文字（計算の項目`excerpt`と同じ）
- `linksOf(body)`: `/`で始まるサイト内へのリンク先（計算の項目`links`と同じ）
- `citesOf(body)`: 注（インラインのコンポーネント`cite`）の出典のID（出現の順）

## 非公開のファイル（0.18.0から）

非公開の項目（コレクションの定義で`visibility: 'private'`のファイルと本文）の画像とファイルは、署名つき・期限つきのURLでだけ配信する。配信APIは`visibility: 'private'`と署名のない`url`を返すので、権利のある人に見せるときにサイトのサーバーが署名する。

- 鍵: プロジェクトのワークスペースの「設定 → 連携」の非公開のメディアの署名の鍵。サイトの秘密値に入れ、ブラウザに出さない
- 期限: `expiresInSec`（既定は3600秒）。ページを表示するたびに署名し、コピーに署名つきのURLを保存しない
- 署名の範囲（`scope`）: 既定は`exact`で、URLのとおり（変換とダウンロードのクエリを含む）にだけ効く。`any`は、受け取った側が変換を足せる。配信APIとワークスペースが返す署名つきのURLは`any`
- 順: 変換を足してから署名する。`exact`で署名したURLに`withImageParams`（と、切り抜きのある実体の`mediaOf`）を呼ぶと、例外`exact_signed_url`になる
- 期限の上限: `SIGNATURE_MAX_TTL_SEC`（今は7日）。超える`expiresInSec`は例外`invalid_expiry`
- 署名のないURLは404、期限切れ、別の鍵、範囲のない旧い署名は403。鍵を作り直すと古い鍵の署名はすぐ通らない

## ファイルのURL（0.9.0から）

URLは`https://<プロジェクトのID>.tunasandusercontent.com/<ファイルのID>`。種類、寸法、拡張子、名前を含まない。

- 配信APIの`url`があればそれを使う。実体のID（UUID）だけを持っているとき（本文の画像）は、プロジェクトの配信のオリジンにIDを足す
- 寸法は配信APIのレスポンスの`width`と`height`から読む。`parseMediaPath`はファイルのIDだけを返す
- 変換はクエリ（`w`、`h`、`fit`、`rect`、`q`、`fm`、`auto`）。型`ImageParams`は配信の操作`get_delivered_file`の文書の`parameters`で、値はクエリの文字（`rect`は`rectParam`で作る）。`w`と`h`は段階（160〜3840）に切り上げる。返す画像の大きさは指定と異なることがある。`fm`がなければ、ブラウザーの`Accept`でAVIF、WebP、元の形式の順に返す（`auto`の有無によらない）。変換の量が多いと429を返すことがある。知らないクエリは無視する
- `?download`で、ダウンロードとして返す
- 画像は、埋め込まれたメタ情報のうち、向き、色のプロファイル、著作権、作成者だけを残して返す（位置、撮影日時、カメラ、C2PAは返さない）。動画と文書はそのまま返す

```ts
import { signMediaUrl, withImageParams } from '@tunasand/sdk/site/delivery';

// 変換を足してから署名する
const sized = withImageParams(image.url, { w: '480' });
const thumb = image.visibility === 'private' ? await signMediaUrl(sized, env.MEDIA_SIGNING_KEY, { expiresInSec: 1800 }) : sized;
```

ファイル（`kind: 'other'`）: `name`（元のファイル名）・`mimeType`・`size`を持つ。本文のファイルのブロックも同じ実体を参照する

## エンドユーザーだけの項目（0.22.0から）

プロジェクトがエンドユーザーの機能を有効にすると（設定の「エンドユーザー」）、コレクションの定義でエンドユーザーだけ（`audience: 'granted'`）の項目は、属性`entitled`を持つ鍵のレスポンスにだけ入る。エンドユーザーごとにレスポンスは変わらず、エンドユーザーに見せるかはサイトのサーバーが決める。

- 要る権利: コレクションの定義に`entitlement`（参照の項目のkey）があると、`_requires`に参照先のレコードのidが入る。エンドユーザーの出し分けの定義があるコレクションだけに付き、空の配列は有効な権利を1つでも持つ人（権利のない人は`no_entitlement`）
- 持たない鍵とエンドユーザーの機能が無効のプロジェクト: エンドユーザーだけの項目を返さない（項目ごと省く）。生成した型では省略可（`readonly video?: …`）
- エンドユーザーだけの項目は絞り込みと並べ替えに使えない（400）

## エンドユーザーのAPI（0.22.0から）

サイトのサーバーがエンドユーザーの検証と出し分けを行う。鍵は対象`@end_users`を`write`にする（`entitled`とは分ける。`*`の権限は`@end_users`を含まない）。Tunasandはセッションを持たず、サイトが検証の結果で自分のCookieを発行し、短い間隔（目安10分）で`lookup`で検証し直す（toolkitの`@ryusenkei/web/session`）。

```ts
import { createEndUsersClient, entitledKeysOf, endUserAccess, visibleItem } from '@tunasand/sdk/site/end-users';

const endUsers = createEndUsersClient((path, init) => fetch(`${base}${path}`, { ...init, headers: { ...init?.headers, authorization: `Bearer ${env.TUNASAND_END_USERS_KEY}` } }));
const verified = await endUsers.verify(idToken); // LIFF の liff.getIDToken()
if (!verified.ok) return verified.error === 'end_user_not_linked' ? showLinkPage() : signIn();
const access = endUserAccess(verified.value, lesson._requires);
const shown = visibleItem(lesson, access, entitledKeysOf(lessonType));
```

- IDトークンの発行元の公開の値（LIFF IDなど）は、ビルドの環境変数に埋め込まず、チャネルを持つアプリの公開の経路を実行のときに読む。LINEは`createDeliveryClient(delivery).get('/apps/line/channels')`（形は[LINEのアプリ](../../apps/line/README.md#公開の情報ベーシックidとliffアプリ)）。ワークスペースで値を変えても、サイトの再ビルドは要らない
- ルート（0.2.0から）: 作成は名詞へのPOST、ほかの操作は`:動詞`（AIP-136）。IDとIDトークンは本文に置く。本文とレスポンスのJSONはsnake_case

| SDK | ルート | 本文 |
| --- | --- | --- |
| `verify(idToken, { ensure? })` | `POST <基点>/end-users:verify` | `{ id_token, ensure? }` |
| `lookup(endUserId)` | `POST <基点>/end-users:lookup` | `{ end_user_id }` |
| `prepare()` | `POST <基点>/end-users:prepare` | なし |
| `link({ id_token, invite_code })` | `POST <基点>/end-users:link` | `{ id_token, invite_code }` |
| `ensure({ issuer, audience, subject })` | `POST <基点>/end-users:ensure` | `{ issuer, audience, subject }` |
| `checkSubmission(collection, idToken, version)` | `POST <基点>/forms/<コレクション>/submissions:check?version=` | `{ id_token }` |
| （なし） | `POST <基点>/end-users` | `{ key? }` |
| （なし、インストールのトークンだけ） | `POST <基点>/end-users/<ID>/consents`・`/end-users/<ID>/consents:check`・`/suppressions`・`/payments:checkout`・`/payments:confirm`・`/payments:open-portal`、`PATCH <基点>/end-users/<ID>/channels/<チャネル>` | `end_user_id`ほか（同意とブロックは経路のID） |
| （なし、インストールのトークンだけ） | `GET <基点>/end-users/<ID>/consents`・`/end-users/<ID>/channels`・`/offers` | なし（レスポンスは`{ data, next_cursor }`） |

- レスポンス: エンドユーザーのID、状態（`active`・`suspended`）と状態のバージョン`version`、権利のすべて（`entitlements`の対象のコレクション`collection`とレコード`record`（どちらも`{ id, slug }`）・`starts_on`・`ends_on`、失効の時刻`expires_at`、エンドユーザーの状態だけ）、判定の基準の日付`today`、障害の間の猶予`grace_sec`
- 業務の失敗（`END_USER_API_ERRORS`）は線の上のコードのまま`{ ok: false, error, params?, request_id? }`で返り、ほかは`DeliveryError`。鍵の権限が足りなければ403の`forbidden`（`params.required.operation`）
- IDトークン: 登録した発行者（設定の発行者と、アプリがマニフェストの`identities`で登録した発行者）のES256かRS256のトークン。発行から10分を過ぎたもの、知らない発行者、別のaudienceのものは`invalid_id_token`
- 検証はエンドユーザーを作らない。紐付けがなければ`end_user_not_linked`
- 検証の`ensure`の指定: `verify(idToken, { ensure: true })`は、紐付けがなければIDトークンの組でエンドユーザーを作る（201、あれば200で、レスポンスは検証と同じ形）。操作`ensure`が要り（`@end_users`が`write`の鍵は含む）、ないと`forbidden`。既存のエンドユーザーには結び付けず、確認待ちの紐付けは`end_user_pending`
- `link`（0.25.0から招待のコードだけ）: ワークスペースで発行した招待のコードのエンドユーザーに、IDトークンの本人を紐付ける。エンドユーザーのIDを指定する紐付けはワークスペースで行う
- 障害の間の猶予（0.25.0から）: 再検証が失敗したら`graceAccess({ result, checkedAt }, error, requires)`で判定する。`result`と`checkedAt`は最後に成功した検証の結果と時刻で、失敗では更新しない。猶予が効くのはTunasandに届かないか5xxのときだけで、4xxと業務の失敗は`unavailable`。既定は猶予なしで、レスポンスの`grace_sec`（上限は24時間）の間だけ最後の結果で判定し、権利の`expires_at`は猶予の間も効く。停止のイベントが届かない間は、猶予の間だけ停止したエンドユーザーが通る
- フォームの回答: サイトの`submissionHandler`の届け先を`httpDestination({ url, headers, credential: { field: 'id_token' } })`（`url`は`<基点>/forms/<コレクション>?version=<設問のバージョン>`）にし、Pushは`afterDelivery`でTunasandの成功の後に送る。ルートは「フォーム」を参照する
- イベント: `end_user.status_changed`と`end_user.deleted`の本文`{ type, timestamp, data: { end_user_id, from, to } }`は`isEndUserEvent`で判定する（速く知らせるためで、正しさは検証し直しが担う）。`end_user.merged`の本文の`data`は`{ end_user_id, merged_end_user_id }`で、統合元の`merged_end_user_id`は統合の後に存在しない。アプリが保持するエンドユーザーのIDを統合先に付け替える
- 本人の特定: 登録した発行者の外部IDで`ensure({ issuer, audience, subject })`。紐付けがなければエンドユーザーを作り、あれば何もしない。登録していない発行者は`not_found`
- 照合の準備（0.48.0から）: ログインの画面を返す時に`prepare()`を呼ぶ。TunasandがIDのサービスの起動と鍵の取得を応答の後に始め、続く`verify`が起動を待たない。204をすぐに返し、失敗は投げない
- 回答済みか（0.23.0から）: `checkSubmission(collection, idToken, version)`。定義の画面を開いたときに使う
- 停止のエンドユーザーの回答は409（`invalid_state`の`end_user_inactive`）で拒む

### 本人のレコード

サイトのサーバーが、自分で確認した本人の代わりに本人のレコード（受講の進捗、章の確認など）を読み書きする。`createSelfClient(delivery)`の`delivery`はインストールのトークンを付けた接続にする（配信APIの鍵では呼べない）。

```ts
const own = createSelfClient(delivery);
const page = await own.list('progress', endUserId, { 'filter[lesson]': lessonId, limit: '50' });
const made = await own.create('progress', endUserId, { lesson: lessonId, viewed_at: new Date().toISOString() });
if (page.ok && page.value.data[0]) await own.update('progress', page.value.data[0]._id, endUserId, page.value.data[0]._version, { done_at: now });
```

- コレクションの定義`selfOps`（`read_self`・`create_self`・`update_self`・`delete_self`）と、インストールのコレクションを名指しした能力が要る。書けるのは本人が書けるフラグ`selfWritable`の項目だけで、本人のエンドユーザーへの参照のフィールドはTunasandが入れる
- `create`と`update`は本人が見られる項目のレコードを返す。同じ組（本人を含む一意の組）の`create`は作らずに前の行を返す。`update`の値はJSON Merge Patchとして重ね（`null`は値を空にする）、一覧の`_version`を渡し、古ければ`version_conflict`
- 一覧の`query`は配信APIの一覧の文法で、絞れるのは本人が見られる項目だけ。レスポンスはキャッシュされない
- 削除は`delete(collection, id, endUserId)`で、`_deleted_at`つきのレコードを返す
- ルート（0.12.0から）: 一覧は`GET <コレクション>`、作成は`POST <コレクション>`、更新は`PATCH <コレクション>/<id>`、削除は`DELETE <コレクション>/<id>`。本人のIDはヘッダー`tunasand-end-user`で送る（パスとクエリはアクセスのログに残るため）
- 業務の失敗は線の上のコードのまま値で返る（`not_found`・`forbidden`・`invalid_input`・`save_unmet`・`version_conflict`・`invalid_state`・`rate_limited`）。`forbidden`はコレクションを名指しした能力が足りないときで、`params.required.operation`に足りない操作。`invalid_state`の`params.reason`は`end_user_inactive`（本人が停止）か`self_limit`。`rate_limited`は人ごとの書き込みか、インストールごとのリクエストの回数の上限

## エンドユーザーの画面（0.25.0から）

アプリが`end_user_ui`で定義したエンドユーザーの画面（予約の画面など）を、サイトのページにiframeで置く。画面のコードはアプリの埋め込みの部品のオリジンだけで動き、サイトのオリジンで動くのはSDKのローダーだけとする。

サイトのページの形は、自前のサイトの`/a/<名前空間>/<画面のパス>`に次のページを置く（Tunasandのホスティングのサイトは、コアが同じパスに汎用のページを返すので置かない）。LIFFのエンドポイントURLを`https://<ホスト名>/a`にすると、LIFFのURL（`https://liff.line.me/<LIFF ID>/<名前空間>/<画面のパス>`）が同じページを開く。

```astro
---
// src/pages/a/[...path].astro（サーバーで描く。prerender しない）
---
<div id="screen"></div>
<script>
  import { mountEndUserScreenPage } from '@tunasand/sdk/app/end-user-screen';

  await mountEndUserScreenPage(document.getElementById('screen')!, {
    api: 'https://<プロジェクトのID>--api.tunasand.app/v0',
    // 本人: サイトが特定した本人で、画面のインストールのトークンをサイトのサーバーで交換して返す。未ログインは null
    identify: async (installation) => {
      const res = await fetch(`/api/screen-token?installation=${encodeURIComponent(installation)}`);
      return res.ok ? res.json() : null;
    },
    login: () => location.assign(`/login?next=${encodeURIComponent(location.pathname)}`),
  });
</script>
```

- 埋め込みの形は、任意の要素に`mountEndUserScreen(element, { api, namespace, path })`で置く。ページのURLは変えない
- 読み込み先は`GET <基点>/end-user-screens/<名前空間>`（鍵なし）。インストールが動作中でないアプリと、画面のないアプリは置けない（`EndUserScreenMountError`の`not_found`）
- 本人: `identify`は`{ token, expiresIn }`か`null`を返す。サイトのサーバーは`createSelfClient(delivery).screenToken(installation, endUserId)`（サイトの申告）で、エンドユーザーのトークンを持つサイトは`createTokenSelfClient(delivery).screenToken(installation)`で交換する。サイトの申告は、サイトの同意が画面のアプリのルート（`@app:<アプリのID>`の`call`）を明示していなければ`forbidden`
- 外のページ: 画面が開けるのは`https:`、`mailto:`、`tel:`だけで、新しいタブ（`noopener`）か、`openWindow`（LIFFの`liff.openWindow`など）で開く
- 閉じる: `close`（LIFFの`liff.closeWindow`など）を渡したローダーだけ、握手の文脈の`closable`が真になり、画面の`dismiss()`（依頼`close`）で呼ぶ。渡さないローダーは`unsupported`を返す
- 見た目: `appearance`の色（`accent`、`text`、`background`、`#rrggbb`）と角の丸み（`radius`）、`locale`（`ja`、`en`）だけを受ける
- DOMのイベント: 画面が定義した名前のイベント（例: `booking.booked`）が置いた要素で発生する。個人情報とレコードのIDを含まない
- 画面の側（iframeの中）は`connectEndUserScreen()`でローダーとつなぎ、`identity()`、`route(path)`、`open(url)`、`emit(name)`、`dismiss()`を呼ぶ。未ログインの`identity()`は`EndUserScreenRequestError`の`login_required`

## ホスティングするアプリの画面（0.43.0から）

`runtime`が`hosted`のアプリは、画面のコードをバージョンと一緒に公開する。画面のコードは見えないiframe（オリジンなし）の中で動き、部品の木だけをワークスペースへ送る。ワークスペースは公開の部品の一覧の部品だけを本体の部品で描く。

```tsx
// src/screens.tsx（tunasand build が dist/ui/index.js に束ねる）
import { Button, Form, startRemoteScreens, Text, useBridge } from '@tunasand/sdk/app/screen';

function Review() {
  const bridge = useBridge();
  return (
    <Form>
      <Text>{bridge.context.records.length}件を選択</Text>
      <Button label="記録する" onPress={() => void bridge.toast('記録しました')} />
    </Form>
  );
}

void startRemoteScreens({ 'list.action:review': Review });
```

- マニフェストの`ui`に、`url`を持たず`key`を持つ画面（`{ slot: 'list.action', key: 'review', label: '確認', collection: 'posts' }`）を書く。`startRemoteScreens`のキーは`<スロット>:<key>`とする
- `channel.create`、`channel.detail`、`record.tab`の画面は`frame: true`で、部品の木の代わりに自分のDOMを見えるiframeに描ける。`startRemoteScreens`の2つ目の引数`frames`に、キーごとに描く関数`(bridge, root) => void`を渡す。外部のスクリプトと枠はマニフェストの`screen_sources`のオリジンだけを読め、`fetch`は部品の木の画面と同じく止まる。ワークスペースは枠にアプリの名前を出し、高さは橋渡しが送る
- 画面のコードの入口は`index.js`（ESのモジュール）とする。依存（`react`、`react-dom`）はバンドルに含める。置けるファイルはスクリプト、スタイル、JSON、画像（SVGを除く）、フォントで、ファイルは100個、1つは2MB、合計は5MBまでとする
- 公開は`tunasand build`の後の`npx tunasand publish`で行う（[アプリの道具](#アプリの道具)）。公開の後のバージョンのコードは変えられない
- パネルと項目の入力の画面は、編集中のレコードの値を`useValues()`で読む（最後に受けた値。描画の前に届いた値も最初の描画で読め、値の変更のたびに描き直す。受ける前は`null`）。橋渡しの`values`も同じ値を返す
- APIの依頼は`bridge.request`だけで行い、インストールの能力（マニフェストの`capabilities`）の範囲に限る。`fetch`はCSPで止まる。知らせと確認は`bridge.toast`と`bridge.confirm`で行う
- 画面の読みと書き込みは`@tunasand/sdk/app/screen`の口で行う（中はTanStack Queryで、その名前と型は出さない）。SDKが画面のセッション（`init`ごと）に読みの置き場を1つ持ち、知らせ`end`で片付ける。失敗の再試行と画面の焦点での読み直しはしない。書き方は[画面の読みと書き込み](#画面の読みと書き込み0570から)
- 部品の属性はJSONの値と関数（イベント）だけで、`style`、`className`、HTMLの要素は描かれない。部品の木の検査に通らない木は描かれず、ワークスペースは画面を表示できないことを示す
- 大きな一覧は部品の側でページ送りにし、行は1つの親に100件までとする
- 部品の選び方はワークスペースが属性から決める。`Select`は候補が10件を超えるか`onQuery`があればCombobox、`ShareChart`は5項目まではドーナツ、`Stat`は`delta`か`trend`があれば増減つき、`ListScreen`の中の`Table`は一覧の表で描く
- `Table`の列の`sortable`は見出しで並べ替えられる列、`numeric`は右寄せの数の列。見出しを押すとワークスペースが`onSort`を`{ id, desc }`で呼び、画面のコードが行を並べ替えて`sort`に今の並べ替えを書く
- `Select`の候補の`tone`は候補が表す状態で、ワークスペースが選んだ候補を状態の札で出す。画面の`empty`と`EmptyState`の`action`は空から抜ける操作
- `DateField`の値は`YYYY-MM-DD`、`DateTimeField`の値はUTCの時刻（`…Z`）で、壁時計との変換はワークスペースが行う。`TimeField`の値は日付と時間帯を持たない時刻（`HH:MM`）
- `NumberField`の値は数で、空は`value`なし（`onChange`は`null`）。`format`の`count`は整数、`money`はプロジェクトの通貨の最小の単位の整数（欄は通貨の額で、通貨はワークスペースが出す）、`percent`は百分率の数。`unit`は欄の後の単位、`min`と`max`は値と同じ単位
- `FileField`はワークスペースがファイルを上げ、`onChange`に作ったファイルのID（外したら`null`）を返す。マニフェストに`file.create`の能力が要る
  - `accept`は`image`、`pdf`、`csv`、`text`、`zip`、`office`、`video`、`audio`。`maxBytes`は受ける大きさの上限（プランの上限の内）。大きなファイルと動画と音声も受ける
  - 送る処理、進み、取り消し、再開はワークスペースの送信の列とトレイが行う。画面のコードへバイトごとの進みは送らず、状態の出来事`onUpload`（`{ state: 'uploading' | 'processing' | 'done' | 'failed' | 'canceled', file: { name, size, id }, failure }`。`id`は`done`のときだけ、`failure`は`failed`のときの失敗のコード）と`onChange`だけを返す
  - `multiple`は`values`（今のファイル）を描き、`onChange`に全部のファイルのIDの配列を返す
- `Time`は`date`（`YYYY-MM-DD`）か`at`（UTCの時刻）をワークスペースの書式で出す（時刻は1週間以内は相対、どちらもなければ「—」）。`scheduled`は予定の時刻で、今日は時刻だけ、ほかの日は日時
- `Section`と`ListItem`の`category`は題の左の分類の色の印で、`CalendarView`の`categories`の`id`と同じ分類は同じ色
- `views`（`label`、`value`、`options`、`onChange`。`options`の項目は`value`、`label`、件数`count`）は表示の切り替えで、`ListScreen`では表の上に出る。部品の`ViewSwitch`も同じ形の属性を持つ。`Row`の`current`は明細の表で選んだ行
- 編集と設定の下書きは`useDraft(saved, write)`で持ち、戻り値の`save`を`EditScreen`か`SettingsScreen`の`save`に渡す。保存した値が取り直しで変わると、変えていない下書きはその値に合わせる
- ファイルを保存させるときは`bridge.download({ name, mediaType, text })`（`text/csv`か`text/plain`）を呼ぶ。文字でない中身（Shift_JISのCSV、`image/png`と`image/svg+xml`の画像）は`text`の代わりに`bytes`（base64。1MBまで）で渡す。画面のコードは`Blob`とURLで保存させない。ライブラリーのファイルは`bridge.download({ file })`（ファイルのID）で保存させる。ワークスペースが見ている人の権限の署名つきURLを添付で開くので、大きなファイルも中身が画面のコードを通らない
- 文字をクリップボードに写すときは`bridge.copy(text)`を呼ぶ。ワークスペースが写して知らせる
- ドラッグ: `id`を持つ`List`、`FieldAssignment`の`groups`、`id`を持つ`FieldPicker`の間で項目を動かせる。置いた先の部品の`onMove`が`RemoteMove`（`{ item, list, index }`。`list`は置いた先の並びの`id`、`index`は動かす項目を除いた位置）を受け、並びを画面のコードの状態で直す。項目のIDは画面の中で一意にする
- `Dialog`はパターンと`Section`の直下に1つだけ置け、木にある間だけ開く。`EditAttributes`（左の列）と`EditContext`（右の列）は`EditScreen`と`EditorScreen`の直下に置く。`Dialog`の主の操作の横の取り消しはワークスペースが描く
- `Identity`は人の名前とアバターで、ワークスペースが`person`の名前とアイコンを引いて描く（引けない人は`name`）。`link`はエンドユーザーの詳細へのリンク。`Select`の候補の`person`は候補の人のアバターで、ワークスペースは検索できる選択で描く
- `Section`の`status`（`loading`、`error`）は部分の読み込みと失敗で、ワークスペースが見出しを残して本文の代わりに描く。`Section`の`actions`は見出しの右の操作、`state`は見出しの横の札
- `ListScreen`、`ListDetailScreen`、`DashboardScreen`の`filters`は絞り込み（6つまで。ダッシュボードは期間など）。1つの選択は`value`と選んだキー（すべては空の文字）、`multiple`は`values`と選んだキーの並び（すべては空の並び）を`onChange`に返す
- `ListDetailScreen`は一覧と詳細で、子の`ListDetailItem`は`to`（`page`の行き先で、`path`はメニューのページの下のパス）のリンクになる。押すとワークスペースが移り、`usePath()`のパスが変わる。詳細は直下の`ListDetailContent`に書く
- `DetailScreen`と`ListDetailContent`の`views`は見出しの下の表示の切り替え。選んだ値は`usePath()`の移す関数でURLに写す
- `ListDetailItem`の`person`（`{ kind: 'end_user' | 'account', id }`）は行の人で、ワークスペースが名前とアバターを描く。`unread`は未読の印、`at`は題の右の時刻（`meta`の代わり）、`channel`はチャネルの種類の印、`state`は行の札
- `ListDetailScreen`と`DashboardScreen`の`views`は見出しの下の表示の切り替え（`ListScreen`と同じ形）。`ListDetailContent`の`person`は題の左の相手、`channel`はチャネルの種類の印、`status`は詳細の読み込みの状態
- `ListDetailContent`の直下の`MessageLog`は会話の記録で、`items`の行（`id`、`kind`、`at`、`person`、`name`、`auto`、`meta`、`text`、`files`、`card`）の`kind`が`message`（送受信の本文）、`change`（状態の変更）、`note`（内部のメモ）。日付の区切り、同じ人の続きの詰め、`files`（ファイルのIDの画像と動画、スタンプ。`status`は`loading`、`ready`、`error`）の拡大と再生はワークスペースが行う。`card`は本文の下のカード（`label`、`description`、問いと答えの`items`、行き先の`link`）、`onOlder`と`onNewer`は記録の前と後のページへの移動、`empty`は記録のないときの空の状態。`MessageComposer`は詳細の下端の送信欄で、Ctrl+Enter（macOSはCmd+Enter）で`submit`を押す。`channel`は送るチャネルの選択、`actions`は添付などの操作
- `ListItem`は子の`List`を持てる（3段まで）。`id`と`onMove`のある並びは、ドラッグと上へ下へのボタンで同じ`RemoteMove`を送る。`accepts`は置ける並びの`id`
- `FileField`の`accept`が`['image']`だけのときは、`ratio`の枠（なければ`recommended`の縦横の比の枠）に今の画像を出し、`recommended`の寸法を添える
- `ImageRegions`は画像（`file`）の上の領域（リッチメニューのボタンなど）。`items`の`x`、`y`、`width`、`height`は画像の幅と高さに対する0〜1の割合で、押すと`onSelect`に領域の`id`を返す。`file`がなければ`ratio`（既定は16:9）の空の枠に領域を描く。`Select`の候補の`regions`（`x`、`y`、`width`、`height`）と`ratio`は候補の領域の図で、雛形の選択に使う
- `Marks`は進捗の印（`items`は`done`、`partial`、`none`）で、`legend`（`value`と`label`）があれば上に凡例を出す。`Steps`は段階の並び（`items`は`id`、`label`、`state`、`note`）で、`current`の前を済みにする。段の`state`（`todo`、`current`、`checking`、`done`、`error`）は段ごとの状態で、`state`があれば`current`の代わりに使う。`Section`の`state`は見出しの横の札
- `Card`の`file`はファイルのIDの画像、`description`と`meta`は題の下の補足、`action`は下の操作、`to`と`onPress`は札全体を押したときの行き先と処理（どちらか1つ）。`PaperPreview`は紙（A4の縦）の見た目の枠で、子を紙の幅で組んで縮める。PDFは`POST /v0/files:render`で作る
- `Diff`の`items`は行の差分（`same`、`added`、`removed`）、`Text`の`kind: 'unnamed'`はワークスペースの文言の「名前なし」、`kind: 'code'`は機械の文字（コマンド、ホスト名、ログ）、`kind: 'note'`は補足の文
- 入力の値（`TextField`、`LongTextField`、`MessageComposer`の`value`）は20000字まで、ほかの文字は4000字まで。`maxLength`は入力の字数の上限、`inserts`は差し込み（`items`の`value`をワークスペースがカーソルの位置へ入れて`onChange`で返す）。`LongTextField`の`readOnly`は写すだけの文
- `DetailScreen`、`EditScreen`、`SettingsScreen`、`ListDetailScreen`の`back`は見出しの戻る（`label`と、行き先`to`かメニューのページの下のパス`path`）。`ListDetailContent`の一覧へ戻るはワークスペースが描く
- `SettingsSection`の`save`と`status`は節の保存と読み込みで、ワークスペースが節の保存を画面の1つの保存の帯にまとめる。マニフェストの`settings`の`area: 'app'`の画面は、根の`SettingsSection`を、アプリの設定のページのマニフェストの設定の欄の後に節として描く
- `DetailScreen`と`ListDetailContent`に`collection`（コレクションのIDか`@end_users`）と`record`（レコードのID）を渡すと、ワークスペースがその場所のほかのアプリの`record.panel`を本文の後に足す
- `record.tab`の画面は根に`Section`、`DetailScreen`か`EditScreen`を描く。`DetailScreen`と`EditScreen`は見出しの題、札、操作、保存の帯、知らせ、読み込みの状態を持ち、戻るとタブはワークスペースがレコードの画面の見出しから描く（木の`back`と`views`は使わない）。`Section`はワークスペースが登録の表示名の見出しの下に描く。`@end_users`はエンドユーザーの詳細のタブで、見出しは詳細が持つ
- マニフェストの`ui`の`page`で`collection`と`list: true`を書いたページは、画面のコードが根の`ListScreen`で一覧だけを描く。文脈の`collection`はそのコレクションのIDで、`ListScreen`の`collection`に渡すとほかのアプリの列と操作が足される。行と追加は`record`の行き先（`id`が`null`は作成）でワークスペースの標準の詳細と作成へ移る
- `record.edit`の画面は、根の`RecordEditActions`（見出しの主の操作`primary`、副の操作`actions`、帯の知らせ`notices`）か`EditContext`（横の欄のタブ。`label`と件数`count`）を描く。編集中のレコードの状態は`useRecordEdit()`、値は`useValues()`で読み、操作は`bridge.recordEdit(action)`で頼む
- `record.editor`の画面は、根の`EditorScreen`（中央の本文）と`EditAttributes`（左の列）、`EditContext`（右の列）を描く。`RecordField`（項目の標準の入力。本文のエディタも`field`で指す）と`SitePreview`（サイトの表示のプレビュー）は`EditorScreen`の中だけに置け、ワークスペースが編集中のレコードの`field`に結んで描く。見出し、公開の帯、保存はワークスペースが持ち、値は`useValues()`で読み、変更は`bridge.setValues`で頼む
- `field.aid`の画面は、すべてのコレクションの編集の画面で見えないまま開く。文脈の`collection`は編集中のコレクション、値は`useValues()`で読み、根の`FieldAidNotes`の`items`に項目ごとの補助の文（`{ field, description, tone? }`、`tone`は`warn`だけ）を描く。ワークスペースが項目の補足に出す。補助のないコレクションでは空の`items`を描く
- ホスティングするアプリの`list.filter`は画面を持たない。宣言に選択肢`options`（`{ value, label }`）と、GETのルート`route`を書く。ルートはqueryの`collection`と`value`を受け、一覧に出す順のレコードのIDを`{ ids }`で返す（`LIST_FILTER_IDS_MAX`件まで、要求者の権限で判定）
- ダイアログで開く画面（`list.action`、`dialog`、`channel.create`、`channel.delete`、`record.create`、`record.delete`、`openDialog`）は、根に`Form`か`Dialog`を描く。根の`Dialog`はワークスペースのダイアログの枠の題（`label`）、進み具合（`progress`）、下端の操作（`submit`、前の段へ戻る`back`、副の操作`actions`）になる。枠の閉じるはワークスペースが描く
- `record.create`の画面は、一覧の追加（宣言の`edit`が`true`なら行を開いたときも）でダイアログに開き、`Form`を描く。文脈の`collection`はコレクション、`record`は編集するレコード（作成は`null`）。保存したら`bridge.closeDialog({ id })`で返し、`open: true`を付けるとワークスペースがそのレコードの画面を開く
- `record.delete`の画面は、一覧の行の削除でダイアログに開き、`Form`を描く。文脈の`record`は消すレコード、`dialog.data.label`はその表示名。削除したら`bridge.closeDialog({ deleted: true })`で返す。`channel.delete`の画面も同じ形で、チャネルの詳細の削除でダイアログに開く（文脈の`channel`は消すチャネル、`dialog.data.label`はその名前）
- `channel.detail`の画面は、チャネルの詳細のタブに根の`Section`を描く。文脈の`channel`は開いたチャネルのID。`SecretField`はこの画面だけに置ける秘密値の入力で、`secret`はチャネルの種類の`secrets`のキー。値は画面のコードに渡らず、ワークスペースがチャネルの秘密値へ直に保存し、入れたかどうかを`onChange`の真偽の値で返す。`channel.tab`の画面は、`key`の種類（ほかのアプリの種類でもよい）のチャネルの詳細に足すタブで、`channel.detail`と同じ文脈で根の`Section`を描く（`SecretField`は置けない）。ワークスペースは種類の画面のタブの後に、`channel_kinds`の宣言から名前、既定、設定（文字、数、真偽、選択）、接続、秘密値の標準の設定のタブを描く。`channel.create`の画面はダイアログで開き（`channel`は`null`）、根の`Form`を描いて、作ったチャネルのIDを`bridge.closeDialog({ id })`で返す
- `CalendarView`は日、週、月、リストのカレンダー。移動の行の題、今日、前と次はワークスペースが描き、日付を`onDateChange`に返す。予定は`items`で、終日の`date`と`endDate`か、時刻つきの`at`と`endAt`（UTCの時刻）を持ち、400件まで。`category`は`categories`の`id`、`description`は札の補足。`empty`は予定のないときに本文の代わりに描く空の状態

## 画面の読みと書き込み（0.57.0から）

ホスティングするアプリの画面は、橋渡しのAPIの読みと書き込みを`@tunasand/sdk/app/screen`の口で行う。

```tsx
import { Button, Cell, DataApiError, LIST_START, listCursorOf, type ListPage, listPagingOf, ListScreen, Row, Table, useApiRead, useApiWrite, useBridge } from '@tunasand/sdk/app/screen';
import { useState } from 'react';

type Booking = Readonly<{ id: string; label: string; status: string }>;

function Bookings({ view }: Readonly<{ view: string }>) {
  const bridge = useBridge();
  const [position, setPosition] = useState(LIST_START);
  const list = useApiRead<ListPage<Booking>>({ path: `/apps/booking/views/${encodeURIComponent(view)}`, query: { cursor: listCursorOf(position) ?? undefined }, keepPrevious: true });
  const attendance = useApiWrite<Readonly<{ id: string; status: 'attended' | 'no_show' }>>({ method: 'POST', path: ({ id }) => `/apps/booking/bookings/${encodeURIComponent(id)}:attendance`, body: ({ status }) => ({ status }) });
  const forbidden = list.error instanceof DataApiError && list.error.code === 'forbidden';
  return (
    <ListScreen label="予約" status={list.status} empty={{ label: forbidden ? '見る権限がありません' : '予約はありません' }} paging={listPagingOf(position, list.data, setPosition)}>
      <Table label="予約" columns={[{ id: 'label', label: '予約' }, { id: 'attendance', label: '出欠' }]}>
        {list.data?.data.map((b) => (
          <Row key={b.id} id={b.id}>
            <Cell>{b.label}</Cell>
            <Cell>
              <Button label="来店" pending={attendance.pending} onPress={() => void attendance.run({ id: b.id, status: 'attended' }).catch(() => bridge.toast('記録できませんでした', 'danger'))} />
            </Cell>
          </Row>
        ))}
      </Table>
    </ListScreen>
  );
}
```

- 読みの結果は`Read<T>`（`data`、`error`、`status`、`fetching`、`refetch`、`set`）
  - `status`は部品の`status`に渡す。失敗は`error`、読む前と`keepPrevious`で前の値を出している間は`loading`、同じkeyの読み直しは`ready`のまま`fetching`が`true`
  - `data`は最後に読めた値で、失敗の後も残る。`error`は最後の失敗で、2xx以外の応答は`DataApiError`（`status`、`code`、`params`、`issues`。`@tunasand/sdk/api`と同じ型）
  - `set(value)`と`set((current) => next)`は読んだ値を書き換える（楽観的な更新）。次の読みで読んだ値に戻る
- `useApiRead({ method?, path, query?, body?, enabled?, keepPrevious?, refetchInterval? })`は橋渡しのAPIの読み。`path`は`/api/`の下で`?`を含めず、問い合わせは`query`（配列は同じ名前を並べ、`undefined`は送らない）で渡す
  - keyはSDKが`['tunasand.api', ...パスの区切り, { method, query, body }]`で作る。最後の区切りの`:verb`は別の区切りにし、区切りは復号する。`query`の並びは問わない
  - keyの変化と画面の終わりで依頼を取り消し、古い応答を捨てる（ワークスペースの側の実行は止まらない）
  - POSTの読み取り（`:query`、`:count`、検索）は`method: 'POST'`で読む。読みはほかの読みを読み直さない
  - `enabled: false`の間は読まず`loading`のまま、`keepPrevious`はkeyを変えた後も読めるまで前の値を出す、`refetchInterval`はミリ秒の周期で読み直す
- `useApiReads([...])`は`useApiRead`の指定の並びを読み、同じ順の`Read`の並びを返す
- `useApiFetch()`は押した時の読みで、1回読んで結果を待つ関数を返す。`const fetch = useApiFetch();`の後に`await fetch<T>({ method?, path, query?, body?, cached? })`で呼ぶ
  - 問い合わせは`useApiRead`と同じで、keyも同じ。読んだ値は同じkeyの`useApiRead`に反映される（保持を共にする）
  - 常に読む。`cached: true`なら同じkeyの読めた値があるとき、読まずにその値を返す
  - 2xx以外の応答は`DataApiError`で拒む。画面のセッションの終わりで読み中の依頼は拒み、後の応答は捨てる。同じkeyの`useApiRead`が外れても取り消さない
  - 開いている間に画面が出す値は`useApiRead`、イベントの中で結果を受けて次へ進む読み（確認してから書き込む、書き込みの前に最新を読む）は`useApiFetch`
- `useRead(key, load, options?)`は橋渡しのAPIの外の読み。keyは`[資源の名前, ...引数]`（`'tunasand.'`で始まるkeyはSDKの読み）で、`load(signal)`は`signal`を依頼に渡す
- `useApiWrite({ method, path, body?, invalidates? })`は書き込みで、`{ run, pending, pendingOf, error }`を返す
  - `path`は入力から作る関数でもよい。本文は`body(input)`、`body`がなければ入力（`DELETE`は本文を送らない）
  - `run(input)`は応答の本文を返し、失敗は`DataApiError`で拒む
  - 成功の後にセッションのすべての読みを読み直す。`invalidates: [path, ...]`はそのパスの区切りの前方一致の読みだけにする。読み直すまで`pending`が`true`
  - `run`を並べて流したとき、`pending`はどれかが動いている間`true`で、すべて終わると`false`。`error`は最後の失敗
  - `pendingOf(input)`は入力が構造として等しい`run`が動いている間`true`。行ごとの操作の実行中の表示に使う（`write.pendingOf({ id })`。`pending`は画面全体で1つ）。入力は`run`に渡す値と同じ形で渡す
  - `reload`をpropsで渡さない。`openDialog`の結果を受けた側は自分の読みの`refetch`で読み直す（ダイアログは別のセッション）
- `readsStatusOf(reads)`は複数の`Read`の`status`をまとめる。1つでも`error`なら`error`、なければ1つでも`loading`なら`loading`、なければ`ready`（読みがなければ`ready`）
- `useDisplayNames(ids, { kind })`はIDの表示名（`ids`が空なら読まず、変わる間は前の名前を出す）、`useCan(areas)`は見ている人が操作できる領域。どちらも`Read`を返す
- 一覧のページは`ListPage<T>`（`{ data, next_cursor }`）、送りは`LIST_START`、`listCursorOf`、`listPagingOf`で、`@tunasand/sdk/api`と同じもの
  - 位置`ListPosition`は読んだページごとの`{ cursor, offset }`の並び。`listCursorOf(position)`が今のページを読む`cursor`で、`listPagingOf(position, page, setPosition)`が部品の`paging`の値（`start`と`end`は1から数えた行の位置、空のページは0。前と次のページがあるときだけ`onPrevious`と`onNext`）
  - 始めの位置は前のページの行の数から決まるので、最後のページが短くてもずれない。絞り込みと検索を変えたら`setPosition(LIST_START)`で始めに戻す

読みの形ごとの書き方:

| 今の読み | 書き方 |
| --- | --- |
| keyと`reload`で`load`を流す`useLoad`（前の値を出して`loading`にする） | `useApiRead({ path, query, keepPrevious: true })`。読み直しは書き込みの`useApiWrite`が行う |
| `load`が`null`なら流さない`useLoad` | `useApiRead({ ..., enabled: 条件 })` |
| 失敗の`forbidden`の印を持つ`useLoad` | `read.error instanceof DataApiError && read.error.code === 'forbidden'` |
| 表示名と権限の読み（`bridge.displayNames`、`bridge.can`） | `useDisplayNames(ids, { kind })`、`useCan(areas)` |
| 前の読みに依る読み（一覧にない回答の`get`） | `useApiRead({ path, enabled: 前の読みから決まる条件 })` |
| 押した操作の中で結果を待つ読み（確認のGET、GETしてからPATCH） | `const fetch = useApiFetch();`、`await fetch<T>({ path })` |
| レコードごとの読みの並び（`Promise.all`） | `useApiReads(ids.map((id) => ({ path: … })))` |
| 橋渡しのAPIの外の読み（関数） | `useRead([資源の名前, ...引数], (signal) => load(signal))` |
| 周期の読み直し（`setTimeout`、`setInterval`の`reload`） | `refetchInterval`（ミリ秒。止めるときは`undefined`） |
| カーソルの並びのページ送り（`cursors`の`useState`） | `useState(LIST_START)`、`query: { cursor: listCursorOf(position) ?? undefined }`、`paging={listPagingOf(position, read.data, setPosition)}` |
| 楽観的な更新 | `read.set((current) => …)`の後に`write.run(input)`。失敗したら`read.refetch()` |
| 古いメッセージを足す所（`MessageLog`の`onOlder`） | 読んだカーソルの並びを`useApiReads`で読み、ページの`data`をつなぐ |
| 書き込みの`pending`と`busy`の`useState` | `useApiWrite`の`pending`。行ごとの実行中は`pendingOf(入力)` |
| 複数の読みの状態（失敗、読み込み中、済みの順） | `readsStatusOf([a, b])` |
| 書き込みの成功の後の`reload` | なし（`useApiWrite`がセッションの読みを読み直す） |

## 公開のAPIの呼び出し（0.49.0から）

アプリのサーバーと画面、アカウントの資格のトークンのツールが、公開のAPI（`/v0`）を呼ぶ。関数と型は`openapi/workspace.json`の`/v0`の操作から生成し、名前は操作のIDとする。

```ts
import { createApiClient, getCollectionRecord, listCollectionRecords, type ListPage, updateCollectionRecord } from '@tunasand/sdk/api';

// 接続はアプリのサーバーの ctx.workspace か、ワークスペースが画面に渡すクライアント
const client = createApiClient(ctx.workspace);
const page = (await listCollectionRecords({ client, path: { collection: 'post' }, query: { perspective: 'latest', filter: { status: 'open' }, limit: 20 } })) as ListPage;
const record = await getCollectionRecord({ client, path: { collection: 'post', id: page.data[0]!._id } });
await updateCollectionRecord({ client, path: { collection: 'post', id: record._id as string }, body: { title: '新しい件名', _version: record._version } });
```

- 関数は応答の本文を返す。失敗は`DataApiError`（`status`、`code`、`params`、`issues`、`requestId`）を投げ、`apiFailureResponse`でアプリのルートの応答にできる
- 一覧の絞り込みは操作の`query`の型のキー（例`'filter[status][eq]'`）で送る。コレクションのレコードの一覧は`filter`の入れ子（`{ date: { gte: '2027-01-01' } }`）で送る
- ほかのアプリの経路（`/v0/apps/<名前空間>/...`）: `callAppOperation`は、アプリが`exported: true`で公開のAPIに出した経路を呼ぶ
- 資格と権限は操作ごとに文書の説明のとおりとし、呼んだ人の権限で判定する

## ファイルの送信（0.50.0から）

`uploadFile`は、ブラウザーのファイルをライブラリーのファイルとして送る。ワークスペースとアプリの入力が同じものを使う。

```ts
import { uploadFile, uploadKeyOf, type UploadResumeStore } from '@tunasand/sdk/api';

// 再開の対応の置き場は呼ぶ側が決める（ここでは sessionStorage）
const resume: UploadResumeStore = {
  get: (key) => sessionStorage.getItem(`upload:${key}`),
  set: (key, id) => sessionStorage.setItem(`upload:${key}`, id),
  delete: (key) => sessionStorage.removeItem(`upload:${key}`),
};

const controller = new AbortController();
const file = await uploadFile(ctx.workspace, input.files[0]!, {
  audience: 'self',
  signal: controller.signal,
  resume,
  onProgress: ({ bytes, bytesTotal, parts, partsTotal }) => update(bytes / bytesTotal, `${parts}/${partsTotal}`),
});
```

- 大きさ: `FILE_SIZE_MAX`（10MB）までのライブラリーのファイルは`createFile`の1回の要求で送り、それより大きければ分割で送る。用途`purpose: 'import'`（インポートの元の一時のファイル）は常に分割で、`upload`を持つファイルを返す
- 分割: `POST /v0/files:upload`で開き、部分を`UPLOAD_CONCURRENCY`（3）並列で送り、`:complete`で結合し、ライブラリーのファイルになるまで読んで返す。部分の送り先は、署名つきURLなら直に、APIの中継なら`ApiClient`で送る
- 進み: `onProgress`が`{ bytes, bytesTotal, parts, partsTotal }`を渡す（届いた部分を含む）。署名つきURLの部分は`XMLHttpRequest`の送信の進みでバイトごとに、APIの中継は`ApiClient`の`fetchUpload`があればそれで、なければ部分が届くごとに進む。`XMLHttpRequest`のない環境は部分が届くごとに進む
- 送り直し: 失敗した部分だけを、指数の待ち（既定は0.5秒から2倍、8秒まで、初回を含め5回）で送り直す。送り先の期限切れは`:sign`で作り直す。`retry`で回数と待ちの初めを替えられる。送り直さない失敗（ほとんどの4xx）はすぐ止まる
- 取り消し: `signal`を中止すると、送信を止め、届いた部分を`:abort`で消し、再開の対応を消す。`signal`の理由（既定は`AbortError`）で失敗する
- 再開: `resume`は再開のキー（`uploadKeyOf(file)`。名前、大きさ、`lastModified`）とアップロードのIDの対応で、保存先はSDKが決めない。取り消し以外で途中で止まったとき対応は残り、同じファイルでもう一度呼ぶと、サーバーが返す`received`の続きから送る。サーバーに残っていないアップロードは新しく開く
- 失敗: 部分の送り直しの上限を超えた直の送り先は`UploadError`（`code: 'part_failed'`、`status`、`part`）。ほかのAPIの失敗は`DataApiError`。サーバー側の処理の失敗は`upload_failed`、完了の後の処理が10分で終わらなければ`processing_timeout`
- `ApiClient`の`fetchUpload`: 中継の部分の送信の進みを出したいクライアントが足す任意の関数（`fetch`と同じ引数と、送ったバイト数を受ける関数）
- 寸法: 画像の寸法は呼ぶ側が測らず、本体が先頭のバイトから測る（`POST /v0/files`もこれと同じで、`width`と`height`を送る必要はない）
- `via`: ファイルの出どころ（`browser`、`api`、`ai`など。記録だけで、既定は`api`）

## プレビュー

- Tunasandはプロジェクトのサイトのオリジンへ、公開のページと同じパスでリクエストを送信し、`Authorization: Bearer`に読むバージョンの選択のチケット（`tns_pt_`、期限は5分）を付ける
- サイトはチケットを配信APIの`Bearer`にして`perspective=latest`で読む。チケットの署名はサイトでは検証できないので、配信APIが受け付けたとき（401でないとき）だけ、届いた書きかけの値を描く
- 最新のバージョンを重ねるのはチケットの対象のレコードだけで、ほかのレコードは公開中のバージョン
- 書きかけの値の画像: 配信APIの1件と同じ値（`id`・`kind`・`url`・`width`・`height`・`alt`・`hotspot`・`crop`）に参照の`file`を足した形（0.17.0から）

```ts
import { perspectiveTicketOf } from '@tunasand/sdk/site/preview';
import { createDeliveryClient, recordsPath } from '@tunasand/sdk/site/delivery';

const ticket = perspectiveTicketOf(request);
if (!ticket) return new Response(null, { status: 401 });
const client = createDeliveryClient((path, init) => env.API.fetch(`${base}${path}`, { ...init, headers: { authorization: `Bearer ${ticket}` } }), { perspective: 'latest' });
// 先に配信APIで読み、401（偽の転送）なら描かない
const article = await client.find(recordsPath('article', slug));
```

## 外部関数・Webhookの受け手

- 署名: 送信の署名（ヘッダーは[Standard Webhooks](https://www.standardwebhooks.com/)の`webhook-id`、`webhook-timestamp`、`webhook-signature`と、`webhook-key-id`。署名の版は`tns1`、方式はML-DSA-65）。Webhookの`webhook-id`は本文の`id`と同じで、再送でも変わらない
- 公開鍵: プロジェクトのワークスペースの「設定 → 連携」の登録に表示する署名の公開鍵のURL（JWKS）。秘密の値は要らない
- 検証: `verifySignedRequest(request, { jwksUrl })`。JWKSはURLごとにキャッシュし、知らない`kid`で取り直す。Web CryptoがML-DSA-65を持つこと（Nodeは24.7以上、Cloudflare Workersは互換フラグ`webcrypto_modern_algorithms`）
- 外部関数の本文: `collection`と`record`はWebhookと同じ`{ id, slug }`（一覧の列は`records`）、`values`はレコードの値で、参照の値は`{ _id, _slug }`。コレクションを名前で分けるときは`collection.slug`
- 外部関数のレスポンス: `issues`（と保存前の検査の`values`）だけを持つJSON。知らないキー（0.3.0までの`problems`を含む）はレスポンスの形の誤りで、登録の失敗の扱い（`block`なら操作を拒否）になる

```ts
import { type PublishCheckRequest, verifySignedRequest } from '@tunasand/sdk/app/integrations';

if (!(await verifySignedRequest(request, { jwksUrl: env.TUNASAND_SIGNING_KEYS_URL })).ok) return new Response(null, { status: 401 });
const body = (await request.json()) as PublishCheckRequest;
```

- 検査だけの実行: 提出・公開前の検査（`publish_check`）の本文の`dry_run`が`true`なら、提出・公開をせずに結果だけを見る依頼（MCPの`check_record`など、0.15.0）
  - レコードは書きかけでもよい。返した`issues`は提出・公開を止めず、人とAIに見せるだけ（`severity: 'warning'`の結果は検査だけの実行でだけ見せ、提出・公開も止めない）
  - 重い検査（引用の検証など）を`dry_run`のときだけ足してよい。時間切れ（1件3秒）は同じ
  - `issues`の`message`はそのままAIと画面に出るため、秘密の値・内部のURLを含めない

```ts
if (body.hook === 'publish_check' && body.dry_run) issues.push(...(await verifyQuotes(body.values)));
```

- ホスティングするサイトのコードは、外部関数の登録を使わず、マニフェストの`checks`で受ける検査を宣言する（0.13.0から）。管理者の同意の後、Tunasandが割り当ての有効なデプロイのコードを呼び出しの種類`check`で呼ぶ
  - 宣言: `checks: [{ "collection": "<スラッグ>", "hook": "save_check" | "publish_check", "on_error": "block" | "pass" }]`。`hosting`の宣言が要る。失敗時の扱いを変えると再同意を求める。インストールが作ったコレクションの検査は同意を要さない
  - 呼び出し: `name`は時点、`input`は外部関数の本文（`SaveCheckRequest`、`PublishCheckRequest`）と同じ形。答えは`{ issues, values }`で、`values`はレコードの保存の前の検査の補正だけ（なければ`null`。公開の前の検査では使わない）
  - 時間（1件3秒、操作1回の合計5秒）と失敗の扱いは外部関数と同じ。署名の秘密値は要らない

- Webhookの重複: 失敗した送信は同じ本文で再送する。本文の`id`（イベントのID）を処理済みとして保存し、同じ`id`は処理せずに2xxを返す

## Webhookの本文

本文はStandard Webhooksの形`{ type, timestamp, data }`で、バージョンを持たない（0.8.0から）。

```json
{ "type": "record.published", "timestamp": "2026-11-12T00:00:00.000Z", "data": { "collection": { "id": "<UUID>", "slug": "column" }, "record": { "id": "<UUID>", "slug": "…" } } }
```

- ヘッダー: `webhook-id`はイベントのID（再送しても同じ値、重複の除去に使う）、`webhook-timestamp`は送信の時刻、`webhook-signature`は署名（鍵のある登録だけ）。`webhook-id`と`webhook-timestamp`は署名のない登録にも付く
- `type`: イベントの短い名前。`timestamp`: イベントの日時（再送しても同じ値）
- `data`: レコードのイベントはすべて`{ collection: { id, slug }, record: { id, slug, previous_slug? } }`で、識別の情報だけを持つ（題、操作した人、レコードの値は持たない）。コレクションは`data.collection.id`で判断する（スラッグを変えても`id`と`type`は変わらない）。同期と突き合わせは`record.id`で行い、今の値は配信APIで取得する
- 編集のイベント: `record.submitted`（レビューの依頼）・`record.published`（公開）・`record.unpublished`（非公開）・`record.rejected`（差し戻し）
- データの変更のイベント: `record.created`（作成）・`record.updated`（更新）・`record.deleted`（削除）。`previous_slug`は`/changes`と同じで、消したコレクションの`collection.slug`は`null`。受け手は配信APIで今の値を取り直し、取れなければ削除として扱う（順序が入れ替わって届いても最後の状態にそろう）。記録は変更の一覧（`/changes`）と同じで、編集機能のないコレクションにも届く。公開の管理があるコレクションの下書きの更新と、公開中のレコードの編集中のバージョンの保存は届かない（編集中のバージョンを公開すると`record.updated`と`record.published`）
- 名前つきのイベント（エンドユーザー・インポート・アンインストール）: `type`は定義の名前（`end_user.deleted`など）で、`data`はイベントの値
- アンインストールのイベント`installation.deleted`: Webhookを持たせたインストール（チャネルかアプリ）をアンインストールしたときに、購読によらず1回だけ届く（失敗は再送）。`data`は`{ installation_id, app_id }`だけ（旧い形のインストールの`app_id`は`null`）。このイベントの後、そのインストールのWebhookには何も届かない
- フォームの送信の受付`form.submitted`: `data`は`{ collection: { id, slug }, record: { id, slug } }`で、送信の値を持たない
- 購読: ワークスペースの「設定 → 連携」で、送る操作と対象のコレクションを別々に選ぶ。編集のイベントは「選んだ操作 × 選んだコレクション」で届く
- インストールの単位: 追加のときにチャネル（鍵のサイト）かアプリのインストールを選ぶと、そのインストールの同意の内のコレクションとイベントだけが届き、アンインストールすると止まる

```ts
import type { WebhookBody } from '@tunasand/sdk/app/integrations';

const body = (await request.json()) as WebhookBody;
if (body.data.collection.slug === 'part' && body.type === 'record.published') await revalidatePart(body.data.record.id);
```

### 受け手の移行（0.7.0以前の形から）

0.8.0で本文を`{ version, id, event, collection, item, by, at }`と`{ version, id, type, created_at, data }`から`{ type, timestamp, data }`にした（移行の期間なし、Tunasandと同じ日に受け手を出す）。

1. SDKを0.8.0にする。`WebhookVersion`は廃止
2. 受け手の分岐を`body.type`（`record.published`など）と`body.data`に直す。重複の除去は本文の`id`からヘッダーの`webhook-id`に、日時は`at`・`created_at`から`timestamp`に
3. ワークスペースの「設定 → 連携」の「テストの送信」と「送信の記録」で受け手の成功を検証する。Tunasandの更新の前に予定された再送は、旧い形の本文のまま届く

### microCMSのWebhookとの対応

キーの名前はTunasandの語彙のまま（コレクションは`collection`）。

| microCMS | Tunasand | 備考 |
| --- | --- | --- |
| `service` | （なし） | 送信先のURLと署名の鍵がプロジェクトごと |
| `api`（APIのエンドポイント名） | `data.collection.slug`（コレクションのスラッグ） | |
| `type`（`new`・`edit`・`delete`） | `type`（`record.created`・`record.updated`・`record.deleted`） | 編集のイベント（`record.submitted`・`record.published`・`record.unpublished`・`record.rejected`）は別に選ぶ |
| `id`（コンテンツID） | `data.record.id` | イベントのIDはヘッダーの`webhook-id`（重複の除去に使う） |
| `contents`（前後の全内容） | `data.record`（IDとスラッグ） | 中身の選択は #494の決定（3）で追加の予定、今は配信APIで取得 |

### 削除のエンドポイント（登録簿のアプリ）

エンドユーザーの個人の情報の能力（`@end_users`の操作、機密の操作）を求めるアプリは、マニフェストに`deletion_url`（https）を書かないと登録できない。

- 届くイベント: `installation.deleted`（アンインストールしたとき）と、動いているインストールへの`end_user.deleted`。本文は名前つきのイベントの形（`{ type, timestamp, data }`）
- 署名: 送信の署名（外部関数・Webhookの受け手と同じ）。鍵はインストールごとにTunasandが導き、公開鍵は`<公開のAPIの基点>/signing-keys/<インストールのID>`のJWKSで配る
- 宛先のオリジンは同意の画面に送信の宛先として出る。同意していないバージョンのエンドポイントへは送らない
- 届けるのは送信の試みと記録（再送、レスポンス）までで、受け手で削除が済んだことはTunasandが保証しない

## 外の画面の受け手

- 見ている人と文脈の証明は、画面のトークン（下の「画面のトークン」）だけで運ぶ。読み込み先のURLに文脈は付かない
- スロット: 画面のトークンの`slot`はマニフェストのスロット名（型`EmbedSlot`）。`record.panel`（コレクションの編集画面のパネル、`collection`と`records`にコレクションと開いているレコード）か`page`（運用のメニューのページ、管理者だけ、`collection`はnull）など

### 橋渡しのSDK（0.24.0から）

外の画面のブラウザの側で、ワークスペースの一部のように動くためのエントリポイント。

```ts
import { connectBridge } from '@tunasand/sdk/app/bridge';

const bridge = await connectBridge({ expectedOrigins: ['https://<ワークスペースのホスト名>'] });
bridge.applyTheme(); // ワークスペースの色と書体を CSS の変数（--theme-accent など、実験的）で当てる
bridge.context; // プロジェクト、置き場所、コレクションとレコード、見ている人の ID とロール、深いリンクのパス
bridge.context.region; // プロジェクトの通貨 currency（jpy など）と時間帯 timeZone（Asia/Tokyo など）
const token = await bridge.sessionToken(); // 1分の画面のトークン（下の「画面のトークン」）
await fetch('/api/progress', { method: 'POST', headers: { authorization: `Bearer ${token}` } });

await bridge.navigate({ kind: 'record', collection: 'news', id: 'a1' }); // ワークスペースの中の遷移
await bridge.history('students/3'); // メニューのページの中の遷移をワークスペースの URL にコピーする（/embeds/<id>/students/3）
bridge.on('route', ({ path }) => { /* ワークスペースの側で戻るなどをした */ });
await bridge.toast('保存しました');
if (await bridge.confirm('この行を外しますか', { danger: true })) { /* … */ }
if (await bridge.confirm('取り消した行は戻せません', { label: '入金の取消', confirmLabel: '取り消す', danger: true })) { /* … */ } // 見出しの既定はアプリ名
await bridge.open('https://example.com/help'); // 新しいタブ（ワークスペースが行き先を出して確認する）
const opened = await bridge.open(`mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}`); // メールのソフトの下書き（ワークスペースが宛先を出して確認し、断られたら false）
await bridge.setValues({ parts: ['a', 'b'] }); // パネルだけ、コレクションの項目だけを反映
const picked = await bridge.openDialog({ path: 'pick', data: { ids } }); // 同じ登録の画面をダイアログで（人が閉じたら null）
// ダイアログの中: bridge.context.dialog?.data で受け、await bridge.closeDialog({ id }) で返す
// 開けないとき: ほかのダイアログ（ワークスペースのパネルなど）の間とダイアログの中は forbidden、1分に5回を超えたときと人が閉じた後3秒は rate_limited。confirm と open もほかのダイアログの間は forbidden、10秒に3回まで
const sent = await bridge.openAppDialog({ app: 'messaging', key: 'send', data: { endUsers: ids } }); // ほかのアプリの公開のダイアログ（入っていないときと権限がないときは forbidden）
const names = await bridge.displayNames(accountIds, { kind: 'account' }); // 既定はエンドユーザー、account は見ている人が読めるアカウント
const image = await bridge.upload(blob, { audience: 'public', name: 'menu.png' }); // ファイルを渡し、ワークスペースが作ったファイルの ID と名前を返す（frame の画面と部品の画面の両方。10MB、1分に10回まで。file.create の能力が要る）
const allowed = await bridge.can(['admin']); // 見ている人が領域の操作をできるか（アプリの経路の area と同じ語。表示の出し分けだけで、判定はサーバーの経路）
// 語は admin、project、settings:<領域>、manage:<チェック>（スキーマの管理は manage:schema。権限の表の対象と同じ語）。操作（ボタン、見出しの操作、メニューの項目）の requires に同じ語を書くと、持たない人には host が無効にして標準の理由を出す
await bridge.authorizeConnection('google.search', ['search_site']); // 押した操作の中で。外部のアカウントの接続の認可を新しいタブで始める（人とアプリの能力の両方に settings:integrations の update が要る）
await bridge.navigate({ kind: 'end_user', id: endUserId }); // エンドユーザーの詳細
await bridge.navigate({ kind: 'app_page', app: 'conversations', page: 'inbox', path: conversationId }); // アプリの短い名前とページの key で指すページ（ほかのアプリのページも指せる）
await bridge.navigate({ kind: 'record', collection: 'articles', id, tab: { app: 'seo', key: 'search' } }); // レコードの画面のアプリのタブ（アプリの短い名前と record.tab の key）
await bridge.navigate({ kind: 'channel_create', channel_kind: 'email' }); // チャネルの種類の作成のダイアログ
await bridge.navigate({ kind: 'settings', area: 'integrations' }); // 設定の領域の画面（BRIDGE_SETTINGS_AREAS）
await bridge.navigate({ kind: 'installation', app: 'line' }); // アプリの短い名前のインストールの詳細
await bridge.recordEdit('reject', { note }); // 編集の画面だけ。ワークスペースが編集の画面の差し戻しを行い、済んだら true
```

- 見た目のテーマ（実験的）: 名前は`accent`、`text`、`muted`、`surface`、`border`、`radius`、`font-family`、`font-size`。ワークスペースの見た目の作り直しで変わるので、`var(--theme-accent, #9a141b)`のように既定を付けて使う
- 高さ: 既定でbodyの大きさを送る（`autoResize: false`で止め、`bridge.resize(px)`で送る）
- 深いリンク: メニューのページはワークスペースの`/embeds/<id>/<パス>`で開くと、登録のURLの下の`<パス>`を読み込む（クエリつき、登録のURLの外には出ない）
- 文脈`bridge.context`は表示の補助で、信頼の根拠にしない。サーバーは画面のトークンを検証する
- 画面のサーバーは`Content-Security-Policy: frame-ancestors https://<ワークスペースのホスト名>`で、ワークスペースの外から枠に入れられないようにする
- 自分のCookieで人を覚えない（iframeの中のCookieは第三者のCookieで、Safariは拒み、Chromeは分割する）。アカウントの認証情報の関数は後のバージョンで足す
- ワークスペースのログインや秘密の入力を、画面の中で求めない
- 失敗: 依頼は`BridgeRequestError`（`code`は`unsupported`、`invalid`、`forbidden`、`rate_limited`、`failed`）、握手は`BridgeConnectError`（iframeの外、10秒の時間切れ）

### 画面のトークン（0.11.0から）

画面のサーバーが、見ている人とアプリを検証するための1分のJWT。`bridge.sessionToken()`で受け、自分のサーバーへのリクエストの`Authorization: Bearer`に付ける。

```ts
import { verifySessionToken } from '@tunasand/sdk/app/integrations';

const claims = await verifySessionToken(token, { clientId: '<インストール済みアプリの ID>', issuer: 'https://<プロジェクトの ID>--api.tunasand.app' });
if (!claims) return new Response(null, { status: 401 });
```

- 署名はプロジェクトの鍵のML-DSA-44で、公開鍵は`issuer`の`/.well-known/jwks.json`から取得する。秘密の値は要らない
- 実行環境: Web CryptoがML-DSA-44を持つこと。Nodeは24.7以上、Cloudflare Workersは互換フラグ`webcrypto_modern_algorithms`が要る。持たない環境では`session_token_unsupported`の例外を投げる
- クレーム: `sub`は見ている人のID、`aud`はインストール済みアプリのID、`env`はプロジェクトのデータベースのID（クレームの名前は前の版のまま）、`slot`は画面の置き場所、`collection`は置き場所のコレクションのID（コレクションに付かない置き場所は`null`）、`records`は見ている人とアプリの両方が読めるレコードのID（開いているレコードか選んだレコード、100件まで）
- 画面のトークンで、APIは呼べない。APIを呼ぶときは、`exchangeSessionToken`（`@tunasand/sdk/api`）でアカウントのトークンに替える。クライアントの認証は登録簿のアプリの鍵で署名したアプリのJWTで、共有の秘密は使わない。登録簿のアプリのない外の画面の登録は交換できない

```ts
import { bearerClient, createApiClient, exchangeSessionToken, listCollectionRecords } from '@tunasand/sdk/api';

const result = await exchangeSessionToken({ base: 'https://<ワークスペースのホスト名>', appId: '<アプリの ID>', key: { jwk: privateJwk }, sessionToken: token });
if (result.ok) await listCollectionRecords({ client: createApiClient(bearerClient({ base: 'https://<ワークスペースのホスト名>', token: result.token })), path: { collection: '<コレクション>' } });
```

## 署名の鍵のローテーション

- 対象: Webhook・外部関数の登録ごとの鍵
- 受け手の設定は署名の公開鍵のURL（JWKS）だけで、ローテーションで変えない
- ワークスペースかMCPで「鍵をローテーション」すると、Tunasandは新しい鍵で署名し、前の公開鍵を7日間JWKSに残す。`verifySignedRequest`は知らない`kid`でJWKSを取り直す
- 「古い公開鍵を失効」で、期間の前に前の公開鍵をJWKSから外せる
