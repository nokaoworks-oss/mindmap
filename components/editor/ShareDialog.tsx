"use client";

import { useEffect, useState } from "react";

interface Props {
  mapId: string;
  open: boolean;
  onClose: () => void;
}

// 公開リンクの発行・確認・取消ダイアログ。owner 専用 API を叩く。
export default function ShareDialog({ mapId, open, onClose }: Props) {
  const [token, setToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // load current token state on open
  useEffect(() => {
    if (!open) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset state on open
    setError(null);
    setCopied(false);
    setBusy(true);
    // The simplest way to know "is this shared" is to call /api/me path...
    // but we don't have a GET on /api/maps/[id]/share. Instead we fetch the map row
    // through the existing GET that returns title/doc — extend it later if needed.
    fetch(`/api/maps/${mapId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        setToken(d?.map?.public_token ?? null);
      })
      .catch(() => setError("読み込みに失敗しました"))
      .finally(() => setBusy(false));
  }, [open, mapId]);

  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await fetch(`/api/maps/${mapId}/share`, { method: "POST" });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "失敗しました");
      setToken(d.token);
    } catch (e) {
      setError(e instanceof Error ? e.message : "エラー");
    } finally {
      setBusy(false);
    }
  };

  const revoke = async () => {
    if (!confirm("公開リンクを取り消すと、現在のリンクは無効になります。よろしいですか？")) return;
    setBusy(true);
    setError(null);
    try {
      const r = await fetch(`/api/maps/${mapId}/share`, { method: "DELETE" });
      if (!r.ok) throw new Error("失敗しました");
      setToken(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "エラー");
    } finally {
      setBusy(false);
    }
  };

  if (!open) return null;
  const url = token ? `${window.location.origin}/p/${token}` : "";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30" onClick={onClose}>
      <div className="w-[420px] rounded-xl bg-white p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <h2 className="mb-1 text-lg font-bold">マップを共有</h2>
        <p className="mb-4 text-xs text-gray-500">公開リンクを知っている人なら誰でも閲覧できます（編集はできません）。</p>
        {error && <p className="mb-3 text-sm text-red-600">{error}</p>}
        {token ? (
          <>
            <div className="mb-3 flex items-center gap-2">
              <input readOnly value={url} className="flex-1 rounded border border-gray-300 bg-gray-50 px-2 py-1.5 text-sm" />
              <button
                onClick={async () => {
                  await navigator.clipboard.writeText(url);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                }}
                className="rounded bg-blue-600 px-3 py-1.5 text-sm text-white hover:bg-blue-700"
              >
                {copied ? "✓" : "コピー"}
              </button>
            </div>
            <div className="flex justify-between">
              <button onClick={revoke} disabled={busy} className="text-sm text-red-600 hover:underline">
                公開を取り消す
              </button>
              <button onClick={onClose} className="text-sm text-gray-600 hover:underline">
                閉じる
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="mb-4 text-sm text-gray-600">このマップはまだ非公開です。</p>
            <div className="flex justify-end gap-2">
              <button onClick={onClose} className="rounded border border-gray-300 px-3 py-1.5 text-sm hover:bg-gray-50">
                キャンセル
              </button>
              <button onClick={create} disabled={busy} className="rounded bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">
                {busy ? "発行中…" : "公開リンクを発行"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
