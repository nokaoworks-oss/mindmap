import { redirect } from "next/navigation";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/server";

// ルート（/）はログイン状態で振り分ける：
//  - 未ログイン → /login（ログイン後は next 既定の /dashboard へ）
//  - ログイン済 → /dashboard
export default async function Home() {
  if (!isSupabaseConfigured()) redirect("/login");
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  redirect(user ? "/dashboard" : "/login");
}
