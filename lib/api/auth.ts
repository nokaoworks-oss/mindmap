import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

// 認証必須ルートの共通ガード。未ログインなら 401 を返す。
// 使い方:
//   const auth = await requireUser();
//   if ("error" in auth) return auth.error;
//   const { user, supabase } = auth;
export async function requireUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) } as const;
  }
  return { user, supabase } as const;
}
