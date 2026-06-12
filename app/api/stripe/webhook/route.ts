import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { getStripe } from "@/lib/stripe/stripe";
import { createAdminClient } from "@/lib/supabase/server";

// Stripe requires the raw body for signature verification.
export async function POST(req: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) return NextResponse.json({ error: "Webhook not configured" }, { status: 503 });

  const sig = req.headers.get("stripe-signature");
  if (!sig) return NextResponse.json({ error: "Missing signature" }, { status: 400 });

  const body = await req.text();
  const stripe = getStripe();

  let event: Stripe.Event;
  try {
    // constructEventAsync は Node / Cloudflare Workers の両ランタイムで動く（同期版は Workers 不可）
    event = await stripe.webhooks.constructEventAsync(body, sig, secret);
  } catch (err) {
    return NextResponse.json(
      { error: `Invalid signature: ${err instanceof Error ? err.message : "unknown"}` },
      { status: 400 }
    );
  }

  const admin = createAdminClient();

  async function upsertFromSubscription(sub: Stripe.Subscription) {
    const userId = (sub.metadata?.user_id as string) || null;
    const customerId = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
    const active = sub.status === "active" || sub.status === "trialing";
    const periodEnd = (sub as unknown as { current_period_end?: number }).current_period_end;
    const resolvedUserId =
      userId ??
      (await admin
        .from("subscriptions")
        .select("user_id")
        .eq("stripe_customer_id", customerId)
        .maybeSingle()
        .then((r: { data: { user_id: string } | null }) => r.data?.user_id ?? null));

    if (!resolvedUserId) return;

    const plan = active ? "pro" : "free";
    await admin.from("subscriptions").upsert(
      {
        user_id: resolvedUserId,
        stripe_customer_id: customerId,
        stripe_subscription_id: sub.id,
        plan,
        status: sub.status,
        current_period_end: periodEnd ? new Date(periodEnd * 1000).toISOString() : null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" }
    );
    await admin.from("profiles").update({ plan }).eq("id", resolvedUserId);
  }

  switch (event.type) {
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
      await upsertFromSubscription(event.data.object as Stripe.Subscription);
      break;
    case "checkout.session.completed": {
      const session = event.data.object as Stripe.Checkout.Session;
      if (session.subscription) {
        const sub = await stripe.subscriptions.retrieve(session.subscription as string);
        await upsertFromSubscription(sub);
      }
      break;
    }
  }

  return NextResponse.json({ received: true });
}
