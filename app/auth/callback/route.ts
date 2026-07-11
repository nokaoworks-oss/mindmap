import { NextResponse } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { safeNextPath } from "@/lib/safe-next";
import { getStripe, isStripeConfigured } from "@/lib/stripe/stripe";

// メール変更の確定後、確定した新メールを Stripe 顧客にも同期する（ベストエフォート）。
// 契約(=顧客ID)が無いユーザーや Stripe 未設定時は何もしない。同期失敗はメール変更を妨げない。
async function syncStripeCustomerEmail(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  email: string | null
) {
  if (!email || !isStripeConfigured()) return;
  try {
    const { data: sub } = await supabase
      .from("subscriptions")
      .select("stripe_customer_id")
      .eq("user_id", userId)
      .maybeSingle();
    const customerId = sub?.stripe_customer_id as string | undefined;
    if (customerId) await getStripe().customers.update(customerId, { email });
  } catch {
    // 同期はベストエフォート。失敗してもメール変更自体は成立済み。
  }
}

// Handles the redirect after email confirmation / magic link / OAuth / password reset.
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const token_hash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const next = safeNextPath(searchParams.get("next"));

  const supabase = await createClient();

  // token_hash 方式（メール確認・パスワードリセット等）。
  // PKCE の code_verifier クッキーに依存しないため、登録した端末と別のブラウザ/端末で
  // リンクを開いても認証が成立する。
  if (token_hash && type) {
    const { data, error } = await supabase.auth.verifyOtp({ type, token_hash });
    if (!error) {
      if (type === "email_change") {
        // 確定後の新メールを Stripe 顧客にも同期し、設定画面で「変更しました」を表示する。
        if (data.user) await syncStripeCustomerEmail(supabase, data.user.id, data.user.email ?? null);
        return NextResponse.redirect(`${origin}/settings?changed=email`);
      }
      return NextResponse.redirect(`${origin}${next}`);
    }
    return NextResponse.redirect(`${origin}/login?error=auth`);
  }

  // code 方式（OAuth / PKCE）。同一ブラウザで code_verifier クッキーが存在する場合に成立。
  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(`${origin}${next}`);
  }

  return NextResponse.redirect(`${origin}/login?error=auth`);
}
