"use client";

import { useEffect, useState } from "react";

interface Comment {
  id: string;
  node_id: string;
  author_id: string;
  body: string;
  created_at: string;
}

// Inline list + composer for comments on a single node. Shown inside the StylePanel
// when a node is selected and the user has a cloud-backed map (mapId).
export default function CommentsBox({ mapId, nodeId }: { mapId: string; nodeId: string }) {
  const [comments, setComments] = useState<Comment[]>([]);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset state when node changes
    setError(null);
    setComments([]);
    fetch(`/api/maps/${mapId}/comments?node=${encodeURIComponent(nodeId)}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(r)))
      .then((d) => setComments(d.comments ?? []))
      .catch(() => setError("読み込み失敗"));
  }, [mapId, nodeId]);

  const submit = async () => {
    const text = body.trim();
    if (!text) return;
    setBusy(true);
    setError(null);
    try {
      const r = await fetch(`/api/maps/${mapId}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ node_id: nodeId, body: text }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "失敗");
      setComments((prev) => [...prev, d.comment]);
      setBody("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "エラー");
    } finally {
      setBusy(false);
    }
  };

  const remove = async (cid: string) => {
    if (!confirm("コメントを削除しますか？")) return;
    const r = await fetch(`/api/maps/${mapId}/comments/${cid}`, { method: "DELETE" });
    if (r.ok) setComments((prev) => prev.filter((c) => c.id !== cid));
  };

  return (
    <div className="mt-4 border-t border-gray-200 pt-3">
      <div className="mb-1 text-sm font-semibold text-gray-700">コメント</div>
      {error && <p className="mb-2 text-xs text-red-600">{error}</p>}
      <ul className="mb-2 space-y-2 max-h-48 overflow-y-auto">
        {comments.length === 0 && <li className="text-xs text-gray-400">まだコメントはありません。</li>}
        {comments.map((c) => (
          <li key={c.id} className="group rounded bg-gray-50 p-2 text-xs">
            <div className="mb-0.5 flex items-center justify-between">
              <span className="text-gray-400">{new Date(c.created_at).toLocaleString("ja-JP")}</span>
              <button
                onClick={() => remove(c.id)}
                className="hidden text-red-500 hover:underline group-hover:block"
              >
                削除
              </button>
            </div>
            <div className="whitespace-pre-wrap text-gray-800">{c.body}</div>
          </li>
        ))}
      </ul>
      <textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        rows={2}
        placeholder="コメントを書く…"
        className="w-full resize-none rounded border border-gray-300 px-2 py-1 text-xs focus:border-blue-500 focus:outline-none"
      />
      <div className="mt-1 flex justify-end">
        <button
          onClick={submit}
          disabled={busy || !body.trim()}
          className="rounded bg-blue-600 px-3 py-1 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
        >
          {busy ? "送信中…" : "送信"}
        </button>
      </div>
    </div>
  );
}
