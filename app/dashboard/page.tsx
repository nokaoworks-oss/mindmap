import { redirect } from "next/navigation";
import { createClient, createAdminClient, isSupabaseConfigured } from "@/lib/supabase/server";
import DashboardClient, { type SharedMap } from "@/components/dashboard/DashboardClient";

export default async function DashboardPage() {
  if (!isSupabaseConfigured()) {
    return (
      <div className="mx-auto max-w-xl p-10 text-center">
        <h1 className="mb-2 text-xl font-bold">セットアップが必要です</h1>
        <p className="text-gray-500">
          ダッシュボード（クラウド保存）を使うには、<code>.env.local</code> に Supabase のキーを設定してください。
          手順は <code>.env.local.example</code> を参照。
        </p>
      </div>
    );
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/dashboard");

  const [{ data: maps }, { data: profile }, { data: accessRows }] = await Promise.all([
    supabase
      .from("mindmaps")
      .select("id, title, created_at, updated_at, thumbnail_url, tags, public_token")
      .eq("owner_id", user.id)
      .order("updated_at", { ascending: false }),
    supabase.from("profiles").select("display_name, plan").eq("id", user.id).maybeSingle(),
    // 自分が他人から共有されたマップの記録（RLS により自分の行のみ）。
    supabase.from("shared_access").select("map_id").eq("user_id", user.id),
  ]);

  // 共有されたマップの本体は mindmaps の RLS で非所有者は読めないため、service_role で
  // メタ情報のみ取得する。公開が解除(token=null)されたものは除外し、所有者本人のものも除外。
  let sharedMaps: SharedMap[] = [];
  const sharedIds = (accessRows ?? []).map((r) => r.map_id);
  if (sharedIds.length) {
    const { data } = await createAdminClient()
      .from("mindmaps")
      .select("id, title, updated_at, thumbnail_url, public_token, public_can_edit, owner_id")
      .in("id", sharedIds)
      .not("public_token", "is", null)
      .order("updated_at", { ascending: false });
    sharedMaps = (data ?? [])
      .filter((m) => m.owner_id !== user.id)
      .map(({ owner_id: _owner, ...m }) => m);
  }

  return (
    <DashboardClient
      maps={maps ?? []}
      sharedMaps={sharedMaps}
      userEmail={user.email ?? ""}
      displayName={profile?.display_name ?? null}
      plan={profile?.plan ?? null}
    />
  );
}
