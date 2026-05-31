-- Phase: 共有・バージョン履歴・コメント
-- 既存の mindmaps テーブルに公開トークンを追加し、関連テーブル2つを新設。

-- ============ mindmaps: 公開トークン ============
alter table public.mindmaps
  add column if not exists public_token text unique,
  add column if not exists tags text[];

create index if not exists mindmaps_public_token_idx on public.mindmaps(public_token) where public_token is not null;
create index if not exists mindmaps_tags_idx on public.mindmaps using gin (tags);

-- 公開トークンが設定されている行は、未認証ユーザーでも閲覧可能にする。
-- API 側で .eq('public_token', token) を必須にして実質トークン認可とする。
create policy "anyone can read shared maps"
  on public.mindmaps for select
  using (public_token is not null);

-- ============ mindmap_versions ============
create table if not exists public.mindmap_versions (
  id uuid primary key default gen_random_uuid(),
  map_id uuid not null references public.mindmaps(id) on delete cascade,
  title text,
  doc jsonb not null,
  created_at timestamptz not null default now()
);

create index if not exists mindmap_versions_map_idx on public.mindmap_versions(map_id, created_at desc);

alter table public.mindmap_versions enable row level security;

create policy "owners can read versions"
  on public.mindmap_versions for select using (
    exists (select 1 from public.mindmaps m where m.id = mindmap_versions.map_id and m.owner_id = auth.uid())
  );
create policy "owners can insert versions"
  on public.mindmap_versions for insert with check (
    exists (select 1 from public.mindmaps m where m.id = map_id and m.owner_id = auth.uid())
  );
create policy "owners can delete versions"
  on public.mindmap_versions for delete using (
    exists (select 1 from public.mindmaps m where m.id = mindmap_versions.map_id and m.owner_id = auth.uid())
  );

-- ============ mindmap_comments ============
create table if not exists public.mindmap_comments (
  id uuid primary key default gen_random_uuid(),
  map_id uuid not null references public.mindmaps(id) on delete cascade,
  node_id text not null,
  author_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (length(body) > 0 and length(body) <= 4000),
  created_at timestamptz not null default now()
);

create index if not exists mindmap_comments_map_node_idx on public.mindmap_comments(map_id, node_id, created_at);

alter table public.mindmap_comments enable row level security;

create policy "owners can read comments"
  on public.mindmap_comments for select using (
    exists (select 1 from public.mindmaps m where m.id = mindmap_comments.map_id and m.owner_id = auth.uid())
  );
create policy "owners can insert comments"
  on public.mindmap_comments for insert with check (
    auth.uid() = author_id and
    exists (select 1 from public.mindmaps m where m.id = map_id and m.owner_id = auth.uid())
  );
create policy "authors can delete their comments"
  on public.mindmap_comments for delete using (auth.uid() = author_id);

-- ============ Realtime publication ============
-- Allow Supabase Realtime to broadcast row changes for mindmaps.
alter publication supabase_realtime add table public.mindmaps;
