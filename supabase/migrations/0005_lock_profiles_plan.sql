-- Security fix（必須）: ユーザーが自分の profiles.plan を直接書き換えて Pro に昇格できる
-- 課金回避（権限昇格）脆弱性を塞ぐ。
--
-- 背景:
--   RLS ポリシー "profiles are updatable by owner" は自分の行の UPDATE を許可するが、
--   列レベルの制限がない。anon キーは公開され、各ユーザーは有効な JWT を持つため、
--   ブラウザのコンソール等から PostgREST を直接叩いて
--     update public.profiles set plan = 'pro' where id = auth.uid();
--   を実行され、Stripe を介さず無料で Pro 機能を恒久取得できてしまう。
--
-- 対策:
--   profiles への UPDATE 権限を display_name 列だけに絞る。
--   plan の書き込みは Stripe Webhook (service_role) のみが行う。
--   service_role は本 revoke の対象外なので Webhook 同期は影響を受けない。
--   新規登録時の profiles 行作成は security definer トリガー (INSERT) なので影響なし。

revoke update on public.profiles from anon, authenticated;
grant update (display_name) on public.profiles to authenticated;
