# VercelとNeonへのデプロイ

このアプリはNext.jsのWebサービスとしてVercelで動作し、データベースにはNeonのPostgreSQLを使います。NeonはVercel Marketplaceから接続できます。アプリはTypeORMのバージョン付きマイグレーションを使い、データベースへの初回接続時に未適用のマイグレーションを実行します。

## Vercelプロジェクトを作成する

1. GitHubへこのブランチをpushし、VercelでリポジトリをImportします。
2. Vercel MarketplaceからNeonを追加し、対象のVercelプロジェクトへ接続します。
3. Neonの**pooled connection string**を`DATABASE_URL`として設定します。Neonの接続文字列に`sslmode=require`が含まれる場合は、`DATABASE_SSL=true`を設定してください。
4. Upstash Redisデータベースを作成し、REST URLとTokenを取得します。Webhookを処理する関数とWebSocket接続を受ける関数が別インスタンスになっても通知を共有するために使います。
5. 次の環境変数をVercelのProduction、必要ならPreviewにも設定します。

   - `DATABASE_URL`
   - `DATABASE_SSL=true`
   - `DB_POOL_SIZE=1`
   - `UPSTASH_REDIS_REST_URL`
   - `UPSTASH_REDIS_REST_TOKEN`
   - `AUTH_SECRET`（十分に長いランダム文字列）
   - `GITHUB_CLIENT_ID`
   - `GITHUB_CLIENT_SECRET`
   - `GITHUB_WEBHOOK_SECRET`
   - `ENABLE_DEMO_MODE=false`
   - `WAKATIME_CLIENT_ID`（使う場合）
   - `WAKATIME_CLIENT_SECRET`（使う場合）

   Neonの接続文字列は秘密情報です。`NEXT_PUBLIC_`を付けず、Gitへコミットしないでください。
6. VercelのFluid Computeを有効にします。WebSocket接続は最長300秒で再接続し、接続後に最新状態を再取得します。長時間接続中のFunction使用量も発生するため、Vercelの利用状況を確認してください。
7. Vercelのデプロイが完了したら、`https://<Vercelのドメイン>/api/health`を開き、`{"status":"ok"}`が返ることを確認します。初回のヘルスチェックでTypeORMがスキーマを作成します。

## GitHub OAuthとWebhook

GitHub OAuth AppのCallback URLを次に設定します。

```text
https://<Vercelのドメイン>/api/auth/github/callback
```

GitHubリポジトリのWebhook URLは次です。

```text
https://<Vercelのドメイン>/api/github/webhook
```

push、pull request、issues、pull request reviewイベントを購読し、Webhook secretには`GITHUB_WEBHOOK_SECRET`と同じ値を設定します。

WakaTimeを使う場合は、次のCallback URLを`WAKATIME_OAUTH_CALLBACK_URL`に設定します。

```text
https://<Vercelのドメイン>/api/auth/wakatime/callback
```

## 独自ドメイン `hackradar.dev`

本番の正規URLは `https://www.hackradar.dev` です。`https://hackradar.dev` はwww付きへ転送されます。OAuthのCookieが同じホストへ戻るよう、外部サービスの登録先もwww付きに統一してください。

| 設定 | 本番の値 |
| --- | --- |
| GitHub OAuth AppのHomepage URL | `https://www.hackradar.dev` |
| GitHub OAuth AppのAuthorization callback URL | `https://www.hackradar.dev/api/auth/github/callback` |
| Vercelの`APP_BASE_URL` | `https://www.hackradar.dev` |
| GitHub Webhook URL | `https://www.hackradar.dev/api/github/webhook` |
| WakaTimeのRedirect URI（利用する場合） | `https://www.hackradar.dev/api/auth/wakatime/callback` |

`GITHUB_OAUTH_CALLBACK_URL`や`WAKATIME_OAUTH_CALLBACK_URL`を明示している場合も、それぞれ上記のURLに合わせます。これらの環境変数はVercelで変更後、再デプロイが必要です。ローカルやPreviewには、その環境専用のOAuth設定を使ってください。

### 運営向けのGoogleログイン（任意）

1. Google Auth PlatformでWeb applicationのOAuthクライアントを作成します。Productionの承認済みリダイレクトURIは `https://www.hackradar.dev/api/auth/google/callback` です。ローカル確認用は `http://localhost:3000/api/auth/google/callback` を使います。
2. Vercelの該当環境に `GOOGLE_CLIENT_ID` と `GOOGLE_CLIENT_SECRET` を設定して再デプロイします。既存の `DATABASE_URL`、GitHub OAuth設定、JWT用の認証設定も必要です。
3. 既存の主催者はGitHubでログインした状態で、運営の画面から「Googleログインを追加する」を選びます。Googleから始める場合は「イベントを主催する」の画面からGoogleでログインできます。

別々のHackRadarアカウントに所属情報がある場合は、自動統合せず連携を拒否します。Googleログインを利用できる環境では、TypeORMがアカウント連携用のマイグレーションを適用します。

## Organizationにチーム用リポジトリを作る

1. [GitHub Appを登録](https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/registering-a-github-app)します。リポジトリ権限は **Repository creation: Read and write** と **Webhooks: Read and write**、Organization権限は **Members: Read-only** を設定します。GitHub App自体のWebhookは無効にし、HackRadarがリポジトリごとに既存の `/api/github/webhook` を登録します。
2. GitHub Appの **App ID** を `GITHUB_APP_ID`、生成したPEM秘密鍵の内容を `GITHUB_APP_PRIVATE_KEY` に設定します。GitHub AppのURL `https://github.com/apps/<slug>` の `<slug>` を `GITHUB_APP_SLUG` に設定すると運営画面にインストールリンクが出ます。秘密鍵はサーバーの環境変数に保存し、Vercelでの変更後は再デプロイします。
3. 対象のOrganizationにGitHub Appをインストールします。別のOrganizationへのインストールを許可する場合は、GitHub Appの公開範囲も確認します。
4. イベント運営者とOrganizationオーナーの両方の権限を持つGitHubアカウントでHackRadarにログインします。運営のチーム一覧から「Organizationにリポジトリを作成」を選び、Organization名とリポジトリ名を入力します。非公開リポジトリをREADME付きで作成し、チームに紐づけます。
5. GitHubでチームメンバーにリポジトリのアクセス権を付与します。公開URLと `GITHUB_WEBHOOK_SECRET` を設定した環境ではWebhookも自動登録します。自動登録に失敗した場合は、運営画面に表示される手順で設定できます。作成したリポジトリの紐づけは運営だけが編集できます。

## ローカルのPostgreSQLを使う

Dockerは使わず、PCにPostgreSQLをインストールしてポート`5432`で起動します。

```sql
CREATE DATABASE hackradar;
```

`.env.example`を`.env.local`へコピーし、ローカルでは`DATABASE_SSL=false`を使います。`DATABASE_URL`はローカルPostgreSQLの接続文字列に設定してください。

```sh
npm ci
npm run dev
```

TypeORMはアプリが初めてデータベースへ接続したときに、未適用のマイグレーションを実行します。

## Supabaseから既存データを移す

移行スクリプトは旧Supabase PostgreSQLからNeon PostgreSQLへデータを一度だけコピーします。アプリ本体は移行後のSupabaseへ接続しません。

1. Vercel MarketplaceでNeonを接続し、Vercelから`DATABASE_URL`の値をコピーします。移行作業用の`.env.local`ではNeonの接続文字列を`DATABASE_URL`、`DATABASE_SSL=true`に設定します。
2. 旧Supabaseの接続先とStorage情報を、移行作業専用の環境変数として設定します。

   ```env
   SUPABASE_SOURCE_DATABASE_URL=
   SUPABASE_SOURCE_STORAGE_URL=
   SUPABASE_SOURCE_SERVICE_ROLE_KEY=
   ```

   これらはローカルの移行スクリプトだけで使い、Vercelには登録しないでください。
3. 移行先スキーマを作成するため、ローカルで一度`npm run dev`を起動し、`/api/health`を開きます。`{"status":"ok"}`を確認して停止します。
4. 次を実行します。

   ```sh
   node scripts/migrate-supabase-data.cjs
   ```

   ユーザー、イベント、チーム、所属情報、OAuthトークン、招待、アクティビティ、ヘルプ、チャット、ダイレクトメッセージをコピーします。非公開DM画像もPostgreSQLへ保存し、添付ファイルの移行漏れがあればエラーになります。
5. Vercel上でログイン、イベントダッシュボード、GitHub Webhook、必要ならWakaTimeとDM添付画像を確認します。確認後、ローカルの`SUPABASE_SOURCE_*`の値を削除してください。

移行データを確認できるまで旧Supabaseを削除しないでください。OAuthトークンとService Role Keyは特に慎重に管理してください。
