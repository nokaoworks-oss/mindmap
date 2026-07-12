"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import Turnstile, { type TurnstileHandle } from "@/components/auth/Turnstile";

// Step 1 of password reset: collect the user's email and ask Supabase to send a
// "set a new password" link. The link points to /auth/callback?next=/auth/update-password,
// which exchanges the code for a short-lived session, then forwards to the form below.
export default function ResetPasswordPage() {
  const [email, setEmail] = useState("");
  const [info, setInfo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const turnstileRef = useRef<TurnstileHandle>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      const supabase = createClient();
      const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent("/auth/update-password")}`;
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo,
        captchaToken: captchaToken ?? undefined,
      });
      if (error) throw error;
      setInfo("パスワード再設定用のメールを送信しました。メール内のリンクから新しいパスワードを設定してください。");
    } catch (err) {
      setError(err instanceof Error ? err.message : "メール送信に失敗しました");
    } finally {
      setLoading(false);
      turnstileRef.current?.reset();
    }
  };

  return (
    <div className="mx-auto mt-20 w-full max-w-sm rounded-xl border border-gray-200 bg-white p-8 shadow-sm">
      <h1 className="mb-2 text-xl font-bold">パスワード再設定</h1>
      <p className="mb-6 text-xs text-gray-500">登録メールアドレスに、新しいパスワードを設定するためのリンクを送ります。</p>
      <form onSubmit={submit} className="space-y-3">
        <input
          type="email"
          required
          placeholder="メールアドレス"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
        />
        {error && <p className="text-sm text-red-600">{error}</p>}
        {info && <p className="text-sm text-green-600">{info}</p>}
        <Turnstile ref={turnstileRef} onToken={setCaptchaToken} />
        <button
          type="submit"
          disabled={loading}
          className="w-full rounded-lg bg-blue-600 py-2 font-medium text-white hover:bg-blue-700 disabled:opacity-50"
        >
          {loading ? "送信中…" : "再設定メールを送る"}
        </button>
      </form>
      <Link href="/login" className="mt-4 block text-center text-sm text-blue-600 hover:underline">
        ログイン画面に戻る
      </Link>
    </div>
  );
}
