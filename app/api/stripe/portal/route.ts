import { NextResponse } from "next/server";
import { requireUser } from "@/lib/api/auth";
import { getStripe, APP_URL, isStripeConfigured } from "@/lib/stripe/stripe";

export async function POST() {
  if (!isStripeConfigured()) {
    return NextResponse.json({ error: "Stripe not configured" }, { status: 503 });
  }

  const auth = await requireUser();
  if ("error" in auth) return auth.error;
  const { user, supabase } = auth;

  const { data: sub } = await supabase
    .from("subscriptions")
    .select("stripe_customer_id")
    .eq("user_id", user.id)
    .maybeSingle();

  if (!sub?.stripe_customer_id) {
    return NextResponse.json({ error: "No subscription" }, { status: 400 });
  }

  const session = await getStripe().billingPortal.sessions.create({
    customer: sub.stripe_customer_id as string,
    return_url: `${APP_URL()}/dashboard`,
  });

  return NextResponse.json({ url: session.url });
}
