"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

interface MapRow {
  id: string;
  title: string;
  updated_at: string;
}

export default function DashboardClient({
  maps,
  planName,
  isPro,
}: {
  maps: MapRow[];
  planName: string;
  isPro: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  const createMap = async () => {
    setBusy(true);
    try {
      const res = await fetch("/api/maps", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      const data = await res.json();
      if (!res.ok) {
        alert(data.message || data.error || "作成に失敗しました");
        return;
      }
      router.push(`/editor?id=${data.id}`);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: string) => {
    if (!confirm("このマップを削除しますか？")) return;
    const res = await fetch(`/api/maps/${id}`, { method: "DELETE" });
    if (res.ok) router.refresh();
    else alert("削除に失敗しました");
  };

  const goBilling = async (path: string) => {
    setBusy(true);
    try {
      const res = await fetch(path, { method: "POST" });
      const data = await res.json();
      if (data.url) window.location.href = data.url;
      else alert(data.message || data.error || "エラーが発生しました");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl p-8">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">マイマップ</h1>
          <p className="text-sm text-gray-500">
            プラン: <span className="font-medium">{planName}</span>
          </p>
        </div>
        <div className="flex gap-2">
          {isPro ? (
            <button onClick={() => goBilling("/api/stripe/portal")} disabled={busy} className="rounded-lg border border-gray-300 px-4 py-2 text-sm hover:bg-gray-50">
              支払い管理
            </button>
          ) : (
            <button onClick={() => goBilling("/api/stripe/checkout")} disabled={busy} className="rounded-lg bg-amber-500 px-4 py-2 text-sm font-medium text-white hover:bg-amber-600">
              Proにアップグレード
            </button>
          )}
          <button onClick={createMap} disabled={busy} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">
            ＋ 新規マップ
          </button>
        </div>
      </div>

      {maps.length === 0 ? (
        <p className="rounded-lg border border-dashed border-gray-300 p-10 text-center text-gray-400">
          まだマップがありません。「新規マップ」から作成しましょう。
        </p>
      ) : (
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          {maps.map((m) => (
            <li key={m.id} className="group relative rounded-lg border border-gray-200 bg-white p-4 hover:shadow">
              <a href={`/editor?id=${m.id}`} className="block">
                <div className="mb-6 h-20 rounded bg-gradient-to-br from-blue-50 to-gray-100" />
                <div className="truncate font-medium">{m.title}</div>
                <div className="text-xs text-gray-400">{new Date(m.updated_at).toLocaleString("ja-JP")}</div>
              </a>
              <button
                onClick={() => remove(m.id)}
                className="absolute right-2 top-2 hidden rounded bg-white px-2 py-1 text-xs text-red-600 shadow group-hover:block"
              >
                削除
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
