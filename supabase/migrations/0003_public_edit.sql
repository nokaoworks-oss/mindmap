-- Phase: 公開リンクに編集権限フラグを追加
-- public_token を持つマップに対して、リンク所持者の編集を許可するかどうかのフラグ。
-- 実際の書き込み認可はサーバ側 (service_role) で「token 一致 AND public_can_edit = true」を
-- 検証してから行う。RLS では owner のみ update できる従来ポリシーを維持。

alter table public.mindmaps
  add column if not exists public_can_edit boolean not null default false;
