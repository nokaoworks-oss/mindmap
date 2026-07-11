# DepsMind

ブラウザで動くマインドマップ SaaS。リアルタイム共同編集・公開リンク共有・バージョン履歴・
PNG / PDF / JSON / Markdown 入出力に対応。

## 主な機能

- マインドマップ編集（リッチテキスト、テーマ、複数レイアウト、枠線・要約・関連線・吹き出し）
- クラウド保存・ダッシュボード（検索 / タグ / 並び替え / サムネイル）
- リアルタイム共同編集（編集中オブジェクトのフォーカス共有・Last-Write-Wins）
- 公開リンク共有（閲覧のみ / 編集許可の切替）
- バージョン履歴（20分間隔スナップショット・プレビュー・復元）
- サブスクリプション課金（Free / Pro。月額・年額）

## 技術スタック

| 層 | 技術 |
|---|---|
| フロント / API | Next.js (App Router) + TypeScript + Tailwind CSS + Zustand |
| ホスティング | Cloudflare Workers（OpenNext）。Vercel でも動作 |
| DB / 認証 | Supabase（PostgreSQL + RLS / Auth: メール・Google・GitHub・Microsoft / Realtime） |
| 決済 | Stripe（Checkout / Billing Portal / Webhook） |

## 開発

```bash
npm install
cp .env.local.example .env.local   # 環境変数を設定（DEPLOY.md 参照）
npm run dev                        # http://localhost:3000
```

- `npm run build` — 本番ビルド
- `npm run lint` — ESLint
- `npm run cf:build` / `cf:preview` / `cf:deploy` — Cloudflare Workers 向け（Linux 環境で実行）

## ドキュメント

- [docs/USER_GUIDE.md](./docs/USER_GUIDE.md) — 📘 ユーザー向けガイド（使い方・図解）
- [docs/TECH_SPEC.md](./docs/TECH_SPEC.md) — 📗 管理者向け技術仕様書（アーキテクチャ・データモデル・セキュリティ・API）
- [ADMIN.md](./ADMIN.md) — 運用操作（無料 Pro 付与・アカウント事前作成・ユーザー削除）
- [DEPLOY.md](./DEPLOY.md) — 本番デプロイ手順（Supabase / Stripe / Cloudflare or Vercel）
- [MARKDOWN_FORMAT.md](./MARKDOWN_FORMAT.md) — Markdown インポート / エクスポート仕様
- `supabase/migrations/` — DB スキーマ（番号順に全て適用すること）
