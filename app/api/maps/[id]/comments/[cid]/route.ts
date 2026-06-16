import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { serverError } from "@/lib/api/limits";

type Params = { params: Promise<{ id: string; cid: string }> };

// DELETE: authors delete their own comments; RLS enforces this.
export async function DELETE(_req: Request, { params }: Params) {
  const { cid } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { error } = await supabase.from("mindmap_comments").delete().eq("id", cid);
  if (error) return serverError(error);
  return NextResponse.json({ ok: true });
}
