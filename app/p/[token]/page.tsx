import { notFound } from "next/navigation";
import { headers } from "next/headers";
import ReadOnlyMapView from "@/components/editor/ReadOnlyMapView";
import type { MindDoc } from "@/lib/editor/types";

type PageProps = { params: Promise<{ token: string }> };

export const metadata = { title: "共有マインドマップ" };

// 公開トークンによる閲覧専用ページ。サインインなしで開ける。
// /api/public/[token] を経由してフェッチ → 読み取り専用ビューを表示。
export default async function PublicMapPage({ params }: PageProps) {
  const { token } = await params;

  // build absolute URL for SSR fetch
  const h = await headers();
  const host = h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  const res = await fetch(`${proto}://${host}/api/public/${token}`, { cache: "no-store" });
  if (!res.ok) notFound();
  const { map } = (await res.json()) as { map: { id: string; title: string; doc: MindDoc; updated_at: string } };

  return (
    <div className="flex h-screen flex-col">
      <header className="flex items-center justify-between border-b border-gray-200 bg-white px-4 py-2">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-gray-800">Mindmap</span>
          <span className="text-sm text-gray-500">{map.title}</span>
        </div>
        <span className="text-xs text-gray-400">閲覧専用</span>
      </header>
      <div className="flex-1 overflow-hidden">
        <ReadOnlyMapView doc={map.doc} />
      </div>
    </div>
  );
}
