-- AI（Cloudflare Workers AI）のクォータと課金ガード。
--
-- 目的:
--   1. Workers AI の無料枠（10,000 Neurons/日）を絶対に超えない = 一切課金させない
--   2. プラン別の利用上限（Free: 2回/月 / Pro: 10回/日）を PostgREST 直叩きで回避できないようにする
--
-- 設計方針:
--   - 課金ガードは「1日あたりの総リクエスト数」で行う。生成時の max_tokens を固定しているため
--     1リクエストの最悪 Neuron 消費に上限があり、「リクエスト数 × 最悪値 < 無料枠」を
--     算数で保証できる（定数は lib/ai/budget.ts 側で定義）。Neuron の実測値は
--     観測・チューニング用に記録するだけでゲートには使わない（確実性と単純さを優先）。
--   - チェックと加算は単一関数 ai_try_consume() で原子的に行う。読んでから書くまでの間に
--     別リクエストが割り込んで枠を超える競合を防ぐ。
--   - 0005/0006 と同じ方針で、書き込み経路は service_role（API）に一本化する。

-- 全体の日次消費（課金ガード本体）。1日1行。
create table if not exists public.ai_daily_budget (
  day date primary key,
  requests integer not null default 0,
  neurons integer not null default 0   -- 実測の累計。観測用でゲートには使わない
);

-- ユーザー別の日次消費。Pro の日次上限判定と、Free の月次上限（当月分の合計）に使う。
create table if not exists public.ai_user_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  requests integer not null default 0,
  primary key (user_id, day)
);

create index if not exists ai_user_usage_user_day_idx
  on public.ai_user_usage (user_id, day desc);

alter table public.ai_daily_budget enable row level security;
alter table public.ai_user_usage  enable row level security;

-- 自分の利用状況のみ参照可（残り回数の表示用）。書き込みポリシーは作らない＝service_role のみ。
create policy "own ai usage is viewable"
  on public.ai_user_usage for select using (auth.uid() = user_id);

-- 全体予算はクライアントに見せない（service_role のみ）。
revoke all on public.ai_daily_budget from anon, authenticated;
revoke insert, update, delete on public.ai_user_usage from anon, authenticated;

-- 上限チェックと加算を原子的に行う。
--   p_user       : 対象ユーザー
--   p_day_budget : 全体の1日あたり許可リクエスト数（課金ガード）
--   p_period     : ユーザー上限の集計期間 'day' | 'month'
--   p_limit      : その期間あたりの上限回数
-- 戻り値: { ok, reason, used, limit }
--   reason は拒否時のみ 'BUDGET'（全体枠切れ）| 'QUOTA'（ユーザー枠切れ）
--
-- 集計期間はプラン定義（lib/plans.ts）側から渡す。ここで plan を解釈しないことで、
-- 「プランごとに期間が違う」ことによる呼び出し側とのズレを構造的に防ぐ。
create or replace function public.ai_try_consume(
  p_user uuid,
  p_day_budget integer,
  p_period text,
  p_limit integer
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_today date := (now() at time zone 'utc')::date;  -- Workers AI の無料枠リセットは 00:00 UTC
  v_total integer;
  v_used  integer;
begin
  if p_period not in ('day', 'month') then
    raise exception 'invalid p_period: %', p_period;
  end if;

  -- 1) 全体予算（課金ガード）。行ロックを取ってから判定する。
  insert into public.ai_daily_budget (day) values (v_today)
    on conflict (day) do nothing;

  select requests into v_total
    from public.ai_daily_budget where day = v_today for update;

  if v_total >= p_day_budget then
    return jsonb_build_object('ok', false, 'reason', 'BUDGET');
  end if;

  -- 2) ユーザー別クォータ。集計期間は呼び出し側（プラン定義）が指定する。
  if p_period = 'day' then
    select requests into v_used
      from public.ai_user_usage where user_id = p_user and day = v_today;
  else
    select sum(requests) into v_used
      from public.ai_user_usage
      where user_id = p_user and day >= date_trunc('month', v_today)::date;
  end if;

  -- 該当行が無いと v_used は NULL のままなので必ず埋める。
  v_used := coalesce(v_used, 0);

  if v_used >= p_limit then
    return jsonb_build_object('ok', false, 'reason', 'QUOTA', 'used', v_used, 'limit', p_limit);
  end if;

  -- 3) 両方の枠に空きがあるので確定的に加算する。
  update public.ai_daily_budget
     set requests = requests + 1
   where day = v_today;

  insert into public.ai_user_usage (user_id, day, requests)
       values (p_user, v_today, 1)
  on conflict (user_id, day) do update set requests = ai_user_usage.requests + 1;

  return jsonb_build_object('ok', true, 'used', v_used + 1, 'limit', p_limit);
end;
$$;

-- 実行は API（service_role）からのみ。クライアントから直接呼べると加算を回避できてしまう。
revoke all on function public.ai_try_consume(uuid, integer, text, integer)
  from anon, authenticated, public;

-- Neuron 実測値の記録（観測用。生成成功後に呼ぶ）。
create or replace function public.ai_record_neurons(p_neurons integer)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.ai_daily_budget
     set neurons = neurons + greatest(p_neurons, 0)
   where day = (now() at time zone 'utc')::date;
end;
$$;

revoke all on function public.ai_record_neurons(integer) from anon, authenticated, public;
