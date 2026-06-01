import { redirect } from "next/navigation";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/server";
import { planFor } from "@/lib/plans";
import DashboardClient from "@/components/dashboard/DashboardClient";

export default async function DashboardPage() {
  if (!isSupabaseConfigured()) {
    return (
      <div className="mx-auto max-w-xl p-10 text-center">
        <h1 className="mb-2 text-xl font-bold">セットアップが必要です</h1>
        <p className="text-gray-500">
          ダッシュボード（クラウド保存・課金）を使うには、<code>.env.local</code> に Supabase / Stripe のキーを設定してください。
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

  const [{ data: maps }, { data: profile }] = await Promise.all([
    supabase
      .from("mindmaps")
      .select("id, title, created_at, updated_at, thumbnail_url, tags, public_token")
      .order("updated_at", { ascending: false }),
    supabase.from("profiles").select("plan, display_name").eq("id", user.id).maybeSingle(),
  ]);

  const plan = planFor(profile?.plan);

  return (
    <DashboardClient
      maps={maps ?? []}
      planName={plan.name}
      isPro={plan.id === "pro"}
      userEmail={user.email ?? ""}
      displayName={profile?.display_name ?? null}
    />
  );
}
