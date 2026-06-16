import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { docSizeOk, clampTitle, sanitizeThumbnail, serverError } from "@/lib/api/limits";

type Params = { params: Promise<{ id: string }> };

// RLS guarantees a user can only touch their own rows; we still scope queries by id.
export async function GET(_req: Request, { params }: Params) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { data, error } = await supabase
    .from("mindmaps")
    .select("id, title, doc, updated_at, public_token, public_can_edit, tags")
    .eq("id", id)
    .maybeSingle();
  if (error) return serverError(error);
  if (!data) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ map: data });
}

export async function PUT(req: Request, { params }: Params) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  if (!docSizeOk(body.doc)) {
    return NextResponse.json({ error: "DOC_TOO_LARGE", message: "マップのサイズが大きすぎます。" }, { status: 413 });
  }

  // Partial updates: any of title / doc / thumbnail_url / tags may be supplied. Used by
  // editor autosave, dashboard rename, and dashboard tag-edit.
  const update: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (typeof body.title === "string") update.title = clampTitle(body.title);
  if (body.doc !== undefined) update.doc = body.doc;
  if (typeof body.thumbnail_url === "string") {
    const thumb = sanitizeThumbnail(body.thumbnail_url);
    if (thumb !== null) update.thumbnail_url = thumb;
  }
  if (Array.isArray(body.tags)) {
    update.tags = body.tags
      .filter((t: unknown): t is string => typeof t === "string")
      .map((t: string) => t.trim())
      .filter((t: string) => t.length > 0 && t.length <= 32)
      .slice(0, 20);
  }
  if (Object.keys(update).length === 1) {
    return NextResponse.json({ error: "Nothing to update" }, { status: 400 });
  }

  const { error } = await supabase.from("mindmaps").update(update).eq("id", id);
  if (error) return serverError(error);
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: Request, { params }: Params) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { error } = await supabase.from("mindmaps").delete().eq("id", id);
  if (error) return serverError(error);
  return NextResponse.json({ ok: true });
}
