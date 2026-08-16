import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/api/auth";
import { planFor, aiLimitFor } from "@/lib/plans";
import { serverError } from "@/lib/api/limits";
import { rateLimit, tooManyRequests } from "@/lib/api/ratelimit";
import {
  AI_DAILY_NEURON_BUDGET,
  AI_DAILY_REQUEST_BUDGET,
  AI_FREE_SHARE,
  MAX_REFERENCE_CHARS,
  MAX_USER_INPUT_CHARS,
} from "@/lib/ai/budget";
import { generateMap, AiUnavailableError, AiFormatError } from "@/lib/ai/generate";

// POST: テーマからマインドマップの構造を生成する。
//
// 枠の消費は「生成を試みる前」に ai_try_consume() で確定させる（先に取る）。
// 生成が失敗しても枠は戻さない。戻す実装にすると、失敗を意図的に起こして
// 無制限に Workers AI を呼べてしまい、課金ガードが意味を失うため。
export async function POST(req: Request) {
  const auth = await requireUser();
  if ("error" in auth) return auth.error;
  const { user, supabase } = auth;

  // 枠チェックの前段。DB へ行く前に明らかな乱発を止める。
  if (!rateLimit(`ai:${user.id}`, 20, 60_000)) return tooManyRequests();

  const body = await req.json().catch(() => ({}));
  const theme = typeof body.theme === "string" ? body.theme.trim() : "";
  if (!theme) {
    return NextResponse.json(
      { error: "BAD_REQUEST", message: "テーマを入力してください。" },
      { status: 400 }
    );
  }
  if (theme.length > MAX_USER_INPUT_CHARS) {
    return NextResponse.json(
      { error: "BAD_REQUEST", message: `テーマは${MAX_USER_INPUT_CHARS}文字以内で入力してください。` },
      { status: 400 }
    );
  }

  // 参考資料（任意）。上限超過は切り詰めずエラーにする（黙って切ると、
  // 利用者は資料全体が使われたと誤解したまま不正確な生成結果を受け取る）。
  const reference = typeof body.reference === "string" ? body.reference.trim() : "";
  if (reference.length > MAX_REFERENCE_CHARS) {
    return NextResponse.json(
      {
        error: "BAD_REQUEST",
        message: `参考資料は${MAX_REFERENCE_CHARS}文字以内で入力してください。（現在 ${reference.length} 文字）`,
      },
      { status: 400 }
    );
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("plan")
    .eq("id", user.id)
    .maybeSingle();
  const plan = planFor(profile?.plan);
  const limit = aiLimitFor(plan);

  // 上限チェックと消費を原子的に行う。ai_try_consume は service_role からのみ実行可能
  // （migration 0009）なので、クライアントが直接呼んで枠を回避することはできない。
  const admin = createAdminClient();
  const { data: consumed, error: consumeError } = await admin.rpc("ai_try_consume", {
    p_user: user.id,
    p_neuron_budget: AI_DAILY_NEURON_BUDGET,
    p_day_budget: AI_DAILY_REQUEST_BUDGET,
    p_is_pro: plan.id === "pro",
    p_free_share: AI_FREE_SHARE,
    p_period: limit.period,
    p_limit: limit.count,
  });

  // 枠の記録に失敗したら生成しない（fail-closed）。ここを通してしまうと
  // 消費が記録されないまま Workers AI を呼べてしまい、課金事故につながる。
  if (consumeError) return serverError(consumeError);

  const res = consumed as { ok: boolean; reason?: string; used?: number; limit?: number };

  if (!res?.ok) {
    if (res?.reason === "BUDGET") {
      return NextResponse.json(
        {
          error: "AI_BUSY",
          message: "本日のAI生成の上限に達しました。日本時間9時頃にリセットされます。",
        },
        { status: 503 }
      );
    }
    const periodLabel =
      limit.period === "day" ? "1日あたり" : limit.period === "month" ? "1ヶ月あたり" : "お試しで";
    return NextResponse.json(
      {
        error: "PLAN_LIMIT",
        message:
          plan.id === "pro"
            ? `AI生成は${periodLabel}${limit.count}回までです。`
            : `無料プランのAI生成は${periodLabel}${limit.count}回までです。Proプランなら1日10回使えます。`,
        used: res?.used,
        limit: res?.limit,
      },
      { status: 402 }
    );
  }

  try {
    const { tree, neurons } = await generateMap(theme, reference);

    // 実測 Neuron を記録する（予算チューニング用の観測値）。
    // 失敗しても生成結果は返す（ゲートには使っていないため）。
    try {
      await admin.rpc("ai_record_neurons", { p_neurons: neurons });
    } catch {
      // 記録失敗は無視する
    }

    return NextResponse.json({ tree, used: res.used, limit: res.limit });
  } catch (err) {
    if (err instanceof AiUnavailableError) {
      return NextResponse.json(
        { error: "AI_UNAVAILABLE", message: "AI機能を利用できない環境です。" },
        { status: 503 }
      );
    }
    if (err instanceof AiFormatError) {
      return NextResponse.json(
        { error: "AI_FAILED", message: "生成に失敗しました。テーマを変えてお試しください。" },
        { status: 502 }
      );
    }
    return serverError(err);
  }
}
