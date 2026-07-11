"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { PlanId } from "@/lib/plans";

type Props = {
  userId: string;
  email: string;
  displayName: string;
  planId: PlanId;
  planName: string;
  subStatus: string | null;
  currentPeriodEnd: string | null;
  hasCustomer: boolean;
};

// 小さなステータス表示（各セクション共通）。
function Notice({ msg }: { msg: { kind: "ok" | "err"; text: string } | null }) {
  if (!msg) return null;
  return (
    <p className={`mt-2 text-sm ${msg.kind === "ok" ? "text-green-600" : "text-red-600"}`}>{msg.text}</p>
  );
}

export default function SettingsClient({
  userId,
  email,
  displayName,
  planId,
  planName,
  subStatus,
  currentPeriodEnd,
  hasCustomer,
}: Props) {
  const router = useRouter();

  // メール変更の確認完了で /settings?changed=email に戻ってきたら通知を出す。
  const [changedBanner, setChangedBanner] = useState(false);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("changed") === "email") {
      setChangedBanner(true);
      // クエリを消して、リロードで再表示されないようにする。
      window.history.replaceState(null, "", "/settings");
    }
  }, []);

  // --- 表示名 ---
  const [name, setName] = useState(displayName);
  const [nameBusy, setNameBusy] = useState(false);
  const [nameMsg, setNameMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  const saveName = async (e: React.FormEvent) => {
    e.preventDefault();
    setNameMsg(null);
    setNameBusy(true);
    try {
      const supabase = createClient();
      const { error } = await supabase
        .from("profiles")
        .update({ display_name: name.trim() || "ユーザー" })
        .eq("id", userId);
      if (error) throw error;
      setNameMsg({ kind: "ok", text: "表示名を更新しました。" });
      router.refresh();
    } catch (err) {
      setNameMsg({ kind: "err", text: err instanceof Error ? err.message : "更新に失敗しました" });
    } finally {
      setNameBusy(false);
    }
  };

  // --- メールアドレス ---
  const [newEmail, setNewEmail] = useState(email);
  const [emailBusy, setEmailBusy] = useState(false);
  const [emailMsg, setEmailMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  const saveEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setEmailMsg(null);
    if (newEmail.trim() === email) {
      setEmailMsg({ kind: "err", text: "現在のメールアドレスと同じです。" });
      return;
    }
    setEmailBusy(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.updateUser(
        { email: newEmail.trim() },
        { emailRedirectTo: `${window.location.origin}/auth/callback?next=/settings` }
      );
      if (error) throw error;
      setEmailMsg({
        kind: "ok",
        text: "確認メールを送信しました。新しいアドレスと現在のアドレスの両方に届くメールのリンクを、それぞれ開くと変更が完了します。",
      });
    } catch (err) {
      setEmailMsg({ kind: "err", text: err instanceof Error ? err.message : "更新に失敗しました" });
    } finally {
      setEmailBusy(false);
    }
  };

  // --- パスワード ---
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [pwBusy, setPwBusy] = useState(false);
  const [pwMsg, setPwMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  const savePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwMsg(null);
    if (pw.length < 8) {
      setPwMsg({ kind: "err", text: "パスワードは8文字以上で入力してください。" });
      return;
    }
    if (pw !== pw2) {
      setPwMsg({ kind: "err", text: "確認用パスワードが一致しません。" });
      return;
    }
    setPwBusy(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.updateUser({ password: pw });
      if (error) throw error;
      setPw("");
      setPw2("");
      setPwMsg({ kind: "ok", text: "パスワードを更新しました。" });
    } catch (err) {
      setPwMsg({ kind: "err", text: err instanceof Error ? err.message : "更新に失敗しました" });
    } finally {
      setPwBusy(false);
    }
  };

  // --- プラン管理（Stripe Customer Portal） ---
  const [portalBusy, setPortalBusy] = useState(false);
  const [planMsg, setPlanMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  const openPortal = async () => {
    setPlanMsg(null);
    setPortalBusy(true);
    try {
      const r = await fetch("/api/stripe/portal", { method: "POST" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.url) throw new Error(d.error || "プラン管理ページを開けませんでした");
      window.location.href = d.url;
    } catch (err) {
      setPlanMsg({ kind: "err", text: err instanceof Error ? err.message : "エラーが発生しました" });
      setPortalBusy(false);
    }
  };

  // --- 退会（アカウント削除） ---
  const [delBusy, setDelBusy] = useState(false);
  const [delMsg, setDelMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  const deleteAccount = async () => {
    const warning =
      "本当にアカウントを削除しますか？\n\n・すべてのマップ・履歴・共有が完全に削除されます\n・Proをご利用中の場合はサブスクリプションも解約されます\n・この操作は取り消せません";
    if (!window.confirm(warning)) return;
    setDelMsg(null);
    setDelBusy(true);
    try {
      const r = await fetch("/api/account", { method: "DELETE" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.message || d.error || "削除に失敗しました");
      // セッションを破棄してトップへ。
      await createClient().auth.signOut();
      window.location.href = "/";
    } catch (err) {
      setDelMsg({ kind: "err", text: err instanceof Error ? err.message : "削除に失敗しました" });
      setDelBusy(false);
    }
  };

  const periodEndLabel = currentPeriodEnd
    ? new Date(currentPeriodEnd).toLocaleDateString("ja-JP", { year: "numeric", month: "long", day: "numeric" })
    : null;

  const inputCls =
    "w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none";
  const btnCls =
    "rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50";
  const cardCls = "rounded-2xl border border-gray-200 bg-white p-6";

  return (
    // ルートレイアウトが body を overflow-hidden で固定しているため、
    // このページ自身を全高スクロールコンテナにして縦スクロールを有効化する。
    <main className="h-[100dvh] overflow-y-auto">
      <div className="mx-auto max-w-2xl px-6 py-10">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-bold">アカウント設定</h1>
        <Link href="/dashboard" className="text-sm text-blue-600 hover:underline">
          ← マイマップに戻る
        </Link>
      </div>

      {changedBanner && (
        <div className="mb-5 rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">
          メールアドレスを変更しました。次回から新しいメールアドレスでログインしてください。
        </div>
      )}

      <div className="space-y-5">
        {/* 表示名 */}
        <section className={cardCls}>
          <h2 className="mb-1 text-lg font-semibold">表示名</h2>
          <p className="mb-3 text-sm text-gray-500">アプリ内で表示される名前です。</p>
          <form onSubmit={saveName} className="flex flex-col gap-3 sm:flex-row">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={50}
              placeholder="表示名"
              className={inputCls}
            />
            <button type="submit" disabled={nameBusy} className={`${btnCls} shrink-0`}>
              {nameBusy ? "保存中…" : "保存"}
            </button>
          </form>
          <Notice msg={nameMsg} />
        </section>

        {/* メールアドレス */}
        <section className={cardCls}>
          <h2 className="mb-1 text-lg font-semibold">メールアドレス</h2>
          <p className="mb-3 text-sm text-gray-500">
            現在: <span className="font-medium text-gray-700">{email}</span>
          </p>
          <form onSubmit={saveEmail} className="flex flex-col gap-3 sm:flex-row">
            <input
              type="email"
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder="新しいメールアドレス"
              className={inputCls}
            />
            <button type="submit" disabled={emailBusy} className={`${btnCls} shrink-0`}>
              {emailBusy ? "送信中…" : "変更"}
            </button>
          </form>
          <p className="mt-2 text-xs text-gray-400">
            ※ セキュリティのため、確認メールが<span className="font-medium text-gray-500">新しいアドレスと現在のアドレスの両方</span>に届きます。
            <span className="font-medium text-gray-500">両方のリンクを開く</span>と変更が完了します（現在のアドレスへの確認は、本人以外による不正な変更を防ぐためです）。
          </p>
          <Notice msg={emailMsg} />
        </section>

        {/* パスワード */}
        <section className={cardCls}>
          <h2 className="mb-1 text-lg font-semibold">パスワード</h2>
          <p className="mb-3 text-sm text-gray-500">新しいパスワードを設定します。</p>
          <form onSubmit={savePassword} className="space-y-3">
            <input
              type="password"
              value={pw}
              onChange={(e) => setPw(e.target.value)}
              minLength={8}
              placeholder="新しいパスワード（8文字以上）"
              className={inputCls}
            />
            <input
              type="password"
              value={pw2}
              onChange={(e) => setPw2(e.target.value)}
              minLength={8}
              placeholder="新しいパスワード（確認）"
              className={inputCls}
            />
            <button type="submit" disabled={pwBusy} className={btnCls}>
              {pwBusy ? "更新中…" : "パスワードを更新"}
            </button>
          </form>
          <Notice msg={pwMsg} />
        </section>

        {/* プラン */}
        <section className={cardCls}>
          <h2 className="mb-1 text-lg font-semibold">プラン</h2>
          <p className="mb-3 text-sm text-gray-500">
            現在のプラン: <span className="font-medium text-gray-700">{planName}</span>
            {planId === "pro" && subStatus && (
              <span className="ml-2 text-gray-400">（{subStatus}）</span>
            )}
          </p>
          {planId === "pro" && periodEndLabel && (
            <p className="mb-3 text-sm text-gray-500">次回更新日: {periodEndLabel}</p>
          )}

          {planId === "pro" || hasCustomer ? (
            <button onClick={openPortal} disabled={portalBusy} className={btnCls}>
              {portalBusy ? "開いています…" : "プランを管理（解約・お支払い方法の変更）"}
            </button>
          ) : (
            <Link
              href="/pricing"
              className="inline-block rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
            >
              Pro にアップグレード
            </Link>
          )}
          <Notice msg={planMsg} />
        </section>

        {/* 退会（危険な操作） */}
        <section className="rounded-2xl border border-red-200 bg-red-50/40 p-6">
          <h2 className="mb-1 text-lg font-semibold text-red-700">アカウントの削除</h2>
          <p className="mb-3 text-sm text-gray-600">
            アカウントとすべてのデータ（マップ・履歴・共有）を完全に削除します。Proご利用中の場合はサブスクリプションも解約されます。
            <span className="font-medium text-red-700">この操作は取り消せません。</span>
          </p>
          <button
            onClick={deleteAccount}
            disabled={delBusy}
            className="rounded-lg border border-red-300 bg-white px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
          >
            {delBusy ? "削除中…" : "アカウントを削除する"}
          </button>
          <Notice msg={delMsg} />
        </section>
      </div>
      </div>
    </main>
  );
}
