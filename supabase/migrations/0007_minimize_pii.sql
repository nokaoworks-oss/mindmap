-- 個人情報の最小化: 新規登録時の表示名デフォルトから「メールアドレス由来の値」を除去する。
--   旧挙動: display_name 未指定のとき split_part(email,'@',1)（メールの @ 前）を保存していた。
--   新挙動: 利用者が指定した display_name のみ採用し、無ければ汎用値 'ユーザー' を保存する。
-- これにより、当方テーブルにメール断片を保持しない（メール本体は Supabase Auth が管理）。
-- 既存行には影響しない（必要なら運用で表示名をクリアする）。
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'display_name', 'ユーザー'));
  return new;
end;
$$;
