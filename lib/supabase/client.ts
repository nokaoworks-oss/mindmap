import { createBrowserClient } from "@supabase/ssr";
import { supabaseUrl, supabaseAnonKey } from "./env";

export function createClient() {
  return createBrowserClient(
    supabaseUrl(),
    supabaseAnonKey(),
    // doc 同期(~1.6/秒)と presence のみ使用。既定の eventsPerSecond=10 で十分。
    { realtime: { params: { eventsPerSecond: 10 } } }
  );
}
