import { NextResponse } from "next/server";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { planFor, canUseHistory } from "@/lib/plans";
import { docSizeOk, serverError } from "@/lib/api/limits";

type Params = { params: Promise<{ id: string }> };

const MIN_INTERVAL_MS = 20 * 60 * 1000; // throttle: at most 1 snapshot per 20 minutes per map
const MAX_VERSIONS = 30; // keep only the newest N snapshots per map
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000; // also drop snapshots older than 30 days

// GET: list versions (most recent first). RLS limits to owner.
export async function GET(_req: Request, { params }: Params) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { data, error } = await supabase
    .from("mindmap_versions")
    .select("id, title, created_at")
    .eq("map_id", id)
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) return serverError(error);
  return NextResponse.json({ versions: data });
}

// POST: create a snapshot from the current mindmap state (sent in the body so we don't
// have to re-read the row). Throttled to once per MIN_INTERVAL_MS — calling more often
// is a no-op and returns the latest existing version.
export async function POST(req: Request, { params }: Params) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  // バージョン履歴は Pro プラン限定。スナップショット作成をサーバー側で弾く。
  const { data: profile } = await supabase.from("profiles").select("plan").eq("id", user.id).maybeSingle();
  if (!canUseHistory(planFor(profile?.plan))) {
    return NextResponse.json({ error: "PLAN_LIMIT", message: "履歴機能はProプラン限定です。" }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  if (!body || !body.doc) return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  if (!docSizeOk(body.doc)) {
    return NextResponse.json({ error: "DOC_TOO_LARGE", message: "マップのサイズが大きすぎます。" }, { status: 413 });
  }

  // INSERT は revoke 済み（migration 0006）のため service_role で行う。
  // その前に所有権を user クライアント（RLS）の select で必ず確認する。
  const { data: owned } = await supabase.from("mindmaps").select("id").eq("id", id).maybeSingle();
  if (!owned) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const { data: latest } = await supabase
    .from("mindmap_versions")
    .select("id, created_at")
    .eq("map_id", id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (latest && Date.now() - new Date(latest.created_at).getTime() < MIN_INTERVAL_MS) {
    return NextResponse.json({ id: latest.id, throttled: true });
  }

  const { data, error } = await createAdminClient()
    .from("mindmap_versions")
    .insert({ map_id: id, title: body.title ?? null, doc: body.doc })
    .select("id, created_at")
    .single();
  if (error) return serverError(error);

  // Retention (best-effort, runs right after a new snapshot is created):
  //  1) delete anything older than MAX_AGE_MS
  //  2) keep only the newest MAX_VERSIONS rows
  // RLS scopes both deletes to the owner's rows; failures don't fail the request.
  void pruneVersions(supabase, id).catch(() => {});

  return NextResponse.json({ id: data.id, created_at: data.created_at });
}

async function pruneVersions(
  supabase: Awaited<ReturnType<typeof createClient>>,
  mapId: string
) {
  // 1) age-based: drop snapshots older than the cutoff
  const cutoff = new Date(Date.now() - MAX_AGE_MS).toISOString();
  await supabase.from("mindmap_versions").delete().eq("map_id", mapId).lt("created_at", cutoff);

  // 2) count-based: keep newest MAX_VERSIONS, delete the rest
  const { data: keep } = await supabase
    .from("mindmap_versions")
    .select("created_at")
    .eq("map_id", mapId)
    .order("created_at", { ascending: false })
    .range(MAX_VERSIONS - 1, MAX_VERSIONS - 1)
    .maybeSingle();
  if (keep) {
    await supabase.from("mindmap_versions").delete().eq("map_id", mapId).lt("created_at", keep.created_at);
  }
}
