-- AI クォータ/課金ガードの改訂（0009 の ai_try_consume を置き換える）。
--
-- 0009 の問題:
--   1. 課金ガードを「回数 × 最悪 Neuron 見積り」だけで行っていた。見積りが実測の
--      7〜13 倍だったため、無料枠を大きく余らせたまま 1 日 18 回で止まっていた。
--   2. 全体枠をプランで区別せず先に判定していたため、無料ユーザーの生成が
--      有料ユーザーの枠を食い潰し、Pro が「本日の上限」で止まり得た。
--   3. Free の上限が月次だったため、無料ユーザー数に比例して全体負荷が増え続けた。
--
-- 改訂:
--   1. 実測 Neuron（ai_daily_budget.neurons）をガード本体にする。回数は粗いフィルタに降格。
--      見積り誤差の影響を受けないので、0009 より安全側になる。
--   2. 無料プランが使える全体枠に上限（p_free_share）を設け、残りを有料に空けておく。
--   3. 集計期間に 'once'（アカウント通算）を追加。Free はこれを使う。

-- 旧シグネチャを明示的に削除する（引数が違うと別関数として残り、
-- 古い呼び出しが生き続けてガードを迂回できてしまうため）。
drop function if exists public.ai_try_consume(uuid, integer, text, integer);

-- 上限チェックと加算を原子的に行う。
--   p_user          : 対象ユーザー
--   p_neuron_budget : 1日に使ってよい Neuron の上限（課金ガード本体）
--   p_day_budget    : 1日あたり許可リクエスト数（粗いフィルタ）
--   p_is_pro        : 有料プランか。全体枠の取り分を決めるのに使う
--   p_free_share    : 無料プランが使える全体枠の割合（0〜1）
--   p_period        : ユーザー上限の集計期間 'day' | 'month' | 'once'
--   p_limit         : その期間あたりの上限回数
-- 戻り値: { ok, reason, used, limit }
--   reason は拒否時のみ 'BUDGET'（全体枠切れ）| 'QUOTA'（ユーザー枠切れ）
create or replace function public.ai_try_consume(
  p_user uuid,
  p_neuron_budget integer,
  p_day_budget integer,
  p_is_pro boolean,
  p_free_share numeric,
  p_period text,
  p_limit integer
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_today   date := (now() at time zone 'utc')::date;  -- Workers AI の無料枠リセットは 00:00 UTC
  v_total   integer;
  v_neurons integer;
  v_cap     integer;
  v_used    integer;
begin
  if p_period not in ('day', 'month', 'once') then
    raise exception 'invalid p_period: %', p_period;
  end if;

  -- 行ロックを取ってから判定する（読んでから書くまでの割り込みで枠を超えるのを防ぐ）。
  insert into public.ai_daily_budget (day) values (v_today)
    on conflict (day) do nothing;

  select requests, neurons into v_total, v_neurons
    from public.ai_daily_budget where day = v_today for update;

  -- 1) 課金ガード本体。実測 Neuron が上限に達していたら、プランを問わず止める。
  --    記録は生成成功後なので、判定に使うのは「ここまでに実際に使った量」。
  --    無料枠の 20% を安全マージンとして残してあるので、進行中の分は吸収できる。
  if v_neurons >= p_neuron_budget then
    return jsonb_build_object('ok', false, 'reason', 'BUDGET');
  end if;

  -- 2) 回数の粗いフィルタ。無料プランは全体枠の一部までしか使えない。
  --    これが無いと、無料ユーザーの生成が有料ユーザーの枠を食い潰す。
  v_cap := case
             when p_is_pro then p_day_budget
             else greatest(1, floor(p_day_budget * p_free_share)::integer)
           end;

  if v_total >= v_cap then
    return jsonb_build_object('ok', false, 'reason', 'BUDGET');
  end if;

  -- 3) ユーザー別クォータ。集計期間は呼び出し側（プラン定義）が指定する。
  if p_period = 'day' then
    select requests into v_used
      from public.ai_user_usage where user_id = p_user and day = v_today;
  elsif p_period = 'month' then
    select sum(requests) into v_used
      from public.ai_user_usage
      where user_id = p_user and day >= date_trunc('month', v_today)::date;
  else
    -- 'once' はアカウント通算。月次リセットしないので、無料の負荷が累積しない。
    select sum(requests) into v_used
      from public.ai_user_usage where user_id = p_user;
  end if;

  -- 該当行が無いと v_used は NULL のままなので必ず埋める。
  v_used := coalesce(v_used, 0);

  if v_used >= p_limit then
    return jsonb_build_object('ok', false, 'reason', 'QUOTA', 'used', v_used, 'limit', p_limit);
  end if;

  -- 4) すべての枠に空きがあるので確定的に加算する。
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
revoke all on function public.ai_try_consume(uuid, integer, integer, boolean, numeric, text, integer)
  from anon, authenticated, public;

-- neurons は観測用ではなくガード本体になったので、コメントを実態に合わせる。
comment on column public.ai_daily_budget.neurons is
  '実測 Neuron の当日累計。ai_try_consume の課金ガード本体として判定に使う。';
