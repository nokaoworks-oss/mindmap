import { createBrowserClient } from "@supabase/ssr";

export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    // 既定の eventsPerSecond=10 ではライブカーソル(~20/秒)が破棄されるため引き上げる。
    { realtime: { params: { eventsPerSecond: 40 } } }
  );
}
