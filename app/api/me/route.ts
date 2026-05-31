import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { planFor } from "@/lib/plans";

// Returns the current user's plan summary. Used by the editor to enforce paywalls
// (PDF export, themes, etc.) without having to bake auth into every action.
export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ authenticated: false, plan: planFor(null) });
  }
  const { data: profile } = await supabase
    .from("profiles")
    .select("plan, display_name")
    .eq("id", user.id)
    .maybeSingle();
  const plan = planFor(profile?.plan);
  return NextResponse.json({
    authenticated: true,
    plan,
    user: { id: user.id, email: user.email, display_name: profile?.display_name ?? null },
  });
}
