import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

type Params = { params: Promise<{ id: string }> };

// GET ?node=xxx — list comments for a node (or all comments if no node param)
export async function GET(req: Request, { params }: Params) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const url = new URL(req.url);
  const node = url.searchParams.get("node");

  let q = supabase
    .from("mindmap_comments")
    .select("id, node_id, author_id, body, created_at")
    .eq("map_id", id)
    .order("created_at", { ascending: true });
  if (node) q = q.eq("node_id", node);

  const { data, error } = await q;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ comments: data });
}

// POST { node_id, body } — add a comment on a node
export async function POST(req: Request, { params }: Params) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => null);
  if (!body || typeof body.node_id !== "string" || typeof body.body !== "string") {
    return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  }
  const text = body.body.trim();
  if (!text) return NextResponse.json({ error: "Empty body" }, { status: 400 });

  const { data, error } = await supabase
    .from("mindmap_comments")
    .insert({ map_id: id, node_id: body.node_id, author_id: user.id, body: text.slice(0, 4000) })
    .select("id, node_id, author_id, body, created_at")
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ comment: data });
}
