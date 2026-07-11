import Stripe from "stripe";

let _stripe: Stripe | null = null;

export function getStripe(): Stripe {
  if (!_stripe) {
    const key = process.env.STRIPE_SECRET_KEY;
    if (!key) throw new Error("STRIPE_SECRET_KEY is not configured");
    // Cloudflare Workers には Node の http モジュールが無いため、Fetch ベースの
    // HTTP クライアントを明示指定する（未指定だと checkout 等の API 呼び出しが固まる）。
    _stripe = new Stripe(key, { httpClient: Stripe.createFetchHttpClient() });
  }
  return _stripe;
}

export function isStripeConfigured() {
  return Boolean(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_PRICE_PRO_MONTHLY);
}

// 月額/年額の Price ID を解決する。年額(STRIPE_PRICE_PRO_ANNUAL)が未設定なら月額にフォールバックする。
export function priceIdForInterval(interval: "month" | "year"): string {
  if (interval === "year" && process.env.STRIPE_PRICE_PRO_ANNUAL) {
    return process.env.STRIPE_PRICE_PRO_ANNUAL;
  }
  return process.env.STRIPE_PRICE_PRO_MONTHLY!;
}

export const APP_URL = () => process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
