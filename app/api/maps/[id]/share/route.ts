import { NextResponse } from "next/server";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/api/auth";
import { planFor, canShare } from "@/lib/plans";
import { serverError } from "@/lib/api/limits";
import { randomBytes } from "node:crypto";

type Params = { params: Promise<{ id: string }> };

// 共有機能は Pro プラン限定。サーバー側でも必ず弾く（クライアントの無効化だけに頼らない）。
async function assertCanShare(supabase: Awaited<ReturnType<typeof createClient>>, userId: string) {
  const { data: profile } = await supabase.from("profiles").select("plan").eq("id", userId).maybeSingle();
  return canShare(planFor(profile?.plan));
}

// public_token / public_can_edit は authenticated から UPDATE を revoke 済み（migration 0006、
// 共有の直叩き回避防止）。所有権を user クライアント（RLS）の select で確認してから
// service_role で書き込む、を全ハンドラ共通とする。
async function getOwnedMap(supabase: Awaited<ReturnType<typeof createClient>>, id: string) {
  const { data } = await supabase
    .from("mindmaps")
    .select("id, public_token, public_can_edit")
    .eq("id", id)
    .maybeSingle();
  return data; // RLS により所有者以外は null
}

// POST: 公開トークンを発行（既存があれば返す）。body の canEdit で編集権限を初期設定。
export async function POST(req: Request, { params }: Params) {
  const { id } = await params;
  const auth = await requireUser();
  if ("error" in auth) return auth.error;
  const { user, supabase } = auth;
  if (!(await assertCanShare(supabase, user.id))) {
    return NextResponse.json({ error: "PLAN_LIMIT", message: "共有機能はProプラン限定です。" }, { status: 403 });
  }

  const body = await req.json().catch(() => ({} as { canEdit?: boolean }));
  const canEdit = Boolean(body?.canEdit);

  const existing = await getOwnedMap(supabase, id);
  if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const admin = createAdminClient();

  if (existing.public_token) {
    if (existing.public_can_edit !== canEdit) {
      const { error } = await admin
        .from("mindmaps")
        .update({ public_can_edit: canEdit })
        .eq("id", id);
      if (error) return serverError(error);
    }
    return NextResponse.json({ token: existing.public_token, canEdit });
  }

  const token = randomBytes(16).toString("hex");
  const { error } = await admin
    .from("mindmaps")
    .update({ public_token: token, public_can_edit: canEdit })
    .eq("id", id);
  if (error) return serverError(error);
  return NextResponse.json({ token, canEdit });
}

// PATCH: 編集権限フラグだけを切り替える（トークンは保持）。
export async function PATCH(req: Request, { params }: Params) {
  const { id } = await params;
  const auth = await requireUser();
  if ("error" in auth) return auth.error;
  const { user, supabase } = auth;
  if (!(await assertCanShare(supabase, user.id))) {
    return NextResponse.json({ error: "PLAN_LIMIT", message: "共有機能はProプラン限定です。" }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  if (!body || typeof body.canEdit !== "boolean") {
    return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  }

  const existing = await getOwnedMap(supabase, id);
  if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const { error } = await createAdminClient()
    .from("mindmaps")
    .update({ public_can_edit: body.canEdit })
    .eq("id", id);
  if (error) return serverError(error);
  return NextResponse.json({ ok: true, canEdit: body.canEdit });
}

// DELETE: 公開を解除（トークン削除＋編集権限も無効化）
// 注: 解除はプラン制限の対象外（Pro→Free 降格後も既存の公開を取り消せるように）。
export async function DELETE(_req: Request, { params }: Params) {
  const { id } = await params;
  const auth = await requireUser();
  if ("error" in auth) return auth.error;
  const { supabase } = auth;

  const existing = await getOwnedMap(supabase, id);
  if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const admin = createAdminClient();
  const { error } = await admin
    .from("mindmaps")
    .update({ public_token: null, public_can_edit: false })
    .eq("id", id);
  if (error) return serverError(error);

  // リンクを開いた人の記録(shared_access)も消す。
  // 残しておくと「解除したつもりが解除されていない」状態になる ――
  // 後で再び共有すると新しいトークンが発行され、ダッシュボードは
  // 「shared_access にあって public_token が null でないもの」を出すので、
  // 以前の閲覧者に新しいリンクが配られてしまう（編集を許していれば編集もできる）。
  const { error: accessError } = await admin.from("shared_access").delete().eq("map_id", id);
  if (accessError) return serverError(accessError);

  return NextResponse.json({ ok: true });
}
