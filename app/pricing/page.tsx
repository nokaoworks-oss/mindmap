"use client";

import Link from "next/link";
import { useState } from "react";
import { PLANS, PRO_PRICE_ANNUAL, PRO_PRICE_MONTHLY, aiLimitLabel, type PlanLimits } from "@/lib/plans";

type Interval = "month" | "year";

// プランの機能比較行（料金ページの表示用）。
function featureRows(p: PlanLimits): { label: string; value: string }[] {
  return [
    { label: "マップ数", value: p.maxMaps === -1 ? "無制限" : `${p.maxMaps}件まで` },
    { label: "AI でノード生成", value: aiLimitLabel(p) },
    { label: "共有リンク", value: p.canShare ? "対応" : "—" },
    { label: "バージョン履歴", value: p.canUseHistory ? "対応" : "—" },
    { label: "エクスポート", value: p.exportFormats.length ? p.exportFormats.map((f) => f.toUpperCase()).join(" / ") : "—" },
    { label: "インポート", value: p.canImport ? "対応" : "—" },
    { label: "テーマ", value: p.themes === "all" ? "全テーマ" : "基本テーマ" },
  ];
}

const MONTHLY = PRO_PRICE_MONTHLY;
const ANNUAL = PRO_PRICE_ANNUAL;

export default function PricingPage() {
  const [interval, setInterval] = useState<Interval>("year");
  const [busy, setBusy] = useState(false);
  const free = PLANS.free;
  const pro = PLANS.pro;

  const startCheckout = async () => {
    setBusy(true);
    try {
      const r = await fetch("/api/stripe/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ interval }),
      });
      if (r.status === 401) {
        // 未ログインなら先にログインへ
        window.location.href = "/login";
        return;
      }
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.url) throw new Error(d.error || d.message || "決済ページを開けませんでした");
      window.location.href = d.url;
    } catch (e) {
      alert(e instanceof Error ? e.message : "エラーが発生しました");
      setBusy(false);
    }
  };

  const annual = interval === "year";

  return (
    // body が overflow-hidden で固定されているため、自前の全高スクロールコンテナを持つ。
    <div className="h-[100dvh] overflow-y-auto bg-[#FAF9F5] text-[#1A1915]">
      <header className="border-b border-[#Eceadf]/80">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-6 py-4">
          <Link href="/" className="flex items-center gap-2 font-bold tracking-tight">
            <span className="grid h-7 w-7 place-items-center rounded-lg bg-[#D97757] text-sm text-white">D</span>
            DepsMind
          </Link>
          <Link href="/login" className="text-sm text-[#55534B] hover:text-[#1A1915]">ログイン</Link>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-6 py-14">
        <h1 className="text-center text-3xl font-bold tracking-tight sm:text-4xl">シンプルな料金プラン</h1>
        <p className="mt-3 text-center text-[#55534B]">
          まずは無料で。必要になったらいつでもアップグレードできます。
        </p>

        {/* 月払い / 年払い 切替 */}
        <div className="mx-auto mt-8 flex w-fit items-center gap-1 rounded-full border border-[#E0DCCF] bg-white p-1 text-sm">
          <button
            type="button"
            onClick={() => setInterval("month")}
            aria-pressed={!annual}
            className={`rounded-full px-5 py-2 font-medium transition-colors ${
              !annual ? "bg-[#D97757] text-white" : "text-[#55534B] hover:bg-[#F5F3EC]"
            }`}
          >
            月払い
          </button>
          <button
            type="button"
            onClick={() => setInterval("year")}
            aria-pressed={annual}
            className={`rounded-full px-5 py-2 font-medium transition-colors ${
              annual ? "bg-[#D97757] text-white" : "text-[#55534B] hover:bg-[#F5F3EC]"
            }`}
          >
            年払い
            <span className={`ml-1.5 text-xs font-semibold ${annual ? "text-white/85" : "text-[#C2613F]"}`}>
              2ヶ月分お得
            </span>
          </button>
        </div>

        <div className="mt-8 grid items-start gap-5 sm:grid-cols-2">
          {/* Free */}
          <div className="rounded-3xl border border-[#E4E1D5] bg-white p-7">
            <p className="text-sm font-semibold text-[#8B897F]">{free.name}</p>
            <p className="mt-3 text-4xl font-bold tracking-tight">{free.priceLabel}</p>
            <p className="mt-2 text-sm text-[#8B897F]">ずっと無料。クレジットカードは不要です。</p>
            <Link
              href="/dashboard"
              className="mt-6 block rounded-xl border border-[#E0DCCF] py-3 text-center font-medium text-[#1A1915] transition-colors hover:bg-[#F5F3EC]"
            >
              無料で使う
            </Link>
            <ul className="mt-6 space-y-2.5 text-sm">
              {featureRows(free).map((r) => (
                <li key={r.label} className="flex items-baseline justify-between gap-3">
                  <span className="text-[#6F6E66]">{r.label}</span>
                  <span className={r.value === "—" ? "text-[#B4B2A8]" : "font-medium text-[#1A1915]"}>{r.value}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Pro */}
          <div className="relative rounded-3xl border-2 border-[#D97757] bg-white p-7 shadow-[0_24px_60px_-32px_rgba(217,119,87,0.7)]">
            <span className="absolute -top-3 left-7 rounded-full bg-[#D97757] px-3 py-1 text-xs font-semibold text-white">
              おすすめ
            </span>
            <p className="text-sm font-semibold text-[#C2613F]">{pro.name}</p>
            {annual ? (
              <>
                <p className="mt-3 text-4xl font-bold tracking-tight">
                  ¥{Math.round(ANNUAL / 12).toLocaleString()}
                  <span className="text-base font-medium text-[#8B897F]"> /月</span>
                </p>
                <p className="mt-2 text-sm text-[#55534B]">
                  年払い ¥{ANNUAL.toLocaleString()}（税込） ・
                  <span className="font-medium text-[#C2613F]">
                    {" "}月払いより年 ¥{(MONTHLY * 12 - ANNUAL).toLocaleString()} お得
                  </span>
                </p>
              </>
            ) : (
              <>
                <p className="mt-3 text-4xl font-bold tracking-tight">
                  ¥{MONTHLY.toLocaleString()}
                  <span className="text-base font-medium text-[#8B897F]"> /月</span>
                </p>
                <p className="mt-2 text-sm text-[#55534B]">月払い（税込）・いつでも解約できます。</p>
              </>
            )}
            <button
              onClick={startCheckout}
              disabled={busy}
              className="mt-6 block w-full rounded-xl bg-[#D97757] py-3 text-center font-medium text-white transition-colors hover:bg-[#C2613F] disabled:opacity-50"
            >
              {busy ? "処理中…" : `Proを始める（${annual ? "年払い" : "月払い"}）`}
            </button>
            <ul className="mt-6 space-y-2.5 text-sm">
              {featureRows(pro).map((r) => (
                <li key={r.label} className="flex items-baseline justify-between gap-3">
                  <span className="text-[#6F6E66]">{r.label}</span>
                  <span className="font-medium text-[#1A1915]">{r.value}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <p className="mt-8 text-center text-sm text-[#8B897F]">
          価格はすべて税込。設定画面からいつでも解約でき、次回更新日以降の課金は発生しません。
        </p>
        <p className="mt-2 text-center text-sm text-[#8B897F]">
          <Link href="/legal/tokushou" className="underline-offset-2 hover:underline">特定商取引法に基づく表記</Link>
          {" ・ "}
          <Link href="/legal/terms" className="underline-offset-2 hover:underline">利用規約</Link>
          {" ・ "}
          <Link href="/legal/security" className="underline-offset-2 hover:underline">セキュリティ</Link>
        </p>
      </main>
    </div>
  );
}
