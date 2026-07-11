import { notFound } from "next/navigation";
import ReadOnlyMapView from "@/components/editor/ReadOnlyMapView";
import EditorShell from "@/components/editor/EditorShell";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import type { MindDoc } from "@/lib/editor/types";

type PageProps = { params: Promise<{ token: string }> };

export const metadata = { title: "共有マインドマップ" };

// 公開トークンによる共有ページ。public_can_edit によって閲覧専用 / 編集可能を切替。
export default async function PublicMapPage({ params }: PageProps) {
  const { token } = await params;
  if (!token || token.length < 16) notFound();

  // 以前は自分自身の /api/public/[token] へ HTTP fetch していたが、Cloudflare Workers では
  // Worker→自ホストのサブリクエストが失敗し全員が 404 になっていた。Supabase を直接参照する。
  // 漏洩を招く RLS の公開 SELECT ポリシーは 0004 で撤去済みのため service_role + token 完全一致で照合。
  const supabase = createAdminClient();
  const { data: map, error } = await supabase
    .from("mindmaps")
    .select("id, title, doc, updated_at, public_can_edit, owner_id")
    .eq("public_token", token)
    .maybeSingle<{ id: string; title: string; doc: MindDoc; updated_at: string; public_can_edit: boolean; owner_id: string }>();
  if (error || !map) notFound();

  // ログイン中のユーザーが「他人の」共有マップを開いたら記録する（ダッシュボードの
  // 「共有されたマップ」に表示するため）。匿名閲覧と、所有者本人のアクセスは記録しない。
  const { data: { user } } = await (await createClient()).auth.getUser();
  if (user && user.id !== map.owner_id) {
    await supabase
      .from("shared_access")
      .upsert({ user_id: user.id, map_id: map.id, last_opened_at: new Date().toISOString() }, { onConflict: "user_id,map_id" });
  }

  if (map.public_can_edit) {
    return (
      <EditorShell
        publicEdit={{
          token,
          mapId: map.id,
          initialTitle: map.title,
          initialDoc: map.doc,
        }}
      />
    );
  }

  return (
    <div className="flex h-screen flex-col">
      <header className="flex items-center justify-between border-b border-gray-200 bg-white px-4 py-2">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-gray-800">DepsMind</span>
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
