-- マップ作成の上限チェックを、数えることと INSERT を不可分にする。
--
-- これまでは API が「数える」→「service_role で INSERT する」の 2 段で行っていた。
-- 間にロックも制約も無いため、同時に 20 本投げれば全部が `count < maxMaps` を
-- 通り抜け、無料プランの上限を超えてマップを作れた（メモリ上のレート制限は
-- isolate ごとなので防げない）。
--
-- 上限値そのものは **アプリから渡す**（0010 の ai_try_consume と同じ構え）。
-- プランの定義は lib/plans.ts の 1 か所に置いたままにしたいので、
-- SQL 側に数字を持たせない。p_max が -1 なら無制限。
--
-- 戻り値: { ok: true, id } | { ok: false, reason: 'PLAN_LIMIT', used, limit }
create or replace function public.create_map_for_owner(
  p_user uuid,
  p_max integer,
  p_title text,
  p_doc jsonb,
  p_thumbnail_url text default null,
  p_tags text[] default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_used integer;
  v_id uuid;
begin
  -- 同じ利用者の作成要求を直列化する。profiles の行を取るのは
  -- mindmaps にはまだ無い行を数えるため（行が無いものはロックできない）。
  perform 1 from public.profiles where id = p_user for update;

  select count(*) into v_used from public.mindmaps where owner_id = p_user;

  if p_max <> -1 and v_used >= p_max then
    return jsonb_build_object('ok', false, 'reason', 'PLAN_LIMIT', 'used', v_used, 'limit', p_max);
  end if;

  insert into public.mindmaps (owner_id, title, doc, thumbnail_url, tags)
       values (p_user, p_title, p_doc, p_thumbnail_url, p_tags)
    returning id into v_id;

  return jsonb_build_object('ok', true, 'id', v_id);
end;
$$;

-- 実行は API（service_role）からのみ。クライアントから直接呼べると
-- owner_id を他人にして作れてしまう。
revoke all on function public.create_map_for_owner(uuid, integer, text, jsonb, text, text[])
  from anon, authenticated, public;
