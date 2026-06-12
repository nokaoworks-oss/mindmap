"use client";

import { useEffect, useState } from "react";
import ReadOnlyMapView from "./ReadOnlyMapView";
import type { MindDoc } from "@/lib/editor/types";

interface Version {
  id: string;
  title: string | null;
  created_at: string;
}

interface Props {
  mapId: string;
  open: boolean;
  onClose: () => void;
  onRestored?: () => void;
}

// バージョン履歴の一覧 + プレビュー + 復元ダイアログ。
// 復元すると現在の内容も自動でスナップショット化されるので、誤って戻しても再復元できる。
export default function VersionDialog({ mapId, open, onClose, onRestored }: Props) {
  const [versions, setVersions] = useState<Version[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [preview, setPreview] = useState<MindDoc | null>(null);
  const [restoring, setRestoring] = useState(false);

  useEffect(() => {
    if (!open) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset state on open
    setLoading(true);
    setError(null);
    setSelected(null);
    setPreview(null);
    fetch(`/api/maps/${mapId}/versions`)
      .then((r) => r.json())
      .then((d) => {
        if (d.error) throw new Error(d.error);
        setVersions(d.versions ?? []);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "読み込み失敗"))
      .finally(() => setLoading(false));
  }, [open, mapId]);

  useEffect(() => {
    if (!selected) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- clear preview when nothing selected
      setPreview(null);
      return;
    }
    fetch(`/api/maps/${mapId}/versions/${selected}`)
      .then((r) => r.json())
      .then((d) => setPreview(d.version?.doc ?? null))
      .catch(() => setPreview(null));
  }, [selected, mapId]);

  const restore = async () => {
    if (!selected || !confirm("このバージョンに戻しますか？現在の状態は履歴に残ります。")) return;
    setRestoring(true);
    try {
      const r = await fetch(`/api/maps/${mapId}/versions/${selected}`, { method: "POST" });
      if (!r.ok) throw new Error("失敗しました");
      onRestored?.();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "エラー");
    } finally {
      setRestoring(false);
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30" onClick={onClose}>
      <div
        className="flex h-[80vh] w-[90vw] max-w-5xl flex-col rounded-xl bg-white p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-bold">バージョン履歴</h2>
          <button onClick={onClose} className="text-sm text-gray-500 hover:underline">閉じる</button>
        </div>
        {error && <p className="mb-2 text-sm text-red-600">{error}</p>}
        <div className="flex min-h-0 flex-1 gap-4">
          {/* version list */}
          <div className="w-64 shrink-0 overflow-y-auto rounded border border-gray-200">
            {loading ? (
              <p className="p-4 text-sm text-gray-500">読み込み中…</p>
            ) : versions.length === 0 ? (
              <p className="p-4 text-sm text-gray-500">履歴がまだありません。マップを編集すると自動でスナップショットが作成されます（20分間隔）。</p>
            ) : (
              <ul className="divide-y divide-gray-100">
                {versions.map((v) => (
                  <li key={v.id}>
                    <button
                      onClick={() => setSelected(v.id)}
                      className={`block w-full px-3 py-2 text-left text-sm hover:bg-gray-50 ${selected === v.id ? "bg-blue-50" : ""}`}
                    >
                      <div className="font-medium">{new Date(v.created_at).toLocaleString("ja-JP")}</div>
                      <div className="truncate text-xs text-gray-500">{v.title ?? "（無題）"}</div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          {/* preview pane */}
          <div className="flex min-w-0 flex-1 flex-col rounded border border-gray-200">
            <div className="flex-1 overflow-hidden">
              {preview ? (
                <ReadOnlyMapView doc={preview} />
              ) : (
                <div className="flex h-full items-center justify-center text-sm text-gray-400">
                  {selected ? "読み込み中…" : "左のバージョンを選択するとプレビュー表示されます。"}
                </div>
              )}
            </div>
            <div className="flex justify-end border-t border-gray-200 p-3">
              <button
                onClick={restore}
                disabled={!selected || restoring}
                className="rounded bg-blue-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {restoring ? "復元中…" : "このバージョンに戻す"}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
