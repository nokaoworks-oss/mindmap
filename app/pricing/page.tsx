import Link from "next/link";
import { PLANS } from "@/lib/plans";

export default function PricingPage() {
  const plans = [PLANS.free, PLANS.pro];
  return (
    <main className="mx-auto max-w-3xl px-6 py-16">
      <h1 className="mb-2 text-center text-3xl font-bold">シンプルな料金プラン</h1>
      <p className="mb-10 text-center text-gray-500">必要になったらいつでもアップグレードできます。</p>
      <div className="grid gap-6 sm:grid-cols-2">
        {plans.map((p) => (
          <div key={p.id} className={`rounded-2xl border p-6 ${p.id === "pro" ? "border-blue-600 shadow-lg" : "border-gray-200"}`}>
            <h2 className="text-lg font-semibold">{p.name}</h2>
            <p className="my-3 text-3xl font-bold">{p.priceLabel}</p>
            <ul className="mb-6 space-y-2 text-sm text-gray-600">
              <li>マップ数: {p.maxMaps === -1 ? "無制限" : `${p.maxMaps}件まで`}</li>
              <li>エクスポート: {p.exportFormats.map((f) => f.toUpperCase()).join(" / ")}</li>
              <li>テーマ: {p.themes === "all" ? "全テーマ" : "基本テーマ"}</li>
            </ul>
            <Link
              href={p.id === "pro" ? "/dashboard" : "/editor"}
              className={`block rounded-lg py-2 text-center font-medium ${
                p.id === "pro" ? "bg-blue-600 text-white hover:bg-blue-700" : "border border-gray-300 hover:bg-gray-50"
              }`}
            >
              {p.id === "pro" ? "Proを始める" : "無料で使う"}
            </Link>
          </div>
        ))}
      </div>
    </main>
  );
}
