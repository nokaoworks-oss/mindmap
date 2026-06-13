// Supabase の Project URL を返す。コピペ時に紛れ込みがちな末尾スラッシュや空白を除去する。
// （末尾に "/" があると REST リクエストが "…supabase.co//rest/v1/…" と二重スラッシュになり、
//  Cloudflare/PostgREST から "Invalid path specified in request URL" で弾かれるため。）
export function supabaseUrl(): string {
  return (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim().replace(/\/+$/, "");
}

// API キーも同様に前後の空白・改行を除去する（貼り付け時の改行混入で
// apikey ヘッダが壊れ "Invalid API key" になるのを防ぐ）。
export function supabaseAnonKey(): string {
  return (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "").trim();
}
export function supabaseServiceKey(): string {
  return (process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim();
}
