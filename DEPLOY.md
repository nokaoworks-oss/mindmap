# 本番デプロイ手順

無償枠で公開できるよう、最小コストでの手順をまとめます。
ホスティングは **Cloudflare Workers（推奨・無料枠で商用可）** と **Vercel** の両対応です。

## 構成

| 層 | サービス | 無料枠 |
|---|---|---|
| ホスティング | **Cloudflare Workers**（OpenNext）または **Vercel** | CF: 10万req/日・静的配信無制限・商用可 / Vercel Hobby: 月100GB帯域（非商用） |
| DB / 認証 | **Supabase**（PostgreSQL + Auth） | Free: 500MB DB, 50,000 MAU |
| 決済 | **Stripe**（テストモードは無料、本番は売上に対する手数料のみ） | テスト無料 |
| ドメイン | `*.workers.dev` / `*.vercel.app` または独自ドメイン | 無料 |

## 1. Supabase プロジェクト作成

1. https://supabase.com にサインアップ
2. 新規プロジェクト作成（リージョン: `Northeast Asia (Tokyo)` 推奨）
3. SQL Editor で `supabase/migrations/` 配下の各 `.sql` を**番号の昇順で全て**実行
   - **`0005_lock_profiles_plan.sql` は必須**（未実行だとユーザーが自分の `plan` を直接 `pro` に書き換えて課金回避できる）
   - **`0006_lock_plan_gates.sql` は必須**（未実行だと PostgREST 直叩きでマップ数上限・共有/履歴の Pro 限定を回避できる。**未実行のままだとマップ作成・共有・履歴 API が権限エラーになる**ため、コードとセットで適用すること）
4. Project Settings → API から以下を控える
   - `Project URL` → `NEXT_PUBLIC_SUPABASE_URL`
   - `anon public` → `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `service_role secret` → `SUPABASE_SERVICE_ROLE_KEY`（クライアントに絶対露出させない）

### SSO（ソーシャルログイン）設定（任意）

ログイン画面は Google / GitHub / Microsoft の3つに対応。使うものだけ有効化すればよい
（無効のプロバイダはボタンを押すとエラーメッセージが表示される）。
いずれもコールバック URL は共通: `https://<your-supabase-project>.supabase.co/auth/v1/callback`

**Google**
1. Google Cloud Console で OAuth 2.0 クライアント ID を作成（承認済みリダイレクト URI に上記コールバック）
2. Supabase → Authentication → Providers → Google を Enable し Client ID / Secret を貼り付け

**GitHub**
1. GitHub → Settings → Developer settings → OAuth Apps → New OAuth App
   （Authorization callback URL に上記コールバック）
2. Supabase → Providers → GitHub を Enable し Client ID / Secret を貼り付け

**Microsoft（Azure）**
1. Azure Portal → Microsoft Entra ID → App registrations → New registration
   - サポートされるアカウントの種類: 「個人 Microsoft アカウントを含む」を選択
   - リダイレクト URI（Web）に上記コールバック
2. Certificates & secrets で Client secret を作成
3. Supabase → Providers → Azure を Enable し Application (client) ID / Secret を貼り付け

### メールテンプレート日本語化（任意）

Authentication → Email Templates → 各テンプレート（Confirm signup, Reset password 等）の本文を日本語に編集。

## 2. Stripe アカウント設定

1. https://stripe.com にサインアップ
2. **テストモード**で進める
3. 商品作成: Products → Add Product
   - 名前: `Pro プラン`
   - 価格1: 月額 ¥500 / 課金周期: 月次 → Price ID を控える → `STRIPE_PRICE_PRO_MONTHLY`
   - 価格2（任意・年額プラン用）: 年額 ¥5,000 / 課金周期: 年次 → Price ID を控える → `STRIPE_PRICE_PRO_ANNUAL`
   - `STRIPE_PRICE_PRO_ANNUAL` 未設定でも動作する（料金ページの年額ボタンは月額にフォールバック）
4. Developers → API keys から以下を控える
   - Publishable key → `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`
   - Secret key → `STRIPE_SECRET_KEY`
5. **本番化する場合**: 本人確認 + 特定商取引法表記の URL 登録（`/legal/tokushou`）→ 本番モードを有効化

### Webhook 設定

1. Developers → Webhooks → Add endpoint
2. URL: `https://<your-vercel-domain>/api/stripe/webhook`
3. Listen to: `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `checkout.session.completed`
4. Signing secret を控える → `STRIPE_WEBHOOK_SECRET`

## 3-A. Cloudflare Workers にデプロイ（推奨）

OpenNext アダプタ（`@opennextjs/cloudflare`・導入済み）で Workers にデプロイします。
設定ファイル: `wrangler.jsonc` / `open-next.config.ts`（リポジトリに同梱）。

> ⚠️ **ビルドは Linux 環境で行うこと**。アダプタに Windows パスのバグがあり、
> Windows ローカルでビルドした Worker はチャンク解決に失敗して 500 になる（検証済み）。
> 下記の Workers Builds（Cloudflare の CI）を使えば自動的に Linux でビルドされる。

### 手順（Workers Builds = Git 連携、推奨）

1. https://dash.cloudflare.com → Workers & Pages → Create → **Connect to Git** でこのリポジトリを選択
2. ビルド設定:
   - Build command: `npx opennextjs-cloudflare build`
   - Deploy command: `npx wrangler deploy`
3. **環境変数とシークレット**を登録（Settings → Variables and Secrets）:
   - 平文変数: `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` / `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` / `STRIPE_PRICE_PRO_MONTHLY` / `STRIPE_PRICE_PRO_ANNUAL` / `NEXT_PUBLIC_APP_URL`
   - **シークレット**（Secret type で登録）: `SUPABASE_SERVICE_ROLE_KEY` / `STRIPE_SECRET_KEY` / `STRIPE_WEBHOOK_SECRET`
4. main に push すると自動ビルド＆デプロイ → `https://mindmap.<account>.workers.dev` が払い出される
5. 以降の URL 配線（Webhook / Supabase 認証 URL / `NEXT_PUBLIC_APP_URL`）は「4.」と同様に workers.dev ドメインで設定

### ローカル検証（任意・Linux/WSL/Docker のみ）

```bash
npm run cf:build     # OpenNext ビルド
npm run cf:preview   # workerd でローカル実行（.dev.vars に環境変数を置く）
npm run cf:deploy    # 手動デプロイ（wrangler login 済みの場合）
```

### セキュリティ推奨（無料で有効化できる）

- Cloudflare ダッシュボード → Security → WAF: マネージドルール有効化
- Security → Rate limiting rules: `/api/*` と `/login` に対し IP あたりのレート制限を設定
  （アプリ側にレート制限がない弱点をエッジで補完できる）

## 3-B. Vercel にデプロイ（代替）

1. https://vercel.com にサインアップし GitHub と連携
2. New Project → このリポジトリをインポート
3. **Build Settings** はデフォルトのまま（Next.js 自動検出）
4. **Environment Variables** に以下を登録（Production / Preview / Development すべてで設定）

```
NEXT_PUBLIC_SUPABASE_URL=https://xxx.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJ...
SUPABASE_SERVICE_ROLE_KEY=eyJ...
STRIPE_SECRET_KEY=sk_test_...
NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=pk_test_...
STRIPE_WEBHOOK_SECRET=whsec_...
STRIPE_PRICE_PRO_MONTHLY=price_...
STRIPE_PRICE_PRO_ANNUAL=price_...   # 任意（年額プラン）
NEXT_PUBLIC_APP_URL=https://<your-vercel-domain>
```

5. Deploy をクリック

## 4. Supabase の認証 URL 設定

Vercel のドメインが決まったら Supabase に登録：

1. Authentication → URL Configuration
2. **Site URL**: `https://<your-vercel-domain>`
3. **Redirect URLs** に追加:
   - `https://<your-vercel-domain>/auth/callback`
   - `https://<your-vercel-domain>/auth/update-password`

## 5. 動作確認チェックリスト

- [ ] トップページ表示
- [ ] サインアップ → 確認メール受信 → ログイン
- [ ] Google ログイン（設定した場合）
- [ ] ダッシュボードでマップ作成・編集・保存
- [ ] サムネイル生成
- [ ] リネーム / 検索 / 並び替え
- [ ] PDF 出力（Free では🔒、Pro でダウンロード）
- [ ] Stripe テストカード（`4242 4242 4242 4242`）で Pro にアップグレード
- [ ] Webhook が呼ばれ profiles.plan が `pro` になる
- [ ] パスワードリセット → メール → 新パスワード設定 → ログイン
- [ ] 法務ページ3枚が表示できる

## 6. ドメインを独自にする（任意）

1. ドメインを取得（お名前.com / Cloudflare Registrar 等）
2. Vercel → Project → Settings → Domains に追加
3. DNS の指示に従う（A レコード or CNAME）
4. Supabase の Site URL / Redirect URLs を独自ドメインに更新
5. Stripe Webhook URL を独自ドメインに更新

## 7. 本番化前のチェック

- [ ] `app/legal/tokushou/page.tsx` の事業者情報を実際の値に更新
- [ ] `app/legal/terms/page.tsx` / `privacy/page.tsx` を法務確認の上で本文を確定
- [ ] `lib/plans.ts` の価格表示が Stripe 側の価格と一致しているか
- [ ] Stripe を本番モードに切替 → Webhook の URL も本番モード側で再登録
- [ ] `.env.production` を Vercel 環境変数に正確に反映

## 運用コスト目安（月次 / 想定 100 アクティブユーザー時）

| 項目 | コスト |
|---|---|
| Vercel Hobby | 0円 |
| Supabase Free | 0円 |
| Stripe 手数料 | 売上の 3.6%（国内カード） |
| ドメイン | 1,000-2,000円 / 年 |

## トラブルシューティング

| 症状 | 対処 |
|---|---|
| `npm run build` で Supabase エラー | 環境変数が Vercel に登録されているか確認 |
| Webhook が受信されない | Stripe Dashboard → Webhooks → Recent deliveries でエラー詳細確認、Signing secret が一致しているか |
| Google ログインで `redirect_uri_mismatch` | Google Cloud Console の承認済みリダイレクト URI に Supabase 側のコールバック URL があるか |
| メールが届かない | Supabase Free プランは送信量に上限あり。SMTP 連携（SendGrid 等）を検討 |
