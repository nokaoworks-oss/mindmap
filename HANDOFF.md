# セッション引継ぎ (2026-06-02)

## ブランチ運用

| ブランチ | 用途 | データ層 |
|---|---|---|
| `main` | SaaS 本体（認証・課金・クラウド・同時編集） | Supabase + Stripe |
| `preview/test` | 検証用（main からの fork、デプロイ実験など） | Supabase 設定可 |
| `preview/local-only` | クライアント端末で動くレビュー版（Linux 本番運用にも繋ぐ） | localStorage のみ |
| `preview/local-bundle` | `preview/local-only` に `node_modules` + Node.js MSI 同梱 | localStorage のみ |

依存関係: local-bundle ⊂ local-only ⊂ main の機能。test は main を fork し検証専用。

## 起動方法

### main / preview/test（クラウド機能あり）
```bash
git clone -b main https://github.com/n-sugiura/mindmap.git
cd mindmap && npm install
# .env.local を作成: Supabase / Stripe のキーを設定
npm run dev
# → http://localhost:3000
```

### preview/local-only（社内クライアント）
```bash
git clone -b preview/local-only https://github.com/n-sugiura/mindmap.git
cd mindmap && npm install && npm run dev
# → http://localhost:3000  (自動で /editor へ)
```

### preview/local-bundle（社内・ネット遮断環境）
1. GitHub の `<> Code` → `Download ZIP` で取得
2. 展開して `vendor/node-vXX.X.X-x64.msi` で Node.js インストール
3. 新しい PowerShell で `npm run dev`
4. ブラウザで http://localhost:3000

詳細: `OFFLINE_SETUP.md`

## 今回のセッションで実装した内容

### バグ修正
- **Server クラッシュ撲滅**: バージョン保存 POST に CLIENT 側 5分 throttle、cloud 保存 debounce 700→1500ms、in-flight ガード、thumbnail 失敗の隔離
- **編集中テキスト追従**: uncontrolled textarea + `onCompositionStart`/`onCompositionEnd` + `onInput` で IME (日本語) 確定後に doc を更新 → layoutMindMap が再計算 → ノードと textarea が拡大
- **Central Topic Enter**: `addSibling` を root 時に `addChild` へフォールバック → Tab / Enter どちらでも子追加
- **白帯撤去**: `globals.css` で html/body に `100dvh + overflow:hidden`、`next.config.ts` の `devIndicators: false`

### Phase 1 (cloud / SaaS, main のみ)
- `app/api/me`、`lib/hooks/useUserPlan` でプラン制御
- Toolbar の PDF/JSON/テーマで Free 時 🔒 + `/pricing` 誘導
- 法務3ページ (`/legal/terms`, `/legal/privacy`, `/legal/tokushou`) + `components/layout/LegalShell`
- `DEPLOY.md` （Vercel + Supabase + Stripe 本番化手順）

### 共有・コラボ (main のみ)
- DB migration `0002_share_versions_comments.sql`: `public_token`, `tags`, `mindmap_versions`, `mindmap_comments` + Realtime publication
- 公開URL: `POST/DELETE /api/maps/[id]/share`, `/p/[token]`, `ReadOnlyMapView`, `ShareDialog`
- バージョン履歴: `GET/POST /api/maps/[id]/versions`, `GET/POST .../versions/[vid]`, `VersionDialog`
- コメント: `GET/POST /api/maps/[id]/comments`, `DELETE .../[cid]`, `CommentsBox`
- **同時編集 (今回追加)**: EditorShell に Supabase Realtime broadcast チャネル。各タブが senderId を発行し編集毎 (600ms debounce) に `{doc, title}` をブロードキャスト。受信側は他人の payload なら setDoc で適用 (last-write-wins)。presence で他編集者数を Toolbar に緑チップ表示。
  - **既知の制限**: CRDT ではないので、同じ要素を同時に編集すると後勝ち。重なる編集を避けるユースケース前提。Yjs 等の正式 CRDT は v2 で検討。

### Phase 2 拡張 (main のみ)
- マップコピー: `POST /api/maps/[id]/duplicate`
- タグ: `mindmaps.tags text[]`、ダッシュボードでチップフィルタ + インライン編集
- ダッシュボード UX: サムネイル、検索、並び替え（6種類）、インラインリネーム、ログアウトボタン、ユーザー情報表示、**「公開中」緑チップ**

### オフラインバンドル運用
- `tools/build-offline-bundle.ps1`: Node MSI DL + bsdtar で ZIP 作成
- `tools/restore-bundle-binary.cjs`: 100MB 超の SWC バイナリ (130MB) を 60MB×3 に分割。`predev/prebuild/prestart` で自動連結
- `OFFLINE_SETUP.md`: 配布手順
- 配布方式: `preview/local-bundle` ブランチを GitHub の Code → Download ZIP で取得

## セキュリティレビュー結果 (main)

| 項目 | 状況 |
|---|---|
| 認証 | Supabase Auth、Cookie ベース、middleware で `/dashboard` を保護 |
| RLS | `mindmaps` / `mindmap_versions` / `mindmap_comments` 全テーブルで owner_id によるアクセス制御 |
| 公開トークン | `crypto.randomBytes(16).toString('hex')` で 32 字、推測不能 |
| Webhook | Stripe 署名検証あり (`stripe.webhooks.constructEvent`) |
| 課金強制 | サーバ側 (`/api/maps` POST, `/duplicate`) でプラン上限チェック ✅ |
| XSS | コメント本文は React の text node として描画（HTML 注入不可） |
| SVG 注入 | サムネイル生成で `escapeXml` 適用済 |
| CORS | Next.js デフォルト（同一オリジン）。API 公開予定があれば設定検討 |

未対応 / 注意:
- Stripe 本番化前に `app/legal/tokushou/page.tsx` の事業者情報を実値に更新必須
- メールテンプレート (Confirm signup, Reset password) は Supabase ダッシュボードで日本語化が必要
- broadcast の `senderId` は乱数で改ざん可（自分以外を装える）。実害は「他人の編集を上書き」のみで RLS は迂回不能だが、信頼境界としては明示しておく

## 次セッションへの ToDo

優先順:
1. **3 ブランチを push**: `git push origin main preview/test preview/local-only preview/local-bundle`
2. **動作確認 (main)**: Supabase / Stripe 本番化、Vercel デプロイ手順を `DEPLOY.md` 通りに実行
3. **同時編集の改善**: Yjs などの CRDT 導入で「同時編集の後勝ち」問題を解消（中規模工数）
4. **ダッシュボードのフォルダ機能**: タグの上位構造として workspaces / folders を追加
5. **アカウント設定ページ**: パスワード変更 / メール変更 / アカウント削除
6. **問い合わせフォーム**: 利用規約・プライバシーで言及している連絡経路

## 主要ファイル早見

| パス | 役割 |
|---|---|
| `app/api/me/route.ts` | 現在ユーザーのプラン情報 |
| `app/api/maps/[id]/route.ts` | マップ GET / PUT / DELETE（部分更新対応） |
| `app/api/maps/[id]/share/route.ts` | 公開トークン発行・取消 |
| `app/api/maps/[id]/versions/route.ts` | バージョン履歴一覧・作成 |
| `app/api/maps/[id]/versions/[vid]/route.ts` | 復元 |
| `app/api/maps/[id]/comments/route.ts` | コメント一覧・作成 |
| `app/api/maps/[id]/duplicate/route.ts` | マップコピー |
| `app/api/public/[token]/route.ts` | 公開閲覧用 |
| `app/p/[token]/page.tsx` | 公開閲覧ページ |
| `app/auth/reset-password/page.tsx` | パスワード再設定メール送信 |
| `app/auth/update-password/page.tsx` | 新パスワード設定 |
| `app/legal/{terms,privacy,tokushou}/page.tsx` | 法務 |
| `components/editor/EditorShell.tsx` | 自動保存 + Realtime broadcast |
| `components/editor/ShareDialog.tsx` | 共有ダイアログ |
| `components/editor/VersionDialog.tsx` | バージョン履歴ダイアログ |
| `components/editor/CommentsBox.tsx` | StylePanel 内のコメント |
| `components/editor/ReadOnlyMapView.tsx` | 閲覧専用ビュー |
| `components/dashboard/DashboardClient.tsx` | ダッシュボード本体 |
| `lib/hooks/useUserPlan.ts` | プラン取得 Hook (cache 付) |
| `lib/editor/thumbnail.ts` | SVG サムネイル生成 |
| `supabase/migrations/` | DB スキーマ |
| `DEPLOY.md` | 本番デプロイ手順 |
| `OFFLINE_SETUP.md` | 社内オフライン配布 |
