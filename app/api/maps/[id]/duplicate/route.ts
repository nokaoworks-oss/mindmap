import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/api/auth";
import { planFor, mapLimitFor } from "@/lib/plans";
import { serverError } from "@/lib/api/limits";

type Params = { params: Promise<{ id: string }> };

// POST: duplicate the given map for the current user. Same plan-limit check as creating
// a fresh map, so a Free user with the cap full can't accumulate copies.
export async function POST(_req: Request, { params }: Params) {
  const { id } = await params;
  const auth = await requireUser();
  if ("error" in auth) return auth.error;
  const { user, supabase } = auth;

  const { data: profile } = await supabase.from("profiles").select("plan").eq("id", user.id).maybeSingle();
  const plan = planFor(profile?.plan);

  const { data: original, error: gErr } = await supabase
    .from("mindmaps")
    .select("title, doc, thumbnail_url, tags")
    .eq("id", id)
    .maybeSingle();
  if (gErr) return serverError(gErr);
  if (!original) return NextResponse.json({ error: "Not found" }, { status: 404 });

  // 元マップの select は user クライアント（RLS）なので他人のマップは 404。
  // 上限の判定と INSERT は DB の中で不可分に行う（migration 0011）――
  // 数えてから INSERT する形だと、同時に投げれば上限を超えてコピーを作れる。
  const admin = createAdminClient();
  const { data: created, error: iErr } = await admin.rpc("create_map_for_owner", {
    p_user: user.id,
    p_max: mapLimitFor(plan),
    p_title: `${original.title} (コピー)`,
    p_doc: original.doc,
    p_thumbnail_url: original.thumbnail_url,
    p_tags: original.tags,
  });
  if (iErr) return serverError(iErr);
  if (!created?.ok) {
    return NextResponse.json(
      { error: "PLAN_LIMIT", message: `${plan.name}プランで作成できるマップは${plan.maxMaps}件までです。` },
      { status: 402 }
    );
  }
  return NextResponse.json({ id: created.id });
}
