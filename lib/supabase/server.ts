import { createServerClient } from "@supabase/ssr";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { supabaseUrl, supabaseAnonKey, supabaseServiceKey } from "./env";

export async function createClient() {
  const cookieStore = await cookies();
  return createServerClient(
    supabaseUrl(),
    supabaseAnonKey(),
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            );
          } catch {
            // called from a Server Component — middleware will refresh the session
          }
        },
      },
    }
  );
}

// service-role client for trusted server-side writes (e.g. Stripe webhook). Never expose to the client.
export function createAdminClient() {
  return createSupabaseClient(
    supabaseUrl(),
    supabaseServiceKey(),
    { auth: { persistSession: false } }
  );
}

export function isSupabaseConfigured() {
  const url = supabaseUrl();
  return Boolean(url && supabaseAnonKey() && !url.includes("YOUR_PROJECT"));
}
