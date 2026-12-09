# AGENTS.md

Discord の times チャンネル1つを読むための Remote MCP Server（Cloudflare Workers）の開発ガイドです。利用者向けの説明は README.md にあります。

## 開発コマンド

ツールの版は `mise.toml` で固定しています。`mise install` の後、次のコマンドを使います。

| コマンド                                            | 内容                                                              |
| --------------------------------------------------- | ----------------------------------------------------------------- |
| `pnpm install --frozen-lockfile`                    | 依存のインストール                                                |
| `pnpm format` / `pnpm format:check`                 | oxfmt による整形と確認                                            |
| `pnpm lint` / `pnpm lint:fix`                       | oxlint（type-aware）。先に `pnpm types` を実行する                |
| `pnpm knip`                                         | 未使用のコード・export・依存の検出                                |
| `pnpm typecheck`                                    | `wrangler types` で runtime の型を生成してから `tsc --noEmit`     |
| `pnpm test`                                         | `@cloudflare/vitest-plugin` で Workers runtime 上の Vitest を実行 |
| `pnpm exec wrangler deploy --dry-run --outdir dist` | deploy せずにバンドルを確認                                       |

`worker-configuration.d.ts` は `wrangler types` の生成物で、Git では追跡しません。`Env` の型は `src/env.ts` に手で書き、値は zod で検証します。

`pnpm dev` で起動したローカルの Worker も Access の assertion を検証するので、assertion を付けないリクエストは `403` になります。Access を無効にする設定や分岐は作りません。

## 構成

```text
src/
  index.ts            Worker のエントリーポイント。Access の検証、設定の検証、MCP ハンドラーの配線
  access.ts           Cf-Access-Jwt-Assertion の検証（jose）
  env.ts              Env の型と Discord 設定の検証
  http-response.ts    403 / 500 と no-store の応答
  tools/              MCP の tool。1 tool 1ファイルと、入力スキーマ・結果・テキスト整形
  discord/            Discord REST API のクライアント、応答スキーマ、出力形への変換、スレッドの親確認
  testing/            テスト用のハーネスと Discord の応答の fixture
```

依存の向きは `index.ts → tools/ → discord/` です。`discord/` は MCP や Access を知らず、`tools/` は Access や環境変数を知りません。逆向きの import は `pnpm lint` がエラーにします（`oxlint.config.ts` の `overrides`）。

## 設計の判断基準

- 読めるチャンネルは環境変数 `DISCORD_CHANNEL_ID` の1つと、その下のスレッドだけです。tool の引数にチャンネル・サーバー・トークン・URL を足しません。スレッド ID を受け取る tool は、本文を取得する前に `discord/thread-scope.ts` で親チャンネルを確認します。
- Discord への通信は `discord/client.ts` の GET だけです。書き込み系の API や Gateway は使いません。
- 429 だけを、`retry_after` の分（上限5秒）待って1回再試行します。ほかのステータスは再試行しません。
- tool のエラーは `tools/result.ts` で、トークンや Discord の応答本文を含まない文に変換します。想定外の例外は握りつぶさずに投げ直します。
- 設定が不正なときは Discord へ接続せずに `500` を返します。既定値で補って動かすことはしません。
- tool の結果の文とエラーメッセージは英語、コメントは日本語で書きます。

## テスト

- テストは対象と同じ場所に `*.test.ts` で置きます。`discord/client.test.ts` は fetch と sleep を差し替えた単体テスト、`index.test.ts` と `tools/*.test.ts` は Worker の `fetch` を直接呼ぶテストです。
- Worker を通すテストでは `testing/harness.ts` の `mockFetch` で JWKS と Discord API だけに応答し、それ以外への通信はテストを失敗させます。
- Discord の応答は `testing/fixtures.ts` の実際の形に近い payload を使い、出力形とリクエストの URL・クエリ・ヘッダーを検証します。

## コミット

Conventional Commits 形式で、件名と本文は日本語で書きます（`feat: list_threads でアーカイブ済みスレッドを返す`）。1コミットに1つの目的を持たせます。
