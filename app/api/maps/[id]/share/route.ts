import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { randomBytes } from "node:crypto";

type Params = { params: Promise<{ id: string }> };

// POST: 公開トークンを発行（既存があれば返す）。body の canEdit で編集権限を初期設定。
export async function POST(req: Request, { params }: Params) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => ({} as { canEdit?: boolean }));
  const canEdit = Boolean(body?.canEdit);

  const { data: existing } = await supabase
    .from("mindmaps")
    .select("public_token, public_can_edit")
    .eq("id", id)
    .maybeSingle();
  if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });

  if (existing.public_token) {
    if (existing.public_can_edit !== canEdit) {
      const { error } = await supabase
        .from("mindmaps")
        .update({ public_can_edit: canEdit })
        .eq("id", id);
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return NextResponse.json({ token: existing.public_token, canEdit });
  }

  const token = randomBytes(16).toString("hex");
  const { error } = await supabase
    .from("mindmaps")
    .update({ public_token: token, public_can_edit: canEdit })
    .eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ token, canEdit });
}

// PATCH: 編集権限フラグだけを切り替える（トークンは保持）。
export async function PATCH(req: Request, { params }: Params) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => null);
  if (!body || typeof body.canEdit !== "boolean") {
    return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  }

  const { error } = await supabase
    .from("mindmaps")
    .update({ public_can_edit: body.canEdit })
    .eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, canEdit: body.canEdit });
}

// DELETE: 公開を解除（トークン削除＋編集権限も無効化）
export async function DELETE(_req: Request, { params }: Params) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { error } = await supabase
    .from("mindmaps")
    .update({ public_token: null, public_can_edit: false })
    .eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
