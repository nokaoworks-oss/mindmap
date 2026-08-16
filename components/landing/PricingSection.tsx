"use client";

import Link from "next/link";
import { useState } from "react";
import { PLANS, PRO_PRICE_ANNUAL, PRO_PRICE_MONTHLY, aiLimitLabel } from "@/lib/plans";

// LP の料金セクション。料金ページと同じ内容を、購買判断に必要な形（比較表つき・年額を前面）で見せる。
// 表示する値はすべて lib/plans.ts から引くので、プラン定義と食い違わない。

const free = PLANS.free;
const pro = PLANS.pro;

const MONTHLY = PRO_PRICE_MONTHLY;
const ANNUAL = PRO_PRICE_ANNUAL;
const ANNUAL_PER_MONTH = Math.round(ANNUAL / 12); // 実質の月あたり単価

const ROWS: { label: string; free: string; pro: string; proOnly: boolean }[] = [
  { label: "マップ数", free: `${free.maxMaps}件まで`, pro: "無制限", proOnly: true },
  { label: "AI でノード生成", free: aiLimitLabel(free), pro: aiLimitLabel(pro), proOnly: false },
  { label: "共有リンク", free: "—", pro: "対応", proOnly: true },
  { label: "バージョン履歴", free: "—", pro: "対応", proOnly: true },
  { label: "書き出し", free: "—", pro: pro.exportFormats.map((f) => f.toUpperCase()).join(" / "), proOnly: true },
  { label: "読み込み（JSON）", free: "—", pro: "対応", proOnly: true },
  { label: "テーマ", free: "基本テーマ", pro: "全テーマ", proOnly: true },
];

export default function PricingSection() {
  const [annual, setAnnual] = useState(true);

  return (
    <div>
      {/* 月額 / 年額 切替 */}
      <div className="mx-auto mt-8 flex w-fit items-center gap-1 rounded-full border border-[#E0DCCF] bg-white p-1 text-sm">
        <button
          type="button"
          onClick={() => setAnnual(false)}
          aria-pressed={!annual}
          className={`rounded-full px-5 py-2 font-medium transition-colors ${
            !annual ? "bg-[#D97757] text-white" : "text-[#55534B] hover:bg-[#F5F3EC]"
          }`}
        >
          月払い
        </button>
        <button
          type="button"
          onClick={() => setAnnual(true)}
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

      <div className="mt-8 grid items-start gap-5 lg:grid-cols-2">
        {/* Free */}
        <div className="rounded-3xl border border-[#E4E1D5] bg-white p-7">
          <p className="text-sm font-semibold text-[#8B897F]">{free.name}</p>
          <p className="mt-3 text-4xl font-bold tracking-tight">{free.priceLabel}</p>
          <p className="mt-2 text-sm text-[#8B897F]">ずっと無料。クレジットカードは不要です。</p>
          <Link
            href="/login"
            className="mt-6 block rounded-xl border border-[#E0DCCF] py-3 text-center font-medium text-[#1A1915] transition-colors hover:bg-[#F5F3EC]"
          >
            無料ではじめる
          </Link>
          <ul className="mt-6 space-y-2.5 text-sm">
            {ROWS.map((r) => (
              <li key={r.label} className="flex items-baseline justify-between gap-3">
                <span className="text-[#6F6E66]">{r.label}</span>
                <span className={r.free === "—" ? "text-[#B4B2A8]" : "font-medium text-[#1A1915]"}>{r.free}</span>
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
                ¥{ANNUAL_PER_MONTH.toLocaleString()}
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
          <Link
            href="/pricing"
            className="mt-6 block rounded-xl bg-[#D97757] py-3 text-center font-medium text-white transition-colors hover:bg-[#C2613F]"
          >
            Pro を始める
          </Link>
          <ul className="mt-6 space-y-2.5 text-sm">
            {ROWS.map((r) => (
              <li key={r.label} className="flex items-baseline justify-between gap-3">
                <span className="text-[#6F6E66]">{r.label}</span>
                <span className="font-medium text-[#1A1915]">{r.pro}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
