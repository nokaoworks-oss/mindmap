"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { importMapFile } from "@/lib/editor/export";
import { useUserPlan } from "@/lib/hooks/useUserPlan";
import { canCreateMap, canImport, planFor } from "@/lib/plans";

interface MapRow {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
  thumbnail_url: string | null;
  tags: string[] | null;
  public_token: string | null;
}

// 他人から共有されたマップ（自分は所有者でない）。開くときは /p/:token 経由。
export interface SharedMap {
  id: string;
  title: string;
  updated_at: string;
  thumbnail_url: string | null;
  public_token: string | null;
  public_can_edit: boolean;
}

type SortKey = "updated_desc" | "updated_asc" | "created_desc" | "created_asc" | "title_asc" | "title_desc";

const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: "updated_desc", label: "更新が新しい順" },
  { value: "updated_asc", label: "更新が古い順" },
  { value: "created_desc", label: "作成が新しい順" },
  { value: "created_asc", label: "作成が古い順" },
  { value: "title_asc", label: "タイトル (昇順)" },
  { value: "title_desc", label: "タイトル (降順)" },
];

function sortMaps(maps: MapRow[], key: SortKey): MapRow[] {
  const copy = [...maps];
  switch (key) {
    case "updated_desc":
      return copy.sort((a, b) => b.updated_at.localeCompare(a.updated_at));
    case "updated_asc":
      return copy.sort((a, b) => a.updated_at.localeCompare(b.updated_at));
    case "created_desc":
      return copy.sort((a, b) => b.created_at.localeCompare(a.created_at));
    case "created_asc":
      return copy.sort((a, b) => a.created_at.localeCompare(b.created_at));
    case "title_asc":
      return copy.sort((a, b) => a.title.localeCompare(b.title, "ja"));
    case "title_desc":
      return copy.sort((a, b) => b.title.localeCompare(a.title, "ja"));
  }
}

export default function DashboardClient({
  maps: initialMaps,
  sharedMaps = [],
  userEmail,
  displayName,
  plan,
}: {
  maps: MapRow[];
  sharedMaps?: SharedMap[];
  userEmail: string;
  displayName: string | null;
  plan: string | null;
}) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [maps, setMaps] = useState<MapRow[]>(initialMaps);
  const [query, setQuery] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("updated_desc");
  const [activeTag, setActiveTag] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [taggingId, setTaggingId] = useState<string | null>(null);
  const [tagValue, setTagValue] = useState("");

  // プラン制限（Free は インポート不可・マップ2件まで）。
  // サーバーが知っているプランを初期値に渡し、リロード直後のフラッシュを防ぐ。
  const me = useUserPlan(plan ? { authenticated: true, plan: planFor(plan) } : undefined);
  const importAllowed = canImport(me.plan);
  const createAllowed = canCreateMap(me.plan, maps.length);
  const isFree = me.plan.id === "free";

  const allTags = useMemo(() => {
    const set = new Set<string>();
    maps.forEach((m) => (m.tags ?? []).forEach((t) => set.add(t)));
    return Array.from(set).sort();
  }, [maps]);

  const filteredSorted = useMemo(() => {
    const q = query.trim().toLowerCase();
    let filtered = maps;
    if (q) filtered = filtered.filter((m) => m.title.toLowerCase().includes(q));
    if (activeTag) filtered = filtered.filter((m) => (m.tags ?? []).includes(activeTag));
    return sortMaps(filtered, sortKey);
  }, [maps, query, sortKey, activeTag]);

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

  const duplicate = async (id: string) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/maps/${id}/duplicate`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        alert(data.message || data.error || "コピーに失敗しました");
        return;
      }
      // 一覧はローカル state で描画しているので、サーバが作った行を再現して即時追加する
      // （router.refresh() では useState の初期値が更新されず、画面に反映されないため）。
      const original = maps.find((m) => m.id === id);
      const now = new Date().toISOString();
      const newRow: MapRow = {
        id: data.id,
        title: original ? `${original.title} (コピー)` : "無題のマインドマップ (コピー)",
        created_at: now,
        updated_at: now,
        thumbnail_url: original?.thumbnail_url ?? null,
        tags: original?.tags ?? null,
        public_token: null, // コピーは非公開で始まる
      };
      setMaps((prev) => [newRow, ...prev]);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: string) => {
    if (!confirm("このマップを削除しますか？")) return;
    const res = await fetch(`/api/maps/${id}`, { method: "DELETE" });
    if (res.ok) setMaps((prev) => prev.filter((m) => m.id !== id));
    else alert("削除に失敗しました");
  };

  const startRename = (m: MapRow) => {
    setRenamingId(m.id);
    setRenameValue(m.title);
  };

  const commitRename = async () => {
    const id = renamingId;
    const title = renameValue.trim();
    setRenamingId(null);
    if (!id) return;
    const target = maps.find((m) => m.id === id);
    if (!target || !title || title === target.title) return;
    setMaps((prev) => prev.map((m) => (m.id === id ? { ...m, title } : m)));
    const res = await fetch(`/api/maps/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title }),
    });
    if (!res.ok) {
      setMaps((prev) => prev.map((m) => (m.id === id ? { ...m, title: target.title } : m)));
      alert("リネームに失敗しました");
    }
  };

  const startTagging = (m: MapRow) => {
    setTaggingId(m.id);
    setTagValue((m.tags ?? []).join(", "));
  };

  const commitTags = async () => {
    const id = taggingId;
    setTaggingId(null);
    if (!id) return;
    const tags = tagValue
      .split(/[,、]/)
      .map((t) => t.trim())
      .filter((t) => t.length > 0)
      .slice(0, 20);
    const target = maps.find((m) => m.id === id);
    if (!target) return;
    const prevTags = target.tags ?? [];
    setMaps((prev) => prev.map((m) => (m.id === id ? { ...m, tags } : m)));
    const res = await fetch(`/api/maps/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tags }),
    });
    if (!res.ok) {
      setMaps((prev) => prev.map((m) => (m.id === id ? { ...m, tags: prevTags } : m)));
      alert("タグ更新に失敗しました");
    }
  };

  // エクスポートした JSON ファイルをエクスプローラーで選び、新しいクラウドマップとして開く。
  const openFromFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // 同じファイルを連続で選べるようリセット
    if (!file) return;
    setBusy(true);
    try {
      const doc = await importMapFile(file);
      const title = file.name.replace(/\.(json|md|markdown)$/i, "") || "インポートしたマップ";
      const res = await fetch("/api/maps", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, doc }),
      });
      const data = await res.json();
      if (!res.ok) {
        alert(data.message || data.error || "開けませんでした");
        return;
      }
      router.push(`/editor?id=${data.id}`);
    } catch (err) {
      alert(err instanceof Error ? err.message : "ファイルを開けませんでした");
    } finally {
      setBusy(false);
    }
  };

  return (
    // ルートレイアウトが body を overflow-hidden で固定しているため、
    // このページ自身を全高スクロールコンテナにして縦スクロールを有効化する。
    <div className="h-[100dvh] overflow-y-auto">
    <div className="mx-auto max-w-5xl p-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">マイマップ</h1>
          <p className="text-sm text-gray-500">
            <span title={userEmail}>{displayName ?? userEmail}</span>
          </p>
        </div>
        <div className="flex gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,.md,.markdown,application/json,text/markdown"
            className="hidden"
            onChange={openFromFile}
          />
          {isFree && (
            <Link
              href="/pricing"
              className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm font-medium text-amber-700 hover:bg-amber-100"
              title="Pro にアップグレード"
            >
              Pro にアップグレード
            </Link>
          )}
          <button
            onClick={() => fileInputRef.current?.click()}
            disabled={busy || !importAllowed}
            className="rounded-lg border border-gray-300 px-4 py-2 text-sm hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
            title={importAllowed ? "エクスポートした JSON ファイルを開く" : "インポートはProプラン限定です"}
          >
            ファイルを開く
          </button>
          <button
            onClick={createMap}
            disabled={busy || !createAllowed}
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
            title={createAllowed ? "新しいマップを作成" : `Freeプランで作成できるマップは${me.plan.maxMaps}件までです`}
          >
            ＋ 新規マップ
          </button>
          <Link
            href="/settings"
            className="rounded-lg border border-gray-300 px-4 py-2 text-sm hover:bg-gray-50"
            title="アカウント設定"
          >
            設定
          </Link>
          <form action="/api/auth/signout" method="POST">
            <button type="submit" className="rounded-lg border border-gray-300 px-4 py-2 text-sm hover:bg-gray-50" title="ログアウト">
              ログアウト
            </button>
          </form>
        </div>
      </div>

      {/* search + sort bar */}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[240px]">
          <input
            type="search"
            placeholder="タイトルで検索…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="w-full rounded-lg border border-gray-300 bg-white py-2 pl-9 pr-3 text-sm focus:border-blue-500 focus:outline-none"
          />
          <svg className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-gray-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3-3" />
          </svg>
        </div>
        <select
          value={sortKey}
          onChange={(e) => setSortKey(e.target.value as SortKey)}
          className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
          aria-label="並び替え"
        >
          {SORT_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
      </div>

      {/* tag filter chips */}
      {allTags.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-gray-500 mr-1">タグ:</span>
          <button
            onClick={() => setActiveTag(null)}
            className={`rounded-full px-3 py-1 text-xs border ${activeTag === null ? "border-blue-500 bg-blue-50 text-blue-700" : "border-gray-200 bg-white text-gray-600 hover:bg-gray-50"}`}
          >
            すべて
          </button>
          {allTags.map((t) => (
            <button
              key={t}
              onClick={() => setActiveTag(activeTag === t ? null : t)}
              className={`rounded-full px-3 py-1 text-xs border ${activeTag === t ? "border-blue-500 bg-blue-50 text-blue-700" : "border-gray-200 bg-white text-gray-600 hover:bg-gray-50"}`}
            >
              #{t}
            </button>
          ))}
        </div>
      )}

      {filteredSorted.length === 0 ? (
        <p className="rounded-lg border border-dashed border-gray-300 p-10 text-center text-gray-400">
          {query || activeTag ? "該当するマップがありません。" : "まだマップがありません。「新規マップ」から作成しましょう。"}
        </p>
      ) : (
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filteredSorted.map((m) => (
            <li key={m.id} className="group relative rounded-lg border border-gray-200 bg-white p-3 hover:shadow">
              <a href={`/editor?id=${m.id}`} className="block">
                <div className="relative mb-3 flex h-28 items-center justify-center overflow-hidden rounded bg-gray-50">
                  {m.thumbnail_url ? (
                    // 背景画像として描画する（<img> だと Edge 等の「画像を Web 検索」ホバー
                    // ツールバーがサムネイル上に重なって表示されてしまうため）。alt="" の装飾画像。
                    <div
                      className="h-full w-full bg-contain bg-center bg-no-repeat"
                      style={{ backgroundImage: `url("${m.thumbnail_url}")` }}
                    />
                  ) : (
                    <span className="text-xs text-gray-400">サムネイル未生成</span>
                  )}
                  {m.public_token && (
                    <span
                      className="absolute left-1.5 top-1.5 inline-flex items-center gap-1 rounded-full bg-emerald-600/90 px-2 py-0.5 text-[10px] font-medium text-white"
                      title="公開リンクが有効です"
                    >
                      <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                        <circle cx="12" cy="12" r="9" />
                        <path d="M3 12h18M12 3a14 14 0 0 1 0 18" />
                      </svg>
                      公開中
                    </span>
                  )}
                </div>
              </a>
              {renamingId === m.id ? (
                <input
                  autoFocus
                  value={renameValue}
                  onChange={(e) => setRenameValue(e.target.value)}
                  onBlur={commitRename}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                    if (e.key === "Escape") setRenamingId(null);
                  }}
                  className="w-full rounded border border-blue-400 px-1 py-0.5 text-sm focus:outline-none"
                />
              ) : (
                <div
                  className="cursor-text truncate font-medium hover:bg-gray-50 rounded px-1 py-0.5"
                  title="クリックでリネーム"
                  onClick={() => startRename(m)}
                >
                  {m.title}
                </div>
              )}
              <div className="text-xs text-gray-400 px-1">{new Date(m.updated_at).toLocaleString("ja-JP")}</div>

              {/* tags */}
              <div className="px-1 mt-1">
                {taggingId === m.id ? (
                  <input
                    autoFocus
                    value={tagValue}
                    onChange={(e) => setTagValue(e.target.value)}
                    onBlur={commitTags}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                      if (e.key === "Escape") setTaggingId(null);
                    }}
                    placeholder="tag1, tag2"
                    className="w-full rounded border border-blue-400 px-1 py-0.5 text-xs focus:outline-none"
                  />
                ) : (
                  <div
                    className="flex flex-wrap gap-1 cursor-text text-xs text-gray-500 min-h-[1.25rem]"
                    title="クリックでタグ編集"
                    onClick={() => startTagging(m)}
                  >
                    {(m.tags ?? []).length === 0
                      ? <span className="text-gray-300">+ タグ</span>
                      : (m.tags ?? []).map((t) => <span key={t} className="rounded bg-gray-100 px-1.5 py-0.5">#{t}</span>)}
                  </div>
                )}
              </div>

              {/* hover actions */}
              <div className="absolute right-2 top-2 hidden gap-1 group-hover:flex">
                <button
                  onClick={() => duplicate(m.id)}
                  className="rounded bg-white px-2 py-1 text-xs text-gray-700 shadow hover:bg-gray-50"
                  title="コピー"
                >
                  コピー
                </button>
                <button
                  onClick={() => remove(m.id)}
                  className="rounded bg-white px-2 py-1 text-xs text-red-600 shadow hover:bg-red-50"
                >
                  削除
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {/* 他人から共有されたマップ（所有者でないため /p/:token で開く） */}
      {sharedMaps.length > 0 && (
        <div className="mt-10">
          <h2 className="text-lg font-bold">共有されたマップ</h2>
          <p className="mb-4 text-sm text-gray-500">他のユーザーから共有リンクで共有されたマップです。</p>
          <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {sharedMaps.map((m) => (
              <li key={m.id} className="group relative rounded-lg border border-gray-200 bg-white p-3 hover:shadow">
                <a href={`/p/${m.public_token}`} className="block">
                  <div className="relative mb-3 flex h-28 items-center justify-center overflow-hidden rounded bg-gray-50">
                    {m.thumbnail_url ? (
                      <div
                        className="h-full w-full bg-contain bg-center bg-no-repeat"
                        style={{ backgroundImage: `url("${m.thumbnail_url}")` }}
                      />
                    ) : (
                      <span className="text-xs text-gray-400">サムネイル未生成</span>
                    )}
                    <span className="absolute left-1.5 top-1.5 inline-flex items-center rounded-full bg-sky-600/90 px-2 py-0.5 text-[10px] font-medium text-white">
                      {m.public_can_edit ? "編集可" : "閲覧のみ"}
                    </span>
                  </div>
                  <div className="truncate px-1 font-medium">{m.title}</div>
                  <div className="px-1 text-xs text-gray-400">{new Date(m.updated_at).toLocaleString("ja-JP")}</div>
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
    </div>
  );
}
