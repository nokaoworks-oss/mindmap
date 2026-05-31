import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

type Params = { params: Promise<{ token: string }> };

// 未認証アクセス可。RLS の "anyone can read shared maps" ポリシーに依拠。
export async function GET(_req: Request, { params }: Params) {
  const { token } = await params;
  if (!token || token.length < 16) return NextResponse.json({ error: "Invalid token" }, { status: 400 });

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("mindmaps")
    .select("id, title, doc, updated_at")
    .eq("public_token", token)
    .maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ map: data });
}
