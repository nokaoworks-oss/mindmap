import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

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

  const { data: version, error: vErr } = await supabase
    .from("mindmap_versions")
    .select("doc, title")
    .eq("id", vid)
    .maybeSingle();
  if (vErr) return NextResponse.json({ error: vErr.message }, { status: 500 });
  if (!version) return NextResponse.json({ error: "Version not found" }, { status: 404 });

  // snapshot current before overwriting
  const { data: current } = await supabase
    .from("mindmaps")
    .select("title, doc")
    .eq("id", id)
    .maybeSingle();
  if (current) {
    await supabase.from("mindmap_versions").insert({
      map_id: id,
      title: current.title,
      doc: current.doc,
    });
  }

  const { error } = await supabase
    .from("mindmaps")
    .update({ title: version.title ?? undefined, doc: version.doc, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
