# セッション引継ぎ (2026-06-07)

## ブランチ運用

| ブランチ | 最新 | 用途 | データ層 |
|---|---|---|---|
| `main` | `67ec54ff` | SaaS 本体（認証/課金/クラウド/同時編集） | Supabase + Stripe |
| `preview/test` | `c7a4c27a` | 検証用 fork（main をマージ済） | Supabase 設定可 |
| **`preview/onprem`** | `87164ad6` | **社内サーバー版（Supabase Self-hosted）。Stripe撤去** | Supabase Self-hosted |
| `preview/local-only` | `c551cdcd` | 社内クライアント（localStorage のみ） | localStorage |
| `preview/local-bundle` | `27bdef5b` | local-only + node_modules + Node MSI 同梱 | localStorage |
| `preview/local-bundle2` | `eb80353e` | 同上（バージョン違い） | localStorage |
| `qa` | `062469af` | QA 環境 | localStorage |

### タグ
- `checkpoint-pre-richtext` — リッチテキスト着手前の安定状態（切戻し用）

## このセッションで実装した主な内容

### 1. リッチテキスト（部分スタイル）★ feature/richtext → main
- データ: `MindNode.runs?: TextRun[]`（連結＝text 不変条件、`lib/editor/runs.ts`）
- 編集: **contentEditable**（`components/editor/RichEditor.tsx`）に置換。IME 安全、選択範囲に B/I/U/S/色を即時適用、確定で履歴コミット
- 描画: per-run フォントで wrap・measure（`wrapRuns`）。下線/取消線は明示 line で各行描画
- 編集中もスタイル付きで表示（WYSIWYG）

### 2. UI/UX 改善
- **カラーパレット**（`ColorPicker.tsx`）: HSL均整パレット（10列×6明度）＋標準色＋最近使用＋スポイト＋塗りつぶしなし
- **StylePanel**: グループ化（テキスト/線/ノード/その他、右伸び線の見出し）。BIUSAボタン、数値入力、絞ったレイアウト
- **横ツリーレイアウト**: spine を親左端起点で固定、親子距離を統一、左右反転バグ修正
- **テーブル(table-v/h)**: セル横幅を内容に合わせて可変化（テキスト溢れ解消）
- **枠線**: 前面描画、ラベル付き枠の上下余白、内側/縁を均等
- **フォント計測**: theme(root/通常)・doc.fontFamily に追従（溢れ防止）
- **スクロールバー**: グレー固定30px、上下左右常時表示
- **選択ノードの「＋」ボタン**: 子追加（青丸）
- **URLリンク**: ノード右上にクリップアイコン、新規タブで開く
- **ドラッグドロップ**: 子化時に対象を緑破線で囲む / before-after時は親も緑破線で囲み挿入線へ接続
- **挿入線の向き**: 親の実効レイアウト準拠（`isSiblingStackVertical`）

### 3. キーボード操作
- ノード追加（Tab/Enter）: **選択状態のまま**（編集モードに入らない）
- 選択ノードで文字キー: その文字でテキスト置換＋編集開始（ダブルクリック不要）
- **Shift+1〜9**: 階層レベル展開（N-1階層まで）/ **Shift+0**: 全展開（`collapseToLevel`）

### 4. Markdown 入出力（`lib/editor/export.ts`）
- `exportMarkdown(doc, title)`: `#` ルート＋`-` 箇条書きで階層出力。チェックボックス/URL対応
- `parseMarkdown(md)` + `importMapFile(file)`: 拡張子で .json/.md 自動判別
- ツールバー・ダッシュボード両方で .md import 対応
- **`MARKDOWN_FORMAT.md`**（AIエージェント向け仕様書）新規

### 5. ダッシュボード
- プラン表示・課金UIを撤去（既に main で済）
- 「ファイルを開く」: .json/.md 対応
- コピー即時反映（router.refresh→ローカル state 追加）

### 6. セキュリティ修正
- **migration `0004_drop_public_select.sql`**: 「anyone can read shared maps」RLS を撤去
  - これがあると認証済みユーザーから他人の公開マップが見えていた
- `/api/public/[token]` GET を `createAdminClient`（service_role）化して token 照合に変更
- ダッシュボード・`/api/maps` GET に `.eq("owner_id", user.id)` を明示

### 7. 履歴 retention（main）
- 5分→**20分**間隔、最新**30件**/**30日**超を自動削除（`/api/maps/[id]/versions`）

### 8. テーマ／エクスポートのプラン制限撤廃
- 全テーマが選択可、全エクスポート可（🔒削除）

### 9. **preview/onprem** ブランチ新設 ★今セッション最後
- main をベースに **Stripe 関連を撤去** → 社内サーバー(Supabase Self-hosted)で運用
- 削除: `app/api/stripe/` / `app/pricing/` / `app/legal/tokushou/` / `lib/stripe/`
- 改変: `lib/plans.ts` の `canCreateMap` を常に true、`app/api/auth/signout/route.ts` の APP_URL を env 参照
- **`ONPREM_SETUP.md`** で Linux RHEL8.6/Windows Server 2022 + Supabase Self-hosted の構築・運用手順を整備

## ⚠️ 重要: 本番反映時の必須作業

### Supabase で migration 0003/0004 を実行
- `0003_public_edit.sql`: 公開リンクの編集権限フラグ（前セッション）
- `0004_drop_public_select.sql`: **セキュリティ修正**（漏洩ポリシー撤去）

実行漏れ症状:
- 0003 未実行 → 共有ダイアログで「Not found」
- 0004 未実行 → ダッシュボードに他人の公開マップが流入

## ブランチ別 移植方針メモ

| ブランチ | main からの取り込み方 |
|---|---|
| preview/test | `git merge main`（競合は main 採用） |
| preview/onprem | **main の派生 = git merge main 可**（Stripe 復活しないよう注意） |
| preview/local-only ほか3つ | **エディタ改善のみ移植**（クラウド系コードは流入NG）。worktree で対象ファイルだけ `git checkout main --` し、EditorShell に RemoteFocus 型のダミー export を追加 |

## 次セッションへの ToDo（候補）

優先順:
1. **onprem の動作確認**: 社内サーバーで Supabase Self-hosted を立てた後、`ONPREM_SETUP.md` 通りに検証
2. **AD/LDAP 連携**: 社内認証統合（GoTrue の SAML/OIDC）
3. **OFFLINE バンドル更新**: preview/local-bundle のオフライン配布 zip を再ビルド
4. **共有メンバー機能**: 招待ベース（`mindmap_members` テーブル）。リンク方式と併存
5. **問い合わせフォーム**: 利用規約・プライバシーで言及している連絡経路
6. **アカウント設定ページ**: パスワード変更/メール変更/アカウント削除
7. **Yjs CRDT 検討**: 同時編集の後勝ち問題の根本解消（現状 last-write-wins）

## 既知の制限・注意

- **同時編集**: Realtime broadcast の last-write-wins。完全同時編集だと後勝ち
- **broadcast senderId**: 乱数で改ざん可（影響は他人の編集上書きのみ。RLS は迂回不可）
- **contentEditable**: 編集中の textarea/CSS の折返しは contentEditable の見た目と一致するが、極端なケースでカーソルがずれる可能性
- **Markdown インポート**: 装飾記号(`**` `*` `` ` ``)は除去してプレーン化。`MARKDOWN_FORMAT.md` 参照
- **/editor 直アクセス**: localStorage モードのため共有/履歴ボタン非表示（仕様）。クラウド機能を使うには /dashboard 経由

## 主要ファイル早見（追加・変更分）

| パス | 役割 |
|---|---|
| `lib/editor/types.ts` | `TextRun` 追加 |
| `lib/editor/runs.ts` | run 操作（getRuns/applyStyle/remapRuns） |
| `lib/editor/layout.ts` | wrapRuns、effectiveLayoutType、isSiblingStackVertical、previewConnectorPath、テーブル可変、measureNode の theme 連動 |
| `lib/editor/export.ts` | exportMarkdown / parseMarkdown / importMapFile |
| `lib/store/mapStore.ts` | applyRunStyle / setRichTransient / commitRich / setEditingSel / collapseToLevel |
| `components/editor/RichEditor.tsx` | contentEditable リッチエディタ |
| `components/editor/ColorPicker.tsx` | Office風カラーパレット（HSL均整） |
| `components/editor/StylePanel.tsx` | グループ化UI（テキスト/線/ノード/その他） |
| `components/editor/MindMapCanvas.tsx` | 描画・ドラッグドロップ表示・スクロールバー・「＋」ボタン・URL |
| `components/editor/EditorShell.tsx` | RemoteFocus/RemoteCursor 型エクスポート（local系ブランチも） |
| `MARKDOWN_FORMAT.md` | AIエージェント向け .md 仕様書 |
| `ONPREM_SETUP.md` | 社内サーバー構築・運用手順 |
| `supabase/migrations/0003_public_edit.sql` | 公開リンクの編集権限フラグ |
| `supabase/migrations/0004_drop_public_select.sql` | 漏洩ポリシー撤去（要本番実行） |
