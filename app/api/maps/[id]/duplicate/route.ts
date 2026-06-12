import { NextResponse } from "next/server";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { planFor, canCreateMap } from "@/lib/plans";

type Params = { params: Promise<{ id: string }> };

// POST: duplicate the given map for the current user. Same plan-limit check as creating
// a fresh map, so a Free user with the cap full can't accumulate copies.
export async function POST(_req: Request, { params }: Params) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  // plan limit check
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

  const { data: original, error: gErr } = await supabase
    .from("mindmaps")
    .select("title, doc, thumbnail_url, tags")
    .eq("id", id)
    .maybeSingle();
  if (gErr) return NextResponse.json({ error: gErr.message }, { status: 500 });
  if (!original) return NextResponse.json({ error: "Not found" }, { status: 404 });

  // 元マップの select は user クライアント（RLS）なので他人のマップは 404。
  // INSERT は revoke 済み（migration 0006）のため service_role で行う。
  const admin = createAdminClient();
  const { data: created, error: iErr } = await admin
    .from("mindmaps")
    .insert({
      owner_id: user.id,
      title: `${original.title} (コピー)`,
      doc: original.doc,
      thumbnail_url: original.thumbnail_url,
      tags: original.tags,
    })
    .select("id")
    .single();
  if (iErr) return NextResponse.json({ error: iErr.message }, { status: 500 });
  return NextResponse.json({ id: created.id });
}
