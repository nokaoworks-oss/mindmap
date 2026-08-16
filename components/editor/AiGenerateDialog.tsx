"use client";

import { useState } from "react";
import { useMapStore, type GeneratedItem } from "@/lib/store/mapStore";
// 定数のみのモジュールなのでクライアントから import してよい（サーバー専用の依存は無い）。
import { MAX_REFERENCE_CHARS } from "@/lib/ai/budget";

type Tree = {
  root: string;
  children: GeneratedItem[];
};

// AI でマップの枝を生成するダイアログ。
// 生成に成功したら即座に選択ノードの下へ追加してダイアログを閉じる（確認は挟まない）。
// 追加のみ・1回の履歴なので、気に入らなければ Ctrl+Z で生成前に戻せる。
export default function AiGenerateDialog({ onClose }: { onClose: () => void }) {
  const selectedIds = useMapStore((s) => s.selectedIds);
  const doc = useMapStore((s) => s.doc);
  const addGeneratedChildren = useMapStore((s) => s.addGeneratedChildren);

  const [theme, setTheme] = useState("");
  const [reference, setReference] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [extracting, setExtracting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // 添付ファイルからテキストを取り出して参考資料欄に入れる。
  // 抽出結果をそのまま送るのではなく欄に流し込むのは、利用者が中身を確認・修正できるようにするため。
  async function onPickFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ""; // 同じファイルを選び直せるようにする
    if (!file) return;
    setExtracting(true);
    setError(null);
    setNotice(null);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/ai/extract", { method: "POST", body: form });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(
          res.status === 401
            ? "AI機能を使うにはログインが必要です。"
            : (data.message ?? "ファイルを読み取れませんでした。")
        );
        return;
      }
      setReference(data.text as string);
      setNotice(
        data.truncated
          ? `「${file.name}」を読み込みました。${data.originalChars}文字のうち先頭${data.chars}文字のみ使用します。必要な箇所が含まれているか確認してください。`
          : `「${file.name}」を読み込みました（${data.chars}文字）。`
      );
    } catch {
      setError("ファイルの送信に失敗しました。");
    } finally {
      setExtracting(false);
    }
  }

  // 追加先は選択ノード。未選択ならマップのルート。
  const targetId = selectedIds[0] ?? doc.root.id;

  const refTooLong = reference.length > MAX_REFERENCE_CHARS;

  async function generate() {
    if (busy || !theme.trim() || refTooLong) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/ai/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ theme, reference }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        // 401 はサーバーが message を返さない共通形式なので、ここで文言を補う。
        setError(
          res.status === 401
            ? "AI機能を使うにはログインが必要です。"
            : (data.message ?? "生成に失敗しました。")
        );
        return;
      }
      // 成功したら即反映して閉じる。
      const tree = data.tree as Tree;
      addGeneratedChildren(targetId, tree.children);
      onClose();
    } catch {
      setError("通信に失敗しました。接続を確認してください。");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4" onClick={busy ? undefined : onClose}>
      <div
        className="w-full max-w-lg rounded-lg bg-white p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="text-base font-semibold text-gray-800">AIでマップを作成</h2>
        <p className="mt-1 text-xs text-gray-500">
          現在選択しているノードから、新しくノードを生成します。
        </p>

        <textarea
          value={theme}
          onChange={(e) => setTheme(e.target.value)}
          maxLength={400}
          rows={2}
          autoFocus
          disabled={busy}
          placeholder="例: 新規事業の立ち上げ計画"
          className="mt-3 w-full resize-none rounded border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none disabled:bg-gray-50 disabled:text-gray-400"
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) generate();
          }}
        />

        <div className="mt-3">
          <div className="flex items-baseline justify-between">
            <label className="text-xs font-medium text-gray-600">参考資料（任意）</label>
            <span
              className={`text-[11px] ${reference.length > MAX_REFERENCE_CHARS ? "text-red-600" : "text-gray-400"}`}
            >
              {reference.length} / {MAX_REFERENCE_CHARS}
            </span>
          </div>
          <p className="mt-0.5 text-[11px] text-gray-400">
            法令・ガイドライン・社内資料の本文を貼ると、固有名詞や数値をその内容に基づいて書きます。
            貼らない場合は一般的な説明のみになります。
          </p>

          <label className="mt-1.5 inline-flex cursor-pointer items-center gap-1.5 rounded border border-gray-300 px-2.5 py-1 text-[11px] text-gray-700 hover:bg-gray-50">
            <input
              type="file"
              className="hidden"
              disabled={busy || extracting}
              accept=".pdf,.docx,.doc,.xlsx,.xls,.pptx,.odt,.ods,.csv,.html,.htm,.xml,.txt,.md,.json"
              onChange={onPickFile}
            />
            {extracting ? <Spinner /> : <span>📎</span>}
            {extracting ? "読み込み中…" : "ファイルから読み込む"}
          </label>
          <span className="ml-2 text-[11px] text-gray-400">PDF / Word / Excel / PowerPoint / テキスト</span>

          <textarea
            value={reference}
            onChange={(e) => setReference(e.target.value)}
            rows={4}
            disabled={busy}
            placeholder="例: ガイドラインの該当箇所や条文を貼り付け"
            className="mt-1 w-full resize-y rounded border border-gray-300 px-3 py-2 text-xs focus:border-blue-500 focus:outline-none disabled:bg-gray-50 disabled:text-gray-400"
          />

          {notice && <p className="mt-1 text-[11px] text-blue-700">{notice}</p>}
        </div>

        {busy && (
          <div className="mt-3 flex items-center gap-2 text-sm text-gray-600">
            <Spinner />
            <span>AIがマップを生成しています… (20秒ほどかかる場合があります)</span>
          </div>
        )}

        {error && !busy && (
          <p className="mt-2 rounded bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>
        )}

        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="rounded px-3 py-1.5 text-sm text-gray-600 hover:bg-gray-100 disabled:opacity-40"
          >
            キャンセル
          </button>
          <button
            type="button"
            onClick={generate}
            disabled={busy || !theme.trim() || refTooLong}
            className="rounded bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-40"
          >
            {busy ? "生成中…" : "生成"}
          </button>
        </div>
      </div>
    </div>
  );
}

// 処理中を示す回転スピナー（ステータス行に1つだけ出す）。
function Spinner() {
  return (
    <svg className="h-4 w-4 animate-spin text-blue-600" viewBox="0 0 24 24" fill="none">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-90" fill="currentColor" d="M4 12a8 8 0 0 1 8-8V0C5.4 0 0 5.4 0 12h4z" />
    </svg>
  );
}
