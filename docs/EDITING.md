# ページ文言の編集ガイド（早見表）

LP・料金・法務ページの**文章をちょっと直したい**ときの手順。
技術知識がなくても、基本は「`>` と `<` の間の文字だけ」を書き換えればOK。

## どのファイルが何を表示しているか

| 変えたいもの | ファイル |
|---|---|
| LP（トップ）の見出し・本文・各セクション文言 | `components/landing/Landing.tsx` |
| LPヒーローのアニメ図・ノードのラベル | `components/landing/HeroMindmap.tsx` |
| 料金ページの文言 | `app/pricing/page.tsx` |
| 料金の金額・プラン上限・機能 | `lib/plans.ts` ※Stripe側の価格と必ず一致させる |
| 利用規約 | `app/legal/terms/page.tsx` |
| プライバシーポリシー | `app/legal/privacy/page.tsx` |
| セキュリティ | `app/legal/security/page.tsx` |
| 特定商取引法に基づく表記 | `app/legal/tokushou/page.tsx` |
| 法務ページ共通の枠・フッターのリンク | `components/layout/LegalShell.tsx` |

## いちばん簡単：GitHubのWeb編集（PCの設定不要）

1. GitHubでリポジトリを開き、上の表のファイルを開く
2. 右上の **鉛筆アイコン（Edit）** をクリック
3. **`>` と `<` の間の日本語テキストだけ** を書き換える
4. 下の **Commit changes** で保存（`main` にコミット）
5. Cloudflare が自動でビルド → **数分で本番に反映**（進捗は Cloudflare の「Workers Builds」で確認）

## 触ってよい所 / ダメな所

- ✅ 書き換えてOK
  - `>ここの文章<` の文章部分
  - `最終更新日: 2026-06-20` のような文字列
  - 箇条書き `<li>…</li>` の中身
- ➕ 増やしたいとき
  - 段落を足す：`<p>…</p>` を1つ追加
  - 箇条書きを足す：`<li>…</li>` を1行コピーして増やす
- ❌ 触らない
  - タグの `< >` そのもの
  - 波括弧 `{ }`
  - `className="..."`（見た目の指定）
  - 引用符 `" "` の対応（開いたら必ず閉じる）

## 安心ポイント（セーフティネット）

これらは React/JSX のファイルなので、万一タグを壊すと **ビルドが失敗** します。ただし：

- **デプロイは成功したときだけ差し替わる**ため、ビルド失敗時は **本番は直前の正常版のまま**。
  サイトが壊れて公開停止…にはならない。
- 失敗は Cloudflare の「Workers Builds」に赤く表示されるので、そこで気づける。

## より慎重にやるなら（差分を確認してから公開）

1. GitHubで編集する際、「Commit directly to the main branch」ではなく
   **「Create a new branch …」** を選んでコミット
2. 自動で出る **Pull Request** を開いて差分を確認
3. 問題なければ **Merge** → 本番に反映
   （`main` 以外へのpushは本番には出ません）

## 金額を変えるときの注意

- 表示金額は `lib/plans.ts`（`priceLabel` など）。
- これは **Stripe の価格設定（Price）と必ず一致** させること。
  表示と実際の請求がずれると、特商法・景品表示法上の問題になり得る。

## ローカルで見ながら直す（任意・Node環境が必要）

```bash
npm install
npm run dev      # http://localhost:3000 で確認しながら編集
# 直したら git add → commit → push（→ main 反映で本番へ）
```

## デプロイの仕組み（おさらい）

`main` ブランチに push/merge されると、Cloudflare Workers Builds が
Linux環境で自動ビルドし、本番へデプロイする。手元（Windows）での
`npm run cf:deploy` は既知の不具合があるため使わないこと。
