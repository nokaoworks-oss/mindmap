# 運用・管理手順

管理者（運営者）向けの運用操作メモ。Supabase 本番プロジェクトの SQL Editor / Table Editor から実行する。

## 特別アカウント（友人などに無料で Pro を付与）

`profiles.plan` を `pro` にするだけで全機能（マップ無制限・共有・履歴・出力・インポート）が解放される。
コード変更・課金は一切不要。`migration 0005` により一般ユーザーは自分の `plan` を書き換えられず、
**管理者（postgres 権限の SQL Editor / Table Editor）だけが付与・解除できる**。

> 前提: 対象者に先にサインアップしてもらう（登録時に `profiles` 行が自動作成される）。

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
