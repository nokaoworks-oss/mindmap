import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { docSizeOk, clampTitle, sanitizeThumbnail, serverError } from "@/lib/api/limits";
import { rateLimit, edgeRateLimit, clientKey, tooManyRequests } from "@/lib/api/ratelimit";

type Params = { params: Promise<{ token: string }> };

// 未認証アクセス可。漏洩を招く RLS の公開 SELECT ポリシーは 0004 で撤去済み。
// 公開閲覧は下記のとおり service_role + token 完全一致でのみ行う。
export async function GET(req: Request, { params }: Params) {
  const { token } = await params;
  if (!token || token.length < 16) return NextResponse.json({ error: "Invalid token" }, { status: 400 });

  // 未認証・無制限に叩ける公開読み取り。1リクエストごとに Worker 起動＋DB クエリを消費し、
  // 有効トークンなら最大 MAX_DOC_BYTES のマップを返すため、乱発は Denial of Wallet になり得る。
  // エッジのネイティブ Rate Limiting（isolate横断で実効）＋インメモリの二層でIP単位に抑止する。
  const pubKey = clientKey(req, "pubget");
  if (!(await edgeRateLimit(pubKey)) || !rateLimit(pubKey, 120, 60_000)) return tooManyRequests();

  // service_role で token 照合。RLS の「public_token is not null」ポリシーは漏洩を招くため撤去済み。
  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from("mindmaps")
    .select("id, title, doc, updated_at, public_can_edit")
    .eq("public_token", token)
    .maybeSingle();
  if (error) return serverError(error);
  if (!data) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ map: data });
}

// PUT: 公開リンク経由の匿名編集。token + public_can_edit=true を満たす場合のみ
// service_role で部分更新する。owner_id は変更しない。
export async function PUT(req: Request, { params }: Params) {
  const { token } = await params;
  if (!token || token.length < 16) return NextResponse.json({ error: "Invalid token" }, { status: 400 });

  // 未認証の匿名書き込みのため、IP 単位で乱発を抑止する（自動保存の正常系は通る余裕を確保）。
  const editKey = clientKey(req, "pubedit");
  if (!(await edgeRateLimit(editKey)) || !rateLimit(editKey, 120, 60_000)) return tooManyRequests();

  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  if (!docSizeOk(body.doc)) {
    return NextResponse.json({ error: "DOC_TOO_LARGE", message: "マップのサイズが大きすぎます。" }, { status: 413 });
  }

  const admin = createAdminClient();
  const { data: row, error: selErr } = await admin
    .from("mindmaps")
    .select("id, public_can_edit")
    .eq("public_token", token)
    .maybeSingle();
  if (selErr) return serverError(selErr);
  if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!row.public_can_edit) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const update: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (typeof body.title === "string") update.title = clampTitle(body.title);
  if (body.doc !== undefined) update.doc = body.doc;
  if (typeof body.thumbnail_url === "string") {
    const thumb = sanitizeThumbnail(body.thumbnail_url);
    if (thumb !== null) update.thumbnail_url = thumb;
  }
  if (Object.keys(update).length === 1) {
    return NextResponse.json({ error: "Nothing to update" }, { status: 400 });
  }

  const { error } = await admin.from("mindmaps").update(update).eq("id", row.id);
  if (error) return serverError(error);
  return NextResponse.json({ ok: true });
}
