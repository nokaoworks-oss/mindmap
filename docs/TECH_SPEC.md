# 🛠️ Mindmap システム技術仕様書（管理者向け）

本書は Mindmap SaaS の設計・実装・運用に関する技術リファレンスです。
構成変更・障害対応・セキュリティ監査・引き継ぎの基礎資料として利用してください。

- 対象読者: システム管理者 / 開発者 / 運用担当
- 関連ドキュメント: [USER_GUIDE.md](./USER_GUIDE.md) / [../ADMIN.md](../ADMIN.md)（運用操作） / [../DEPLOY.md](../DEPLOY.md)（デプロイ手順）

---

## 📑 目次

1. [システム概要](#1-システム概要)
2. [アーキテクチャ](#2-アーキテクチャ)
3. [技術スタック](#3-技術スタック)
4. [ディレクトリ構成](#4-ディレクトリ構成)
5. [データモデル](#5-データモデル)
6. [認証・認可](#6-認証認可)
7. [セキュリティ設計](#7-セキュリティ設計)
8. [API リファレンス](#8-api-リファレンス)
9. [プラン制御（課金ゲート）](#9-プラン制御課金ゲート)
10. [決済（Stripe）](#10-決済stripe)
11. [リアルタイム同時編集](#11-リアルタイム同時編集)
12. [自動保存・バージョン履歴・サムネイル](#12-自動保存バージョン履歴サムネイル)
13. [共有機能（公開トークン）](#13-共有機能公開トークン)
14. [デプロイ・インフラ](#14-デプロイインフラ)
15. [環境変数一覧](#15-環境変数一覧)
16. [データベースマイグレーション](#16-データベースマイグレーション)
17. [既知の制約・今後の課題](#17-既知の制約今後の課題)

---

## 1. システム概要

ブラウザ上で動作するマインドマップ作成 SaaS。SPA フロントエンド＋サーバーレス API＋マネージド DB の構成。

| 項目 | 内容 |
|---|---|
| 種別 | B2C SaaS（マインドマップ作成・共有） |
| 課金 | フリーミアム（Free / Pro サブスクリプション） |
| 認証 | メール+パスワード / Google / GitHub（OAuth） |
| データ保存 | Supabase PostgreSQL（マップ本体は `jsonb`） |
| 実行環境 | Cloudflare Workers（OpenNext 経由の Next.js） |
| リアルタイム | Supabase Realtime（同時編集） |

---

## 2. アーキテクチャ

```mermaid
flowchart TB
    subgraph Client["🖥️ クライアント（ブラウザ）"]
        SPA["Next.js SPA<br/>React 19 + Zustand<br/>キャンバス描画"]
    end

    subgraph Edge["☁️ Cloudflare Workers（OpenNext）"]
        MW["middleware<br/>（/dashboard 保護）"]
        API["Route Handlers<br/>/api/*"]
        SSR["SSR/RSC ページ"]
    end

    subgraph Supabase["🗄️ Supabase（AWS / Tokyo 推奨）"]
        AUTH["Auth<br/>（JWT発行）"]
        PG[("PostgreSQL<br/>+ RLS")]
        RT["Realtime<br/>（broadcast/presence）"]
    end

    Stripe["💳 Stripe<br/>（サブスクリプション）"]

    SPA -->|"fetch /api/*<br/>Cookie(JWT)"| API
    SPA -->|"匿名キー + JWT<br/>（Realtime購読）"| RT
    SPA -->|初回HTML| SSR
    SPA -.->|遷移時| MW
    API -->|"anon client (RLS)<br/>or service_role"| PG
    API -->|getUser| AUTH
    API -->|"checkout/portal<br/>webhook検証"| Stripe
    Stripe -->|"Webhook<br/>(署名付き)"| API
    AUTH --- PG
```

### 主要な設計方針

- **二層のクライアント**: API は Cookie ベースの JWT で認証（`@supabase/ssr`）。Realtime は匿名キー＋JWT でブラウザから直接購読。
- **RLS を最終防衛線**: API が漏れても、PostgreSQL の Row Level Security で他人のデータには触れられない。
- **特権書き込みは service_role に限定**: 作成・共有トークン発行・バージョン作成・Stripe同期などは、所有権をサーバーで確認した上で `service_role` クライアントが実行（後述）。
- **Cloudflare はステートレス**: 永続データは保持しない。すべて Supabase に集約。

---

## 3. 技術スタック

| レイヤ | 技術 | バージョン | 用途 |
|---|---|---|---|
| フレームワーク | Next.js | 16.2.6 | App Router / Route Handlers / SSR |
| UI | React | 19.2.4 | コンポーネント |
| 言語 | TypeScript | 5.x | 型安全 |
| スタイル | Tailwind CSS | 4.x | スタイリング |
| 状態管理 | Zustand | 5.x | エディタの doc 状態・undo/redo |
| レイアウト計算 | d3-hierarchy | 3.x | ツリー自動整列 |
| PDF出力 | jspdf | 4.x | PDF エクスポート |
| 認証/DB SDK | @supabase/ssr, @supabase/supabase-js | 0.10 / 2.106 | Auth・DB・Realtime |
| 決済 | stripe, @stripe/stripe-js | 22 / 9 | サブスクリプション |
| ホスティング | @opennextjs/cloudflare, wrangler | 1.x / 4.x | Cloudflare Workers 化 |

> ⚠️ 本プロジェクトの Next.js はバージョン固有の規約差異がある（`AGENTS.md` 参照）。コード変更前に `node_modules/next/dist/docs/` の該当ガイドを確認すること。

---

## 4. ディレクトリ構成

```
app/
├── api/                         # サーバー API（Route Handlers）
│   ├── auth/signout/            # サインアウト
│   ├── maps/                    # マップ CRUD
│   │   ├── route.ts             #   GET一覧 / POST作成
│   │   └── [id]/
│   │       ├── route.ts         #   GET / PUT / DELETE
│   │       ├── duplicate/       #   複製
│   │       ├── share/           #   共有トークン 発行/切替/解除
│   │       ├── versions/        #   履歴 一覧/作成/取得/復元
│   │       └── comments/        #   コメント
│   ├── me/                      # 現在ユーザーのプラン情報
│   ├── public/[token]/          # 公開リンク（未認証 GET / PUT）
│   └── stripe/                  # checkout / portal / webhook
├── auth/callback/               # OAuth/メール確認 コールバック
├── auth/reset-password/         # パスワード再設定（申請）
├── auth/update-password/        # パスワード再設定（新PW入力）
├── dashboard/                   # マップ一覧（要ログイン）
├── editor/                      # エディタ本体
├── p/[token]/                   # 公開マップ閲覧/編集ページ
├── login/ pricing/ legal/       # ログイン・料金・規約
components/editor/               # エディタUI（Canvas, Toolbar, StylePanel …）
lib/
├── api/limits.ts                # 入力上限・エラー秘匿（セキュリティ）
├── editor/                      # layout, themes, export, thumbnail, types
├── plans.ts                     # プラン定義・ゲート判定
├── stripe/ supabase/            # クライアント生成
└── store/mapStore.ts            # Zustand ストア
middleware.ts                    # /dashboard 認証ガード（Edge）
next.config.ts                   # セキュリティヘッダ
supabase/migrations/             # DB スキーマ（0001〜0006）
```

---

## 5. データモデル

### ER 図

```mermaid
erDiagram
    auth_users ||--|| profiles : "1:1 (トリガー自動生成)"
    auth_users ||--o{ mindmaps : "所有"
    auth_users ||--o| subscriptions : "1:0..1"
    mindmaps ||--o{ mindmap_versions : "履歴"
    mindmaps ||--o{ mindmap_comments : "コメント"
    auth_users ||--o{ mindmap_comments : "投稿者"

    profiles {
        uuid id PK "= auth.users.id"
        text display_name
        text plan "free | pro"
        timestamptz created_at
    }
    mindmaps {
        uuid id PK
        uuid owner_id FK
        text title
        jsonb doc "マップ本体"
        text thumbnail_url "data URI"
        text public_token "共有トークン(128bit)"
        boolean public_can_edit
        text_array tags
        timestamptz created_at
        timestamptz updated_at
    }
    mindmap_versions {
        uuid id PK
        uuid map_id FK
        text title
        jsonb doc
        timestamptz created_at
    }
    mindmap_comments {
        uuid id PK
        uuid map_id FK
        text node_id
        uuid author_id FK
        text body "1..4000字"
        timestamptz created_at
    }
    subscriptions {
        uuid user_id PK "= auth.users.id"
        text stripe_customer_id
        text stripe_subscription_id
        text plan
        text status
        timestamptz current_period_end
    }
```

### テーブル詳細

#### `profiles`
- ユーザーのプロフィールとプラン。`id` は `auth.users(id)` を参照（`on delete cascade`）。
- 新規ユーザー登録時、`auth.users` への INSERT をトリガー `handle_new_user`（`security definer`）が検知し自動生成。
- **`plan` 列はユーザー自身が書き換え不可**（migration 0005）。書き込みは `service_role`（Stripe Webhook）または管理者 SQL のみ。

#### `mindmaps`
- マップ本体。`doc`（jsonb）にツリー構造・スタイル・吹き出し・枠・関連線・要約をすべて格納。
- `thumbnail_url` はダッシュボード一覧用の SVG サムネイル（`data:image/svg+xml;base64,...`）。
- `public_token` が非 NULL のとき共有中。`public_can_edit` で匿名編集の可否。
- **INSERT 禁止・UPDATE は編集列のみ許可**（migration 0006）。作成と共有トークン書き込みは `service_role` 経由。

#### `mindmap_versions`
- 20分ごとの自動スナップショット。**INSERT は `service_role` のみ**（直叩きによる履歴機能のタダ使い防止）。
- 保持: 最新 30 件 かつ 30 日以内（POST 時に best-effort で剪定）。

#### `mindmap_comments`
- ノード単位のコメント。`body` は 1〜4000 字制約。所有者のみ読み書き、投稿者のみ削除（RLS）。

#### `subscriptions`
- Stripe 連携状態。**書き込みは `service_role`（Webhook）のみ**、本人は SELECT 可。
- 手動 Pro（友人付与）はこの行が存在しない＝Stripe 契約なしと判別できる。

---

## 6. 認証・認可

### 認証フロー（メール / OAuth）

```mermaid
sequenceDiagram
    autonumber
    participant U as ユーザー
    participant B as ブラウザ(SPA)
    participant CB as /auth/callback
    participant SA as Supabase Auth
    participant PG as PostgreSQL

    rect rgb(238,242,255)
    note over U,PG: OAuth（Google/GitHub）
    U->>B: 「Googleでログイン」
    B->>SA: signInWithOAuth(redirectTo=/auth/callback)
    SA-->>B: プロバイダ同意画面へ
    B->>CB: ?code=... で戻る
    CB->>SA: exchangeCodeForSession(code)
    SA-->>CB: セッション(Cookie)発行
    CB-->>B: /dashboard へリダイレクト
    end

    rect rgb(236,253,245)
    note over U,PG: メール確認 / パスワードリセット
    U->>B: signUp / resetPasswordForEmail<br/>(emailRedirectTo=/auth/callback)
    SA-->>U: 確認メール送信
    U->>CB: メールのリンク（?code= または ?token_hash=&type=）
    alt token_hash 方式（別端末でもOK）
        CB->>SA: verifyOtp({type, token_hash})
    else code 方式（同一ブラウザのみ）
        CB->>SA: exchangeCodeForSession(code)
    end
    SA-->>CB: セッション発行
    CB-->>B: next へリダイレクト
    end
```

### 認可の多層防御

```mermaid
flowchart TD
    R["リクエスト"] --> L1{"① middleware<br/>/dashboard は<br/>ログイン必須"}
    L1 -->|未ログイン| X1["/login へ"]
    L1 -->|OK| L2{"② Route Handler<br/>getUser() で本人確認"}
    L2 -->|未認証| X2["401"]
    L2 -->|OK| L3{"③ プランゲート<br/>402/403"}
    L3 -->|超過| X3["PLAN_LIMIT"]
    L3 -->|OK| L4{"④ RLS / 列権限<br/>（PostgreSQL）"}
    L4 -->|他人の行| X4["0件/404"]
    L4 -->|OK| OK["処理実行"]
```

| 層 | 実装 | 守る対象 |
|---|---|---|
| ① ルート保護 | `middleware.ts`（Edge） | 未ログインの `/dashboard` 流入 |
| ② 本人確認 | 各 Route Handler の `supabase.auth.getUser()` | 未認証 API 呼び出し |
| ③ プランゲート | `lib/plans.ts`（サーバー側で 402/403） | 課金回避 |
| ④ 行・列レベル | RLS ポリシー＋`GRANT`（migration 0005/0006） | IDOR・PostgREST 直叩き |

### service_role の使いどころ
特権書き込みは「ユーザークライアント（RLS）で所有権を SELECT 確認 → `service_role` で書き込み」の二段構え：

- マップ**作成**（INSERT は authenticated から revoke 済）
- **共有トークン**発行・編集フラグ更新（`public_token`/`public_can_edit` は revoke 済）
- **バージョン**作成（INSERT は revoke 済）
- **公開リンク経由の匿名編集**（`/api/public/[token]` PUT、token＋`public_can_edit` を検証）
- **Stripe Webhook** による `subscriptions`/`profiles.plan` 同期

> `service_role` キーは `SUPABASE_SERVICE_ROLE_KEY`（非 `NEXT_PUBLIC`）でサーバーのみ。クライアントには絶対に露出させない。

---

## 7. セキュリティ設計

### セキュリティヘッダ（`next.config.ts`、全レスポンス）

| ヘッダ | 値 | 目的 |
|---|---|---|
| `X-Frame-Options` | `SAMEORIGIN` | クリックジャッキング防止 |
| `Content-Security-Policy` | `frame-ancestors 'self'` | iframe 埋め込み制限 |
| `X-Content-Type-Options` | `nosniff` | MIME スニッフィング防止 |
| `Referrer-Policy` | `strict-origin-when-cross-origin` | リファラ経由の情報漏れ抑制 |
| `Permissions-Policy` | camera/mic/geo/cohort 無効 | 不要機能の遮断 |
| `Strict-Transport-Security` | `max-age=63072000; includeSubDomains` | HTTPS 強制 |

> CSP の `script-src` 厳格化は Next の inline hydration を壊すため未適用（`frame-ancestors` のみ）。

### 入力上限（`lib/api/limits.ts`）— Denial of Wallet / クラッシュ対策

| 項目 | 上限 | 対象 |
|---|---|---|
| `doc`（マップ本体） | 2,000,000 bytes・循環参照は拒否 | 作成 / 更新 / 履歴 / 公開編集 |
| `thumbnail_url` | `data:image/svg+xml;base64,...` のみ・256,000 字 | 更新 / 公開編集 |
| `title` | 300 字にクランプ | 作成 / 更新 / 公開編集 |

### XSS 対策
- ノード名・コメント等の描画は React（SVG `<text>` 含む）で自動エスケープ。
- リッチテキストは `RichEditor` 内で `escapeHtml` + 書式付き color 値のみ許可（`innerHTML` 書き込み箇所を限定）。
- サムネイル SVG 生成時も `escapeXml`。

### 脅威 → 対策 対応表

| 脅威 | 対策 | 実装 |
|---|---|---|
| IDOR（他人のマップ取得） | RLS（所有者一致） | 全テーブル |
| 課金回避（plan 直書き） | 列レベル GRANT | migration 0005 |
| 課金回避（直叩きで上限突破） | INSERT/UPDATE revoke + service_role | migration 0006 |
| 公開SELECT漏洩 | 漏洩ポリシー撤去・token 照合のみ | migration 0004 |
| 巨大JSON/循環でDoW・クラッシュ | doc サイズ上限・直列化拒否 | lib/api/limits.ts |
| サムネイル経由の追跡/SSRF | data URI 形式のみ許可 | lib/api/limits.ts |
| DB 内部構造の情報漏洩 | 生エラー秘匿（汎用メッセージ） | `serverError()` |
| オープンリダイレクト | 内部パスのみ許可 | `lib/safe-next.ts` |
| クリックジャッキング | X-Frame-Options / CSP | next.config.ts |
| Webhook 偽装 | 署名検証 | stripe/webhook |
| ブルートフォース（ログイン） | Supabase Auth 標準レート制限 | Supabase 側 |

### 残存リスク（運用で対応）
- **API レート制限なし** → Cloudflare WAF ルール推奨（公開エンドポイント・決済）。
- **E2E 暗号化なし** → 運営者・インフラ提供者は内容を読める（クラウド標準モデル）。
- **認証メールは同一ブラウザ前提**（独自 SMTP 未設定）。別端末対応は SMTP + token_hash テンプレートで解消可能。

---

## 8. API リファレンス

すべて Cookie の JWT で認証（公開エンドポイントを除く）。エラーは 4xx/5xx + JSON。

| メソッド | パス | 認証 | 概要 | 主なゲート |
|---|---|---|---|---|
| GET | `/api/me` | 任意 | 現在ユーザーのプラン情報 | — |
| GET | `/api/maps` | 要 | 自分のマップ一覧 | — |
| POST | `/api/maps` | 要 | マップ作成（doc付き=インポート） | maxMaps / canImport / docサイズ |
| GET | `/api/maps/[id]` | 要 | マップ取得 | RLS |
| PUT | `/api/maps/[id]` | 要 | 部分更新（title/doc/thumbnail/tags） | docサイズ / thumb検証 |
| DELETE | `/api/maps/[id]` | 要 | 削除 | RLS |
| POST | `/api/maps/[id]/duplicate` | 要 | 複製 | maxMaps |
| GET | `/api/maps/[id]/versions` | 要 | 履歴一覧 | RLS |
| POST | `/api/maps/[id]/versions` | 要 | スナップショット作成 | canUseHistory / 20分スロットル |
| GET | `/api/maps/[id]/versions/[vid]` | 要 | 履歴の doc 取得 | RLS |
| POST | `/api/maps/[id]/versions/[vid]` | 要 | 復元（現状を履歴化してから上書き） | canUseHistory |
| GET | `/api/maps/[id]/comments` | 要 | コメント一覧（`?node=`） | RLS |
| POST | `/api/maps/[id]/comments` | 要 | コメント追加 | RLS / 4000字 |
| DELETE | `/api/maps/[id]/comments/[cid]` | 要 | コメント削除（投稿者） | RLS |
| POST | `/api/maps/[id]/share` | 要 | 共有トークン発行 | canShare |
| PATCH | `/api/maps/[id]/share` | 要 | 編集フラグ切替 | canShare |
| DELETE | `/api/maps/[id]/share` | 要 | 共有解除 | — |
| GET | `/api/public/[token]` | 公開 | 公開マップ取得 | token 照合 |
| PUT | `/api/public/[token]` | 公開 | 匿名編集 | public_can_edit / docサイズ |
| POST | `/api/stripe/checkout` | 要 | Checkout セッション生成 | — |
| POST | `/api/stripe/portal` | 要 | 顧客ポータル生成 | — |
| POST | `/api/stripe/webhook` | 署名 | サブスク状態同期 | 署名検証 |
| POST | `/api/auth/signout` | 要 | サインアウト | — |
| GET | `/auth/callback` | 公開 | OAuth/メール確認 | code / token_hash |

---

## 9. プラン制御（課金ゲート）

`lib/plans.ts` がプラン定義とゲート判定を一元管理。**判定はすべてサーバー側**で行い、クライアントの無効化に依存しない。

```mermaid
flowchart LR
    REQ["API リクエスト"] --> P["profiles.plan を取得"]
    P --> G{"canCreateMap /<br/>canShare /<br/>canUseHistory /<br/>canImport /<br/>canExport"}
    G -->|許可| DO["処理（service_role 等）"]
    G -->|不可| E["402 / 403<br/>PLAN_LIMIT"]
```

| プラン | maxMaps | export | import | share | history |
|---|---|---|---|---|---|
| free | 2 | なし | × | × | × |
| pro | 無制限(-1) | png/pdf/json | ✅ | ✅ | ✅ |

> ⚠️ **重要な運用前提**: `PLAN_LIMITS_DISABLED = DISABLE_PLAN_LIMITS==="true" || NODE_ENV!=="production"`。本番では `NODE_ENV=production` かつ `DISABLE_PLAN_LIMITS` 未設定であることを必ず確認（さもないと全制限が無効化＝課金回避・重課金リスク）。

---

## 10. 決済（Stripe）

```mermaid
sequenceDiagram
    autonumber
    participant U as ユーザー
    participant API as /api/stripe/*
    participant S as Stripe
    participant WH as /api/stripe/webhook
    participant PG as Supabase

    U->>API: POST /checkout (interval)
    API->>S: customers.create / checkout.sessions.create<br/>metadata.user_id
    S-->>U: Checkout ページ（決済）
    U->>S: カード入力・支払い
    S->>WH: Webhook（署名付き）<br/>checkout.session.completed 等
    WH->>WH: constructEventAsync で署名検証
    WH->>S: subscriptions.retrieve
    WH->>PG: subscriptions upsert + profiles.plan=pro
    Note over U,PG: 再読込で Pro 機能解放
```

- **料金**: ¥500/月・¥5,000/年（`STRIPE_PRICE_PRO_MONTHLY` / `STRIPE_PRICE_PRO_ANNUAL`）。
- **Webhook**: `constructEventAsync`（Node/Workers 両対応）で署名検証。`user_id` は metadata から解決、無ければ `stripe_customer_id` で逆引き。
- **同期イベント**: `customer.subscription.created/updated/deleted`、`checkout.session.completed`。`active`/`trialing` を pro、他を free に。
- **解約・支払い変更**: `/api/stripe/portal`（Billing Portal）。
- **手動 Pro**: Stripe を通さず `profiles.plan='pro'`（[ADMIN.md](../ADMIN.md)）。`subscriptions` 行なし＝解約・更新の概念なし。

---

## 11. リアルタイム同時編集

Supabase Realtime の **broadcast + presence** を使用（postgres_changes はフォールバック通知のみ）。

```mermaid
flowchart LR
    A["編集者A タブ"] -->|"broadcast doc<br/>(600ms debounce)"| CH(("channel<br/>map:&lt;id&gt;:live"))
    B["編集者B タブ"] -->|broadcast doc| CH
    CH -->|"他者の doc 受信<br/>→ ストアに反映"| A
    CH -->|presence: focus共有| B
```

| パラメータ | 値 | 意味 |
|---|---|---|
| チャンネル | `map:<id>:live` | マップ単位 |
| broadcast デバウンス | 600ms | doc 送信頻度 |
| マージ戦略 | last-write-wins | 後勝ち（CRDT なし） |
| presence | フォーカス変更時のみ | 「誰がどの要素を操作中か」 |
| アイドル切断 | 前面10分 / 非表示2分 | 接続枠・メッセージ節約 |
| 同時編集上限 | 100人/マップ | 超過分は同期なしで編集継続 |
| 同一ブラウザのタブ上限 | 3タブ | BroadcastChannel で検知・ブロック |

> 設計上の割り切り: 重なる同時編集は後勝ち（別ノードの編集は問題なし）。厳密な競合解決には Yjs 等の CRDT が必要で現状はスコープ外。

---

## 12. 自動保存・バージョン履歴・サムネイル

```mermaid
flowchart TD
    EDIT["編集（ストア更新 dirty=true）"] --> DEB{"デバウンス"}
    DEB -->|"local 700ms / cloud 5s"| SAVE["saveNow()"]
    CTRLS["Ctrl+S（明示）"] --> SAVE
    SAVE --> DEST{"保存先"}
    DEST -->|公開編集| PUB["PUT /api/public/[token]"]
    DEST -->|クラウド| CLOUD["PUT /api/maps/[id]"]
    DEST -->|未ログイン| LS["localStorage"]
    CLOUD --> VER{"前回から20分?"}
    VER -->|Yes| SNAP["POST versions（スナップショット）"]
    SAVE --> THUMB["サムネイルSVG生成（クライアント）"]
```

- **自動保存**: `dirty` を監視し、`local 700ms` / `cloud 5000ms` デバウンス後に保存。`saving` ガードで多重送信防止。
- **明示保存（Ctrl+S / Cmd+S）**: `saveNow()` を共有。capture フェーズで keydown を捕捉（編集中でも有効・ブラウザの保存ダイアログ抑止）。未変更時はネットワーク書き込みをスキップしトーストのみ。
- **バージョン履歴（Pro）**: 20分間隔で自動スナップショット。サーバー側で 20分スロットル、保持は最新30件/30日。復元時は現状を先に履歴化してから上書き（復元自体も取り消し可能）。
- **サムネイル**: クライアントで 240×140 の軽量 SVG を生成し `data URI` で `thumbnail_url` に保存（一覧表示用）。

---

## 13. 共有機能（公開トークン）

```mermaid
flowchart TD
    O["オーナー"] -->|"POST share (canEdit)"| GEN["randomBytes(16)→hex<br/>= 128bit トークン"]
    GEN --> URL["/p/&lt;token&gt;"]
    URL --> VIEW{"public_can_edit?"}
    VIEW -->|false| RO["閲覧専用 ReadOnlyMapView"]
    VIEW -->|true| RW["EditorShell（匿名編集）<br/>PUT /api/public/[token]"]
    O -->|DELETE share| REVOKE["token=null<br/>（即時無効化）"]
```

- トークンは `crypto.randomBytes(16)`（128bit）で推測不可。`public_token` にユニーク制約＋部分インデックス。
- 公開取得・匿名編集は `service_role` ＋ token 完全一致でのみ実行（漏洩を招く公開 RLS は migration 0004 で撤去済）。
- 匿名編集は `public_can_edit=true` のときのみ許可。`owner_id` は変更しない。
- 解除はプラン制限の対象外（Pro→Free 降格後も既存共有を取り消せる）。

---

## 14. デプロイ・インフラ

```mermaid
flowchart LR
    DEV["ローカル<br/>npm run dev"] --> GIT["git push origin main"]
    GIT -->|自動| CFB["Cloudflare ビルド<br/>(OpenNext)"]
    DEV -->|手動| CLI["npm run cf:deploy<br/>(wrangler)"]
    CFB --> WORKER["Cloudflare Workers<br/>本番"]
    CLI --> WORKER
    WORKER --> SUPA["Supabase（本番）"]
    WORKER --> STRIPE["Stripe（本番）"]
```

- **ビルド**: `@opennextjs/cloudflare` が Next.js を Workers 用にバンドル（`.open-next/`）。設定は `wrangler.jsonc` / `open-next.config.ts`。
- **ミドルウェア**: Cloudflare は Edge ミドルウェアのみ対応のため、`proxy.ts` ではなく旧 `middleware.ts` 規約を使用。
- **シークレット**: `wrangler secret put <NAME>` もしくは Cloudflare ダッシュボードの Secret で登録（`wrangler.jsonc` に平文で書かない）。
- **デプロイ手順の詳細**: [../DEPLOY.md](../DEPLOY.md)。

### 推奨 Cloudflare WAF（運用追加）
| ルール | 対象 | しきい値 |
|---|---|---|
| public-read | `/api/public/` | 60 req/分/IP |
| stripe | `/api/stripe/checkout`,`/portal` | 20 req/分/IP |
| api-write | `/api/maps` | 120 req/分/IP |

---

## 15. 環境変数一覧

| 変数 | 種別 | 用途 |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | 公開 | Supabase プロジェクト URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | 公開 | 匿名キー（RLS 前提） |
| `SUPABASE_SERVICE_ROLE_KEY` | **秘密** | 特権書き込み（サーバー専用） |
| `NEXT_PUBLIC_APP_URL` | 公開 | アプリの公開 URL |
| `STRIPE_SECRET_KEY` | **秘密** | Stripe API |
| `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` | 公開 | Stripe.js |
| `STRIPE_WEBHOOK_SECRET` | **秘密** | Webhook 署名検証 |
| `STRIPE_PRICE_PRO_MONTHLY` | 公開 | 月額 price ID |
| `STRIPE_PRICE_PRO_ANNUAL` | 公開 | 年額 price ID（任意） |
| `DISABLE_PLAN_LIMITS` | 任意 | 開発用。**本番では未設定**にすること |
| `NODE_ENV` | 環境 | 本番は `production`（プランゲート有効化に必須） |

> 秘密値は `.env*`（gitignore 済）または Cloudflare Secret に保存。`SUPABASE_SERVICE_ROLE_KEY` の露出は RLS 全バイパスに直結するため最重要。

---

## 16. データベースマイグレーション

`supabase/migrations/` を **番号昇順で** Supabase SQL Editor に適用する。

| ファイル | 内容 |
|---|---|
| `0001_init.sql` | profiles / mindmaps / subscriptions、RLS、`handle_new_user` トリガー |
| `0002_share_versions_comments.sql` | 公開トークン列、versions / comments テーブル、Realtime publication |
| `0003_public_edit.sql` | `public_can_edit` フラグ追加 |
| `0004_drop_public_select.sql` | 漏洩を招く公開 SELECT ポリシーを撤去 |
| `0005_lock_profiles_plan.sql` | `profiles.plan` の直接書き換えを禁止（列レベル GRANT） |
| `0006_lock_plan_gates.sql` | mindmaps/versions の直叩きによる課金回避を封鎖 |

> 0004〜0006 はセキュリティ必須。本番 DB に適用済みであることを確認（[ADMIN.md](../ADMIN.md) の検証 SQL 参照）。

---

## 17. 既知の制約・今後の課題

| 区分 | 内容 | 解消策（候補） |
|---|---|---|
| 認証メール | 確認/リセットは同一ブラウザ前提（SMTP 未設定） | 無料 SMTP（Resend/Brevo）+ token_hash テンプレート |
| 同時編集 | last-write-wins（重なる編集は後勝ち） | CRDT（Yjs）導入 |
| レート制限 | アプリ内になし | Cloudflare WAF ルール |
| 機密性 | E2E 暗号化なし（運営者は内容閲覧可） | クライアント側暗号化（大規模変更） |
| 大容量マップ | Realtime broadcast 上限 ~256KB | 上限超は postgres_changes フォールバック |
| メール送信量 | Supabase 標準メールは本番非対応の送信制限 | 独自 SMTP |

---

### 付録: 主要な調整値（チューニング一覧）

| 定数 | 値 | 定義場所 |
|---|---|---|
| ローカル自動保存デバウンス | 700ms | EditorShell |
| クラウド自動保存デバウンス | 5,000ms | EditorShell |
| バージョン作成間隔 | 20分 | EditorShell / versions API |
| 履歴保持 | 30件 / 30日 | versions API |
| live broadcast デバウンス | 600ms | EditorShell |
| アイドル切断 | 10分 / 非表示2分 | EditorShell |
| 同時編集上限 | 100人 | EditorShell |
| 同一ブラウザ タブ上限 | 3 | EditorShell |
| doc サイズ上限 | 2,000,000 bytes | lib/api/limits.ts |
| thumbnail 上限 | 256,000 字 | lib/api/limits.ts |
| title 上限 | 300 字 | lib/api/limits.ts |
| 公開トークン | 128bit (16 bytes hex) | share API |

---

*本書はコードベースの実装に基づく。実装変更時は本書も更新すること。*
