# tunasand-sdk

`@tunasand/sdk`（npm）の公開のリポ。Tunasandの導入先のサイトとアプリ向けのSDKとCLI（`tunasand`）。使い方はREADME.mdと`docs/guide.ja.md`。

## 方針

- 本体（非公開のリポ）のコードを読まない。API の型とクライアントは`@tunasand/openapi`（`devDependencies`、npm）の文書から`openapi-ts`で`src/gen`に作る（追跡しない。`pnpm install`、型検査、ビルドで作り直す）
- 本体と重なる値（写しの組）は、本体の試験が照合する。写しを変えたら本体の側も合わせる
- CLI が呼ぶ操作と線の上の値は、`@tunasand/openapi`の文書に対する試験（`src/cli/openapi-contract.test.ts`）が確かめる。CLI の呼び先を足したら、その試験にも足す
- 入口は`package.json`の`exports`が正。入口を足す、改名する、消すときは`exports`と`publishConfig.exports`を揃える。入口の改名は互換を切るのでマイナーを上げる
- 版は`0.x`。互換を切る変更はマイナーで出す。`@tunasand/openapi`の版を上げるときは、READMEの「Supported API contract」も更新する
- 公開の内容に、導入先の名前、内部のホスト名、非公開のリポの文書や経路を書かない（コメントと文書を含む）。規則は`scripts/lib/dist-rules.ts`、値は`scripts/dist-rules.config.json`
- 道具は`mise.toml`で宣言し、全体の設定とPCに入っている道具に頼らない
- CHANGELOGは持たない。変更はコミットとリリースのタグで追う

## コマンド

- `mise install`、`pnpm install`
- `pnpm typecheck`: 生成、`tsc`（ソースと設定）
- `pnpm test`: vitest。試験は対象と同じディレクトリの`*.test.ts`、名前は期待値の文（「〜こと」）
- `pnpm build`: 生成、tsdown、`scripts/check-dist.ts`（dist の外部の依存、秘密と内部の情報、包みのファイル）
- `pnpm check:pack`: `pnpm pack`の包みの中身の検査（ビルドの後）

## 公開

- タグ`v<版>`を`main`の先頭に打つ（`package.json`の`version`と同じ）。`.github/workflows/publish.yaml`が検査して、npmのtrusted publishingとprovenanceで公開する。トークンは持たない
- npmのtrusted publisherは、このリポの`publish.yaml`に登録する（オーナーの操作）

## 書き方

- ソフトウェアの用語で書く。比喩、経緯、人名は書かない
- 和文と英数字の間にスペースを入れない
- コメントは最小限。意図は名前で表す
- READMEは英語で使う人向け。リポの中の文書とコメントは日本語の常体

## Git

- コミットはConventional Commitsのタイトル1行（例: `feat: 〇〇を追加`）。本文とトレーラーは付けない
- addは変更したファイルをパスで指定する（`git add -A`と`git add .`は使わない）
- force pushしない。push後の修正は追加のコミットで行う
