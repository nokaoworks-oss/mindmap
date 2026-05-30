import Stripe from "stripe";

let _stripe: Stripe | null = null;

export function getStripe(): Stripe {
  if (!_stripe) {
    const key = process.env.STRIPE_SECRET_KEY;
    if (!key) throw new Error("STRIPE_SECRET_KEY is not configured");
    _stripe = new Stripe(key);
  }
  return _stripe;
}

export function isStripeConfigured() {
  return Boolean(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_PRICE_PRO_MONTHLY);
}

export const PRO_PRICE_ID = () => process.env.STRIPE_PRICE_PRO_MONTHLY!;
export const APP_URL = () => process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
