-- Phase: 「共有されたマップ」をダッシュボードに表示
-- 他人の共有リンク(/p/:token)を「ログイン中」のユーザーが開いたら、その事実を記録する。
-- ダッシュボードはこの記録を使って「共有されたマップ」セクションを表示する。

create table if not exists public.shared_access (
  user_id uuid not null references auth.users(id) on delete cascade,
  map_id uuid not null references public.mindmaps(id) on delete cascade,
  first_opened_at timestamptz not null default now(),
  last_opened_at timestamptz not null default now(),
  primary key (user_id, map_id)
);

create index if not exists shared_access_user_idx on public.shared_access(user_id, last_opened_at desc);

alter table public.shared_access enable row level security;

-- 自分のアクセス記録のみ閲覧可（ダッシュボード表示用）。
drop policy if exists "shared_access select own" on public.shared_access;
create policy "shared_access select own"
  on public.shared_access for select
  using (auth.uid() = user_id);

-- 自分の記録のみ削除可（ダッシュボードの一覧から外す用）。
drop policy if exists "shared_access delete own" on public.shared_access;
create policy "shared_access delete own"
  on public.shared_access for delete
  using (auth.uid() = user_id);

-- INSERT/UPDATE は service_role（公開リンクをサーバで読み込む時の記録）でのみ行う。
-- authenticated 向けの INSERT ポリシーを敢えて作らないことで、
-- 任意の map_id を直接 insert して未共有マップの閲覧権を得る権限昇格を防ぐ。
