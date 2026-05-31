import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

type Params = { params: Promise<{ id: string }> };

const MIN_INTERVAL_MS = 5 * 60 * 1000; // throttle: at most 1 snapshot per 5 minutes per map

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
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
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

  const body = await req.json().catch(() => null);
  if (!body || !body.doc) return NextResponse.json({ error: "Invalid body" }, { status: 400 });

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

  const { data, error } = await supabase
    .from("mindmap_versions")
    .insert({ map_id: id, title: body.title ?? null, doc: body.doc })
    .select("id, created_at")
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ id: data.id, created_at: data.created_at });
}
