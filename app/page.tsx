import { redirect } from "next/navigation";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/server";
import Landing from "@/components/landing/Landing";

// ルート（/）はログイン状態で振り分ける：
//  - 未ログイン → LP（ランディングページ）を表示
//  - ログイン済 → /dashboard
export default async function Home() {
  if (!isSupabaseConfigured()) return <Landing />;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user) redirect("/dashboard");
  return <Landing />;
}
