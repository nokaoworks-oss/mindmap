import { NextResponse } from "next/server";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { planFor, canUseHistory } from "@/lib/plans";

type Params = { params: Promise<{ id: string; vid: string }> };

// GET: read a single version (returns its `doc`). Used by the restore-preview UI.
export async function GET(_req: Request, { params }: Params) {
  const { vid } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { data, error } = await supabase
    .from("mindmap_versions")
    .select("id, title, doc, created_at")
    .eq("id", vid)
    .maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ version: data });
}

// POST: restore — copies the version's doc back into the live mindmap row.
// We also create a snapshot of the *current* state first, so the restore itself
// becomes undo-able from history.
export async function POST(_req: Request, { params }: Params) {
  const { id, vid } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  // 復元も履歴機能の一部。Pro プラン限定。
  const { data: profile } = await supabase.from("profiles").select("plan").eq("id", user.id).maybeSingle();
  if (!canUseHistory(planFor(profile?.plan))) {
    return NextResponse.json({ error: "PLAN_LIMIT", message: "履歴機能はProプラン限定です。" }, { status: 403 });
  }

  const { data: version, error: vErr } = await supabase
    .from("mindmap_versions")
    .select("doc, title")
    .eq("id", vid)
    .maybeSingle();
  if (vErr) return NextResponse.json({ error: vErr.message }, { status: 500 });
  if (!version) return NextResponse.json({ error: "Version not found" }, { status: 404 });

  // snapshot current before overwriting
  // user クライアント（RLS）の select が所有権チェックを兼ねる。非所有者は 404。
  const { data: current } = await supabase
    .from("mindmaps")
    .select("title, doc")
    .eq("id", id)
    .maybeSingle();
  if (!current) return NextResponse.json({ error: "Not found" }, { status: 404 });
  // INSERT は revoke 済み（migration 0006）のため service_role で行う。
  await createAdminClient().from("mindmap_versions").insert({
    map_id: id,
    title: current.title,
    doc: current.doc,
  });

  const { error } = await supabase
    .from("mindmaps")
    .update({ title: version.title ?? undefined, doc: version.doc, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
