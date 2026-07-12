"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { safeNextPath } from "@/lib/safe-next";
import Turnstile, { type TurnstileHandle } from "@/components/auth/Turnstile";

export default function LoginPage() {
  const router = useRouter();
  // クエリは window から読む。useSearchParams を使うと静的プリレンダリングで
  // BAILOUT_TO_CLIENT_SIDE_RENDERING になり、OpenNext(Cloudflare) 上で空白になるため。
  const [next, setNext] = useState("/dashboard");

  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const turnstileRef = useRef<TurnstileHandle>(null);

  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect -- one-time init from URL */
    const params = new URLSearchParams(window.location.search);
    setNext(safeNextPath(params.get("next")));
    if (params.get("info") === "password_updated") {
      setInfo("パスワードを更新しました。新しいパスワードでログインしてください。");
    }
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);

  // OAuth へ遷移後にブラウザの「戻る」で bfcache から復元されると loading=true のまま
  // 固まるため、ページ復元時に loading を解除する。
  useEffect(() => {
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted) setLoading(false);
    };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setLoading(true);
    const supabase = createClient();
    try {
      if (mode === "signup") {
        if (password.length < 8) {
          throw new Error("パスワードは8文字以上で入力してください。");
        }
        if (password !== confirm) {
          throw new Error("パスワードが一致しません。もう一度ご確認ください。");
        }
        // 確認メールのリンクは /auth/callback に戻す（指定しないと Site URL のトップへ
        // 戻され、code が交換されず未認証のままログイン画面に戻ってしまう）。
        const emailRedirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`;
        const { error } = await supabase.auth.signUp({
          email,
          password,
          options: { emailRedirectTo, captchaToken: captchaToken ?? undefined },
        });
        if (error) throw error;
        setInfo("確認メールを送信しました。メール内のリンクから登録を完了してください。");
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email,
          password,
          options: { captchaToken: captchaToken ?? undefined },
        });
        if (error) throw error;
        router.push(next);
        router.refresh();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "エラーが発生しました");
    } finally {
      setLoading(false);
      // Turnstile トークンは単回使用。次の試行に備えて作り直す。
      turnstileRef.current?.reset();
    }
  };

  // 確認メールの再送（登録直後に届かない/期限切れのとき）。
  const resendConfirmation = async () => {
    if (!email) {
      setError("メールアドレスを入力してください。");
      return;
    }
    setError(null);
    try {
      const supabase = createClient();
      const emailRedirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`;
      const { error } = await supabase.auth.resend({
        type: "signup",
        email,
        options: { emailRedirectTo, captchaToken: captchaToken ?? undefined },
      });
      if (error) throw error;
      setInfo("確認メールを再送信しました。メールをご確認ください。");
    } catch (err) {
      setError(err instanceof Error ? err.message : "再送信に失敗しました");
    } finally {
      turnstileRef.current?.reset();
    }
  };

  // SSO ログイン。プロバイダの同意画面後、Supabase が /auth/callback に戻し、
  // コードをセッションに交換して `next` へ遷移する（全プロバイダ共通フロー）。
  const signInWithProvider = async (provider: "google" | "github" | "azure", label: string) => {
    setError(null);
    setLoading(true);
    const supabase = createClient();
    try {
      const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`;
      const { error } = await supabase.auth.signInWithOAuth({
        provider,
        // Microsoft(azure) は email scope を明示しないとメールアドレスが取れない
        options: { redirectTo, ...(provider === "azure" ? { scopes: "email" } : {}) },
      });
      if (error) throw error;
      // On success the browser is redirected to the provider — control doesn't return here.
    } catch (err) {
      setError(err instanceof Error ? err.message : `${label} ログインを開始できませんでした`);
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto mt-20 w-full max-w-sm rounded-xl border border-gray-200 bg-white p-8 shadow-sm">
      <h1 className="mb-6 text-xl font-bold">{mode === "signin" ? "ログイン" : "アカウント作成"}</h1>

      <div className="mb-4 space-y-2">
        <button
          type="button"
          onClick={() => signInWithProvider("google", "Google")}
          disabled={loading}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-gray-300 bg-white py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
        >
          <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
            <path d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62z" fill="#4285F4" />
            <path d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.84.86-3.04.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.34A8.99 8.99 0 0 0 9 18z" fill="#34A853" />
            <path d="M3.97 10.72A5.4 5.4 0 0 1 3.68 9c0-.6.1-1.18.3-1.72V4.95H.95A8.99 8.99 0 0 0 0 9c0 1.45.35 2.82.96 4.05l3.02-2.33z" fill="#FBBC05" />
            <path d="M9 3.58c1.32 0 2.5.45 3.44 1.34l2.58-2.58A8.97 8.97 0 0 0 9 0 8.99 8.99 0 0 0 .96 4.95l3.02 2.33C4.68 5.16 6.66 3.58 9 3.58z" fill="#EA4335" />
          </svg>
          Google でログイン
        </button>
        <button
          type="button"
          onClick={() => signInWithProvider("github", "GitHub")}
          disabled={loading}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-gray-300 bg-white py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
        >
          <svg width="18" height="18" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.42 7.42 0 0 1 4 0c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z" fill="#181717" />
          </svg>
          GitHub でログイン
        </button>
        {/* Microsoft(Azure) ログインは一旦非表示。再開時はこのブロックを戻す
            （signInWithProvider は "azure" に対応済み）。 */}
      </div>

      <div className="mb-4 flex items-center gap-3 text-xs text-gray-400">
        <span className="h-px flex-1 bg-gray-200" />
        <span>または</span>
        <span className="h-px flex-1 bg-gray-200" />
      </div>

      <form onSubmit={submit} className="space-y-3">
        <input
          type="email"
          required
          placeholder="メールアドレス"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
        />
        <input
          type="password"
          required
          minLength={mode === "signup" ? 8 : undefined}
          placeholder={mode === "signup" ? "パスワード（8文字以上）" : "パスワード"}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
        />
        {mode === "signup" && (
          <input
            type="password"
            required
            minLength={8}
            placeholder="パスワード（確認のため再入力）"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
          />
        )}
        {error && <p className="text-sm text-red-600">{error}</p>}
        {info && <p className="text-sm text-green-600">{info}</p>}
        {mode === "signup" && info && (
          <button
            type="button"
            onClick={resendConfirmation}
            className="text-left text-xs text-blue-600 hover:underline"
          >
            確認メールが届かない場合はこちらから再送信
          </button>
        )}
        <Turnstile ref={turnstileRef} onToken={setCaptchaToken} />
        <button
          type="submit"
          disabled={loading}
          className="w-full rounded-lg bg-blue-600 py-2 font-medium text-white hover:bg-blue-700 disabled:opacity-50"
        >
          {loading ? "処理中…" : mode === "signin" ? "ログイン" : "登録する"}
        </button>
      </form>

      {mode === "signin" && (
        <Link href="/auth/reset-password" className="mt-3 block text-center text-xs text-gray-500 hover:underline">
          パスワードを忘れた方
        </Link>
      )}
      <button
        onClick={() => {
          setMode(mode === "signin" ? "signup" : "signin");
          setConfirm("");
          setError(null);
          setInfo(null);
        }}
        className="mt-4 w-full text-center text-sm text-blue-600 hover:underline"
      >
        {mode === "signin" ? "アカウントをお持ちでない方はこちら" : "すでにアカウントをお持ちの方はこちら"}
      </button>
    </div>
  );
}
