import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { randomBytes } from "node:crypto";

type Params = { params: Promise<{ id: string }> };

// POST: 公開トークンを生成して保存（既存があれば返す）
export async function POST(_req: Request, { params }: Params) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  // 既存トークン確認（owner のみ select 可・RLS）
  const { data: existing } = await supabase
    .from("mindmaps")
    .select("public_token")
    .eq("id", id)
    .maybeSingle();
  if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });

  if (existing.public_token) return NextResponse.json({ token: existing.public_token });

  const token = randomBytes(16).toString("hex");
  const { error } = await supabase
    .from("mindmaps")
    .update({ public_token: token })
    .eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ token });
}

// DELETE: 公開を解除（トークン削除）
export async function DELETE(_req: Request, { params }: Params) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { error } = await supabase
    .from("mindmaps")
    .update({ public_token: null })
    .eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
