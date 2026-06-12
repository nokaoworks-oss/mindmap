import { NextResponse } from "next/server";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { planFor, canCreateMap, canImport } from "@/lib/plans";

// GET: list current user's maps
export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { data, error } = await supabase
    .from("mindmaps")
    .select("id, title, updated_at, thumbnail_url")
    .eq("owner_id", user.id)
    .order("updated_at", { ascending: false });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ maps: data });
}

// POST: create a new map (enforces plan limit server-side)
export async function POST(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { data: profile } = await supabase.from("profiles").select("plan").eq("id", user.id).maybeSingle();
  const plan = planFor(profile?.plan);

  const { count } = await supabase
    .from("mindmaps")
    .select("id", { count: "exact", head: true })
    .eq("owner_id", user.id);

  if (!canCreateMap(plan, count ?? 0)) {
    return NextResponse.json(
      { error: "PLAN_LIMIT", message: `${plan.name}プランで作成できるマップは${plan.maxMaps}件までです。` },
      { status: 402 }
    );
  }

  const body = await req.json().catch(() => ({}));

  // doc を伴う作成＝インポート。インポートは Pro プラン限定なのでサーバー側で弾く。
  if (body.doc && !canImport(plan)) {
    return NextResponse.json(
      { error: "PLAN_LIMIT", message: "インポート機能はProプラン限定です。" },
      { status: 403 }
    );
  }

  // INSERT 権限は authenticated から revoke 済み（migration 0006、上限の直叩き回避防止）。
  // プランチェックを通過したここでのみ service_role で作成する。owner_id は必ず本人。
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("mindmaps")
    .insert({
      owner_id: user.id,
      title: body.title ?? "無題のマインドマップ",
      doc: body.doc ?? { version: 1, root: { id: "root", text: "Central Topic", children: [] } },
    })
    .select("id")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ id: data.id });
}
