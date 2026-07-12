import { NextResponse } from "next/server";

// 一時診断: Cloudflare の binding が OpenNext 実行時に取得できているかを確認する。
// 確認後に削除する。
export async function GET() {
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const env = getCloudflareContext().env as unknown as Record<string, unknown>;
    const keys = Object.keys(env || {});
    const hasRL = Boolean(env && "PUBLIC_RL" in env);
    let limitResult: unknown = null;
    if (hasRL) {
      const rl = env.PUBLIC_RL as { limit: (o: { key: string }) => Promise<{ success: boolean }> };
      limitResult = await rl.limit({ key: "debug" });
    }
    return NextResponse.json({ ok: true, hasRL, bindingKeys: keys, limitResult });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) });
  }
}
