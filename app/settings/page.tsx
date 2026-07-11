import { redirect } from "next/navigation";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/server";
import { planFor } from "@/lib/plans";
import SettingsClient from "@/components/settings/SettingsClient";

export const metadata = { title: "アカウント設定 — DepsMind" };

export default async function SettingsPage() {
  if (!isSupabaseConfigured()) redirect("/login");

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/settings");

  const [{ data: profile }, { data: sub }] = await Promise.all([
    supabase.from("profiles").select("display_name, plan").eq("id", user.id).maybeSingle(),
    supabase
      .from("subscriptions")
      .select("status, current_period_end, stripe_customer_id")
      .eq("user_id", user.id)
      .maybeSingle(),
  ]);

  const plan = planFor(profile?.plan);

  return (
    <SettingsClient
      userId={user.id}
      email={user.email ?? ""}
      displayName={profile?.display_name ?? ""}
      planId={plan.id}
      planName={plan.name}
      subStatus={sub?.status ?? null}
      currentPeriodEnd={sub?.current_period_end ?? null}
      hasCustomer={Boolean(sub?.stripe_customer_id)}
    />
  );
}
