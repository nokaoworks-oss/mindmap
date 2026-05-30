-- Mindmap SaaS 初期スキーマ
-- Supabase の SQL Editor にこのファイルの内容を貼り付けて実行してください。

-- 拡張
create extension if not exists "pgcrypto";

-- ============ profiles ============
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  plan text not null default 'free',         -- 'free' | 'pro'
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "profiles are viewable by owner"
  on public.profiles for select using (auth.uid() = id);
create policy "profiles are updatable by owner"
  on public.profiles for update using (auth.uid() = id);

-- 新規ユーザー登録時に profiles 行を自動作成
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1)));
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ============ mindmaps ============
create table if not exists public.mindmaps (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  title text not null default '無題のマインドマップ',
  doc jsonb not null,
  thumbnail_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists mindmaps_owner_idx on public.mindmaps(owner_id, updated_at desc);

alter table public.mindmaps enable row level security;

create policy "owners can read their maps"
  on public.mindmaps for select using (auth.uid() = owner_id);
create policy "owners can insert their maps"
  on public.mindmaps for insert with check (auth.uid() = owner_id);
create policy "owners can update their maps"
  on public.mindmaps for update using (auth.uid() = owner_id);
create policy "owners can delete their maps"
  on public.mindmaps for delete using (auth.uid() = owner_id);

-- ============ subscriptions ============
create table if not exists public.subscriptions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  stripe_customer_id text unique,
  stripe_subscription_id text unique,
  plan text not null default 'free',
  status text,                                -- active | canceled | past_due ...
  current_period_end timestamptz,
  updated_at timestamptz not null default now()
);

alter table public.subscriptions enable row level security;

-- 閲覧のみ本人に許可。書き込みは service_role(Stripe Webhook) のみ。
create policy "users can read their subscription"
  on public.subscriptions for select using (auth.uid() = user_id);
