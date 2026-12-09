# discord-times-mcp

Discord の times チャンネル1つを、MCP クライアントから読むための Remote MCP Server です。Cloudflare Workers Free で動かし、Cloudflare Access の Managed OAuth で保護します。

- 読めるのは、設定した1チャンネルと、その下のスレッドだけです。tool の引数でチャンネル・サーバー・トークン・URL は指定できません。
- 読み取り専用です。投稿・編集・削除・リアクションなどの書き込みはしません。
- Discord への通信は REST API の GET だけで、応答はキャッシュしません。

## 使う前に知っておくこと

- **bot token の権限**：Worker が読むのは設定したチャンネルだけですが、token が漏れた場合に読める範囲は Discord サーバー側で bot に与えた権限で決まります。`@everyone` が見られるチャンネルは bot からも見えます。bot には後述の2つ以外の権限を付けないでください。token は Cloudflare の Secret にだけ保存し、リポジトリや `wrangler.jsonc` には書きません。
- **Access の許可対象**：MCP の URL を知っていれば誰でも接続を試せるため、Access の Allow policy は本人のメールアドレス1件だけにしてください。Access を通らないリクエストは、Worker が `403 Forbidden` で拒否します。

## Tools

| Tool                  | 内容                                                                                                                                                         |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `get_messages`        | 設定したチャンネルのメッセージを古い順に返す。`limit`（1–100、既定50）と、`before` / `after` / `around` のどれか1つでページを指定する                        |
| `get_message`         | メッセージ1件を返す。返信なら返信先のメッセージも1件含める                                                                                                   |
| `list_threads`        | 設定したチャンネルの公開スレッドを返す。`scope` でアクティブ・アーカイブ済み・両方を選ぶ。アーカイブ済みは `limit` と `before`（ISO 8601）でページを指定する |
| `get_thread_messages` | スレッドのメッセージを古い順に返す。親が設定したチャンネルでないスレッドは拒否する。ページの指定は `get_messages` と同じ                                     |

メッセージには、投稿者（ID・ユーザー名・表示名・bot かどうか）、本文、投稿・編集日時、添付ファイル、埋め込みのタイトル・URL・説明、リアクション、返信先のメッセージ ID、メッセージから作られたスレッドが含まれます。

## 必要なもの

- Cloudflare アカウント（Workers Free と Zero Trust Free）
- Discord の bot（以下の手順で作成）
- Node.js と pnpm（版は `mise.toml` に記載。[mise](https://mise.jdx.dev/) を使う場合は `mise install` で揃う）

## Discord bot を作る

1. [Discord Developer Portal](https://discord.com/developers/applications) で New Application を作成し、Bot の画面で Reset Token から token を発行して控えます。
2. 同じ Bot の画面の Privileged Gateway Intents で **Message Content Intent** を ON にします。OFF のままだと、メッセージ本文・添付・埋め込みが空で返ります。
3. OAuth2 の URL Generator で scope に `bot` だけを選び、権限は何も選ばずに（permissions が `0` の）URL を作ります。その URL を開いて、bot をサーバーに招待します。
4. Discord のサーバーで times チャンネルの「チャンネルの編集」→「権限」を開き、bot（または bot 用のロール）に「チャンネルを見る」と「メッセージ履歴を読む」を許可します。ほかのチャンネルには何も許可しません。
5. Discord の「ユーザー設定」→「詳細設定」で「開発者モード」を ON にし、times チャンネルを右クリックして「チャンネル ID をコピー」でチャンネル ID を控えます。

## Deploy

```sh
pnpm install --frozen-lockfile
pnpm exec wrangler login
pnpm run deploy
```

deploy すると `https://discord-times-mcp.<subdomain>.workers.dev` が作られます。この時点では Access の設定がないので、すべてのリクエストが `403` になります。

続けて、bot token を Secret に登録します。

```sh
pnpm exec wrangler secret put DISCORD_BOT_TOKEN
```

チャンネル ID は、Cloudflare ダッシュボードで Worker の Settings → Variables and Secrets から Text の変数 `DISCORD_CHANNEL_ID` として追加します（`pnpm exec wrangler secret put DISCORD_CHANNEL_ID` で Secret にしても動きます）。

| 名前                 | 種類              | 値                                                    |
| -------------------- | ----------------- | ----------------------------------------------------- |
| `DISCORD_BOT_TOKEN`  | Secret            | Discord bot の token                                  |
| `DISCORD_CHANNEL_ID` | 変数または Secret | times チャンネルの ID                                 |
| `TEAM_DOMAIN`        | 変数              | `https://<team>.cloudflareaccess.com`（次の節で設定） |
| `POLICY_AUD`         | 変数              | Access application の Audience tag（次の節で設定）    |

`wrangler.jsonc` は `keep_vars: true` なので、ダッシュボードで設定した変数は次回以降の deploy でも消えません。`DISCORD_BOT_TOKEN` が未設定・空白のとき、または `DISCORD_CHANNEL_ID` がチャンネル ID の形式でないときは、Discord へ接続せずに `500 Server error` を返します。

## Cloudflare Access を設定する

1. Cloudflare Zero Trust で、identity provider に One-time PIN を追加します。
2. Access の Applications で Self-hosted application を作成し、対象を Worker のホスト名全体（`discord-times-mcp.<subdomain>.workers.dev`、パス指定なし）にします。
3. Allow policy の Include を本人のメールアドレス1件にし、使える identity provider を One-time PIN だけにします。
4. application で Managed OAuth と Dynamic Client Registration を有効にします。redirect URI を制限する場合は、使う MCP クライアントが示す callback URI を許可します。
5. application の Audience (AUD) tag と team domain（`https://<team>.cloudflareaccess.com`）を、Worker の変数 `POLICY_AUD` と `TEAM_DOMAIN` に設定します。
6. Preview URL は使いません。`wrangler.jsonc` で `preview_urls: false` にしてあるので、ダッシュボードでも無効になっていることを確認します。

## MCP クライアントから接続する

接続先の URL は次のとおりです。通信方式は Streamable HTTP、認証は OAuth です。

```text
https://discord-times-mcp.<subdomain>.workers.dev/mcp
```

初回の接続でブラウザーに Access のログイン画面が開くので、メールアドレスを入力し、届いた One-time PIN で認証します。

- Claude Code：

  ```sh
  claude mcp add --transport http discord-times https://discord-times-mcp.<subdomain>.workers.dev/mcp
  ```

- Claude Desktop：カスタムコネクタとして上の URL を追加します。
- ChatGPT：開発者モードを有効にし、上の URL を MCP サーバーとして登録します。認証方式は OAuth を選びます。
- そのほかの Remote MCP（Streamable HTTP + OAuth）に対応したクライアント：上の URL を登録すると、初回接続時に同じ流れで Access の認証が始まります。

接続後に tool 一覧に4つの tool が出ていれば、設定は完了です。

## License

[MIT](LICENSE)
