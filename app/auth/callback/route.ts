import { NextResponse } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { safeNextPath } from "@/lib/safe-next";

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
    const { error } = await supabase.auth.verifyOtp({ type, token_hash });
    if (!error) {
      // メールアドレス変更の確認完了時は、設定画面で「変更しました」を表示する。
      const dest = type === "email_change" ? "/settings?changed=email" : next;
      return NextResponse.redirect(`${origin}${dest}`);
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
