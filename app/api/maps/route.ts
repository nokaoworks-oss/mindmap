import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/api/auth";
import { planFor, mapLimitFor, canImport } from "@/lib/plans";
import { docSizeOk, clampTitle, serverError } from "@/lib/api/limits";
import { rateLimit, tooManyRequests } from "@/lib/api/ratelimit";

// GET: list current user's maps
export async function GET() {
  const auth = await requireUser();
  if ("error" in auth) return auth.error;
  const { user, supabase } = auth;

  const { data, error } = await supabase
    .from("mindmaps")
    .select("id, title, updated_at, thumbnail_url")
    .eq("owner_id", user.id)
    .order("updated_at", { ascending: false });
  if (error) return serverError(error);

  return NextResponse.json({ maps: data });
}

// POST: create a new map (enforces plan limit server-side)
export async function POST(req: Request) {
  const auth = await requireUser();
  if ("error" in auth) return auth.error;
  const { user, supabase } = auth;

  // 作成の乱発（直叩きでの上限探り等）を抑止する。
  if (!rateLimit(`create:${user.id}`, 30, 60_000)) return tooManyRequests();

  const { data: profile } = await supabase.from("profiles").select("plan").eq("id", user.id).maybeSingle();
  const plan = planFor(profile?.plan);

  const body = await req.json().catch(() => ({}));

  // doc を伴う作成＝インポート。インポートは Pro プラン限定なのでサーバー側で弾く。
  if (body.doc && !canImport(plan)) {
    return NextResponse.json(
      { error: "PLAN_LIMIT", message: "インポート機能はProプラン限定です。" },
      { status: 403 }
    );
  }

  // インポートされた doc のサイズ上限（重課金/巨大JSON対策）。
  if (!docSizeOk(body.doc)) {
    return NextResponse.json({ error: "DOC_TOO_LARGE", message: "マップのサイズが大きすぎます。" }, { status: 413 });
  }

  // INSERT 権限は authenticated から revoke 済み（migration 0006、上限の直叩き回避防止）。
  // 上限の判定と INSERT は **DB の中で不可分に** 行う（migration 0011）――
  // ここで数えてから INSERT すると、同時に投げられた要求が全部その判定を
  // 通り抜けて上限を超えられる。
  const admin = createAdminClient();
  const { data, error } = await admin.rpc("create_map_for_owner", {
    p_user: user.id,
    p_max: mapLimitFor(plan),
    p_title: clampTitle(body.title ?? "無題のマップ"),
    p_doc: body.doc ?? { version: 1, root: { id: "root", text: "Central Topic", children: [] } },
  });

  if (error) return serverError(error);
  if (!data?.ok) {
    return NextResponse.json(
      { error: "PLAN_LIMIT", message: `${plan.name}プランで作成できるマップは${plan.maxMaps}件までです。` },
      { status: 402 }
    );
  }
  return NextResponse.json({ id: data.id });
}
