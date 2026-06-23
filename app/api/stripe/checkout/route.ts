import { NextResponse } from "next/server";
import { requireUser } from "@/lib/api/auth";
import { getStripe, priceIdForInterval, APP_URL, isStripeConfigured } from "@/lib/stripe/stripe";

export async function POST(req: Request) {
  if (!isStripeConfigured()) {
    return NextResponse.json({ error: "Stripe not configured" }, { status: 503 });
  }

  const body = await req.json().catch(() => ({} as { interval?: string }));
  const interval: "month" | "year" = body?.interval === "year" ? "year" : "month";

  const auth = await requireUser();
  if ("error" in auth) return auth.error;
  const { user, supabase } = auth;

  const stripe = getStripe();

  // reuse existing customer if present
  const { data: sub } = await supabase
    .from("subscriptions")
    .select("stripe_customer_id")
    .eq("user_id", user.id)
    .maybeSingle();

  let customerId = sub?.stripe_customer_id as string | undefined;
  if (!customerId) {
    const customer = await stripe.customers.create({
      email: user.email ?? undefined,
      metadata: { user_id: user.id },
    });
    customerId = customer.id;
  }

  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    customer: customerId,
    line_items: [{ price: priceIdForInterval(interval), quantity: 1 }],
    success_url: `${APP_URL()}/dashboard?upgraded=1`,
    cancel_url: `${APP_URL()}/pricing`,
    metadata: { user_id: user.id },
    subscription_data: { metadata: { user_id: user.id } },
  });

  return NextResponse.json({ url: session.url });
}
