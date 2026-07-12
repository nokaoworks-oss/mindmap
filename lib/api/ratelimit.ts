import { NextResponse } from "next/server";

// 軽量なインメモリ・レート制限（固定ウィンドウ）。
// 注意: 状態はインスタンスごとで、サーバーレス/エッジの複数インスタンス間では共有されない。
// つまり「第一層」の緩和策であり、本格的な防御はプラットフォーム側（例: Cloudflare の
// レート制限ルール）で行うこと。テスト〜小規模運用では、瞬間的な乱発の抑止に有効。

type Hit = { count: number; resetAt: number };
const buckets = new Map<string, Hit>();

// key 単位で windowMs 内に limit 回まで許可する。超過したら false。
export function rateLimit(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const hit = buckets.get(key);
  if (!hit || now > hit.resetAt) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    // たまにメモリを掃除する（期限切れエントリの蓄積を防ぐ）。
    if (buckets.size > 5000) {
      for (const [k, v] of buckets) if (now > v.resetAt) buckets.delete(k);
    }
    return true;
  }
  if (hit.count >= limit) return false;
  hit.count++;
  return true;
}

// リクエストからクライアント識別子（IP）を取り出す。逆プロキシ/エッジのヘッダを優先する。
export function clientKey(req: Request, scope: string): string {
  const ip =
    req.headers.get("cf-connecting-ip") ||
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "unknown";
  return `${scope}:${ip}`;
}

// Cloudflare Workers ネイティブの Rate Limiting binding（wrangler.jsonc の PUBLIC_RL）を使う。
// isolate 横断で実効的（インメモリ版と異なり分散に強い）。binding が無い環境（next dev 等）や
// 取得失敗時は true（通す）にして可用性を優先する（インメモリ版が第二層として残る）。
type EdgeRateLimiter = { limit: (opts: { key: string }) => Promise<{ success: boolean }> };

export async function edgeRateLimit(key: string): Promise<boolean> {
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const env = getCloudflareContext().env as unknown as { PUBLIC_RL?: EdgeRateLimiter };
    const rl = env?.PUBLIC_RL;
    if (!rl) return true;
    const { success } = await rl.limit({ key });
    return success;
  } catch {
    return true;
  }
}

export function tooManyRequests(): NextResponse {
  return NextResponse.json(
    { error: "RATE_LIMIT", message: "リクエストが多すぎます。しばらくしてからお試しください。" },
    { status: 429 }
  );
}
