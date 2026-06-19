# 運用・管理手順

管理者（運営者）向けの運用操作メモ。Supabase 本番プロジェクトの SQL Editor / Table Editor から実行する。

## 特別アカウント（友人などに無料で Pro を付与）

`profiles.plan` を `pro` にするだけで全機能（マップ無制限・共有・履歴・出力・インポート）が解放される。
コード変更・課金は一切不要。`migration 0005` により一般ユーザーは自分の `plan` を書き換えられず、
**管理者（postgres 権限の SQL Editor / Table Editor）だけが付与・解除できる**。

> 前提: 対象者に先にサインアップしてもらう（登録時に `profiles` 行が自動作成される）。
> サインアップしてもらわず、こちらで事前に作成して渡すこともできる（下記「事前作成」参照）。

### 事前にアカウントを作成して渡す（サインアップ不要）

友人に登録作業をさせず、こちらでアカウントを用意して無料 Pro として渡す手順。

1. Supabase → Authentication → Users → **Add user**
2. メールアドレス＋ダミーパスワードを入力し、**Auto Confirm User を ON**
   （メール確認済み状態で作成され、確認メールも送信されない）
3. 作成と同時に `handle_new_user` トリガーが `profiles` 行を自動生成するので、下記「付与する」の SQL で `plan = 'pro'` にする
4. 相手に「ログイン URL・メールアドレス・ダミーパスワード」を伝える

- パスワード変更: 本人がログイン後に `/auth/update-password` を開けば、メールなしで新パスワードに変更できる（ダミーのままでも利用可）。
- SQL で直接 `auth.users` に INSERT する方法はパスワードの bcrypt ハッシュ化等が必要で事故りやすいため、**ダッシュボードの Add user を推奨**。

### 付与する（メールで指定）

```sql
update public.profiles
set plan = 'pro'
where id = (select id from auth.users where email = 'friend@example.com');
```

複数人まとめて:

```sql
update public.profiles
set plan = 'pro'
where id in (select id from auth.users where email in ('a@example.com', 'b@example.com'));
```

→ 対象者がページを再読み込みすると反映される。

### 解除する（無料に戻す）

```sql
update public.profiles set plan = 'free'
where id = (select id from auth.users where email = 'friend@example.com');
```

### 無料 Pro アカウントの一覧（管理・把握）

課金 Pro（Stripe 契約あり）と無料 Pro（手動付与＝Stripe 契約なし）は `subscriptions` 行の有無で判別できる。
以下は **手動付与した無料 Pro だけ** を一覧する:

```sql
select u.email, p.plan, p.created_at
from public.profiles p
join auth.users u on u.id = p.id
left join public.subscriptions s on s.user_id = p.id
where p.plan = 'pro' and s.user_id is null
order by p.created_at desc;
```

### 注意
- これらの操作は SQL Editor / Table Editor（postgres 権限）で行うため、RLS / 列権限の制限を受けずに `plan` を変更できる（＝管理者専用操作）。
- 手動 Pro は Stripe を通らないため課金は発生せず、解約・更新の概念もない。`free` に戻すまで Pro のまま。
- クリック操作なら Table Editor → `profiles` で対象行の `plan` を編集してもよいが、メールが表示されないため上記 SQL の方が確実。

## ユーザーの削除

Supabase → Authentication → Users → 対象ユーザー → **Delete user** で削除する。
スキーマの外部キー `on delete cascade` により、関連データ（`profiles` / `mindmaps` →
`mindmap_versions`・`mindmap_comments` / `subscriptions`）も自動で全削除される。

SQL で行う場合（同じくカスケード削除）:

```sql
delete from auth.users where email = 'friend@example.com';
```

### 注意
- 手動 Pro（Stripe 契約なし）はこの操作だけで完結する。
- Stripe 課金中のユーザーを削除する場合は、`auth.users` の削除では Stripe 側の課金は止まらない。
  先に Stripe ダッシュボードでサブスクリプションをキャンセルしてから削除すること。
- 個人情報の最小化のため、退会処理では **Stripe 側の Customer も削除（または匿名化）** する。
  Customer にはメールアドレスと決済履歴が残るため、`auth.users` の削除だけでは当該情報が Stripe に残存する。
  Stripe ダッシュボード → Customers → 対象 → Delete customer（サブスクキャンセル後）で削除する。
  プライバシーポリシー「退会・データ削除」で「決済の顧客情報を含めて削除する」と表明しているため、必ず実施すること。
