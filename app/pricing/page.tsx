"use client";

import Link from "next/link";
import { useState } from "react";
import { PLANS, type PlanLimits } from "@/lib/plans";

type Interval = "month" | "year";

// プランの機能比較行（料金ページの表示用）。
function featureRows(p: PlanLimits): { label: string; value: string }[] {
  return [
    { label: "マップ数", value: p.maxMaps === -1 ? "無制限" : `${p.maxMaps}件まで` },
    { label: "エクスポート", value: p.exportFormats.length ? p.exportFormats.map((f) => f.toUpperCase()).join(" / ") : "不可" },
    { label: "インポート", value: p.canImport ? "対応" : "不可" },
    { label: "共有リンク", value: p.canShare ? "対応" : "不可" },
    { label: "バージョン履歴", value: p.canUseHistory ? "対応" : "不可" },
    { label: "テーマ", value: p.themes === "all" ? "全テーマ" : "基本テーマ" },
  ];
}

export default function PricingPage() {
  const [interval, setInterval] = useState<Interval>("month");
  const [busy, setBusy] = useState(false);
  const free = PLANS.free;
  const pro = PLANS.pro;
  const proPrice = interval === "year" ? (pro.priceLabelAnnual ?? pro.priceLabel) : pro.priceLabel;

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

  return (
    // body が overflow-hidden で固定されているため、自前の全高スクロールコンテナを持つ。
    <div className="h-[100dvh] overflow-y-auto">
    <main className="mx-auto max-w-3xl px-6 py-16">
      <h1 className="mb-2 text-center text-3xl font-bold">シンプルな料金プラン</h1>
      <p className="mb-8 text-center text-gray-500">必要になったらいつでもアップグレードできます。</p>

      {/* 月額 / 年額 切替 */}
      <div className="mb-10 flex items-center justify-center gap-1 rounded-full border border-gray-200 p-1 text-sm w-fit mx-auto">
        <button
          onClick={() => setInterval("month")}
          className={`rounded-full px-4 py-1.5 font-medium ${interval === "month" ? "bg-blue-600 text-white" : "text-gray-600 hover:bg-gray-50"}`}
        >
          月額
        </button>
        <button
          onClick={() => setInterval("year")}
          className={`rounded-full px-4 py-1.5 font-medium ${interval === "year" ? "bg-blue-600 text-white" : "text-gray-600 hover:bg-gray-50"}`}
        >
          年額
          <span className="ml-1 text-xs font-normal text-amber-600">2ヶ月分お得</span>
        </button>
      </div>

      <div className="grid gap-6 sm:grid-cols-2">
        {/* Free */}
        <div className="rounded-2xl border border-gray-200 p-6">
          <h2 className="text-lg font-semibold">{free.name}</h2>
          <p className="my-3 text-3xl font-bold">{free.priceLabel}</p>
          <ul className="mb-6 space-y-2 text-sm text-gray-600">
            {featureRows(free).map((r) => (
              <li key={r.label} className="flex justify-between gap-2">
                <span className="text-gray-500">{r.label}</span>
                <span className="font-medium text-gray-700">{r.value}</span>
              </li>
            ))}
          </ul>
          <Link
            href="/dashboard"
            className="block rounded-lg border border-gray-300 py-2 text-center font-medium hover:bg-gray-50"
          >
            無料で使う
          </Link>
        </div>

        {/* Pro */}
        <div className="rounded-2xl border border-blue-600 p-6 shadow-lg">
          <h2 className="text-lg font-semibold">{pro.name}</h2>
          <p className="my-3 text-3xl font-bold">{proPrice}</p>
          <ul className="mb-6 space-y-2 text-sm text-gray-600">
            {featureRows(pro).map((r) => (
              <li key={r.label} className="flex justify-between gap-2">
                <span className="text-gray-500">{r.label}</span>
                <span className="font-medium text-gray-700">{r.value}</span>
              </li>
            ))}
          </ul>
          <button
            onClick={startCheckout}
            disabled={busy}
            className="block w-full rounded-lg bg-blue-600 py-2 text-center font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {busy ? "処理中…" : "Proを始める"}
          </button>
        </div>
      </div>

      <p className="mt-10 text-center text-sm text-gray-500">
        ISO/IEC 27001 に準拠した方針で、データを安全に保護しています。{" "}
        <Link href="/legal/security" className="text-blue-600 hover:underline">セキュリティへの取り組み</Link>
      </p>
    </main>
    </div>
  );
}
