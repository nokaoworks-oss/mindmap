"use client";

import { useEffect, useState } from "react";
import { useMapStore } from "@/lib/store/mapStore";
import type { MindDoc, MindNode, NodeStyle } from "@/lib/editor/types";
import { docRoots } from "@/lib/editor/types";
import { getTheme } from "@/lib/editor/themes";
import CommentsBox from "./CommentsBox";

const ICONS = [
  "⭐", "✅", "❗", "💡", "🔥", "📌", "❤️", "⚠️", "🎯", "📝", "🚀", "🔖",
  "1️⃣", "2️⃣", "3️⃣", "4️⃣", "5️⃣", "6️⃣", "7️⃣", "8️⃣", "9️⃣", "🔟",
];
const SHAPES: { value: NonNullable<NodeStyle["shape"]>; label: string }[] = [
  { value: "rounded", label: "角丸" },
  { value: "rect", label: "四角" },
  { value: "pill", label: "丸型" },
  { value: "underline", label: "下線" },
];
const PALETTE = ["#6366f1", "#16a34a", "#ea580c", "#db2777", "#0891b2", "#9333ea", "#dc2626", "#64748b"];

function findNode(node: MindNode, id: string): MindNode | null {
  if (node.id === id) return node;
  for (const c of node.children) {
    const r = findNode(c, id);
    if (r) return r;
  }
  return null;
}

function findInDoc(doc: MindDoc, id: string): MindNode | null {
  for (const root of docRoots(doc)) {
    const r = findNode(root, id);
    if (r) return r;
  }
  return null;
}

function BoundaryEditor({ id }: { id: string }) {
  const doc = useMapStore((s) => s.doc);
  const updateBoundary = useMapStore((s) => s.updateBoundary);
  const removeBoundary = useMapStore((s) => s.removeBoundary);
  const boundary = doc.boundaries?.find((b) => b.id === id);
  if (!boundary) return <aside className="w-64 shrink-0 border-l border-black/10" />;

  return (
    <aside className="w-64 shrink-0 border-l border-black/10 p-4">
      <h3 className="mb-3 text-sm font-semibold text-gray-700">枠線 (Boundary)</h3>
      <label className="mb-1 block text-sm text-gray-600">ラベル</label>
      <input
        value={boundary.label ?? ""}
        placeholder="例: 第1章"
        onChange={(e) => updateBoundary(id, { label: e.target.value })}
        className="mb-3 w-full rounded border border-gray-300 px-2 py-1 text-sm focus:border-blue-500 focus:outline-none"
      />
      <div className="mb-1 text-sm text-gray-600">色</div>
      <div className="mb-4 flex flex-wrap gap-1">
        {PALETTE.map((c) => (
          <button
            key={c}
            onClick={() => updateBoundary(id, { color: c })}
            className={`h-7 w-7 rounded-full border-2 ${boundary.color === c ? "border-gray-800" : "border-transparent"}`}
            style={{ background: c }}
          />
        ))}
      </div>
      <button onClick={() => removeBoundary(id)} className="w-full rounded border border-red-200 py-1.5 text-sm text-red-600 hover:bg-red-50">
        枠線を削除
      </button>
    </aside>
  );
}

function RelationEditor({ id }: { id: string }) {
  const doc = useMapStore((s) => s.doc);
  const updateRelation = useMapStore((s) => s.updateRelation);
  const removeRelation = useMapStore((s) => s.removeRelation);
  const rel = doc.relations?.find((r) => r.id === id);
  if (!rel) return <aside className="w-64 shrink-0 border-l border-black/10" />;
  return (
    <aside className="w-64 shrink-0 border-l border-black/10 p-4">
      <h3 className="mb-3 text-sm font-semibold text-gray-700">関連線</h3>
      <label className="mb-1 block text-sm text-gray-600">ラベル</label>
      <input
        value={rel.label ?? ""}
        placeholder="例: 影響する"
        onChange={(e) => updateRelation(id, { label: e.target.value })}
        className="mb-3 w-full rounded border border-gray-300 px-2 py-1 text-sm focus:border-blue-500 focus:outline-none"
      />
      <div className="mb-1 text-sm text-gray-600">色</div>
      <div className="mb-3 flex flex-wrap gap-1">
        {PALETTE.map((c) => (
          <button key={c} onClick={() => updateRelation(id, { color: c })} className={`h-7 w-7 rounded-full border-2 ${rel.color === c ? "border-gray-800" : "border-transparent"}`} style={{ background: c }} />
        ))}
      </div>
      <div className="mb-1 text-sm text-gray-600">線の種類</div>
      <div className="mb-3 flex gap-2">
        <button
          onClick={() => updateRelation(id, { dashed: false })}
          className={`flex-1 rounded border py-1.5 text-sm ${rel.dashed === false ? "border-blue-500 bg-blue-50 text-blue-700" : "border-gray-200"}`}
        >
          ── 実線
        </button>
        <button
          onClick={() => updateRelation(id, { dashed: true })}
          className={`flex-1 rounded border py-1.5 text-sm ${rel.dashed !== false ? "border-blue-500 bg-blue-50 text-blue-700" : "border-gray-200"}`}
        >
          ┄ 点線
        </button>
      </div>
      <p className="mb-3 text-xs text-gray-400">線を選択するとハンドル（○）が出ます。ドラッグで角度を調整できます。</p>
      <button onClick={() => removeRelation(id)} className="w-full rounded border border-red-200 py-1.5 text-sm text-red-600 hover:bg-red-50">
        関連線を削除
      </button>
    </aside>
  );
}

function SummaryEditor({ id }: { id: string }) {
  const doc = useMapStore((s) => s.doc);
  const updateSummary = useMapStore((s) => s.updateSummary);
  const removeSummary = useMapStore((s) => s.removeSummary);
  const s = doc.summaries?.find((x) => x.id === id);
  if (!s) return <aside className="w-64 shrink-0 border-l border-black/10" />;
  return (
    <aside className="w-64 shrink-0 border-l border-black/10 p-4">
      <h3 className="mb-3 text-sm font-semibold text-gray-700">要約</h3>
      <label className="mb-1 block text-sm text-gray-600">ラベル</label>
      <input
        value={s.label ?? ""}
        placeholder="例: まとめ"
        onChange={(e) => updateSummary(id, { label: e.target.value })}
        className="mb-3 w-full rounded border border-gray-300 px-2 py-1 text-sm focus:border-blue-500 focus:outline-none"
      />
      <div className="mb-1 text-sm text-gray-600">色</div>
      <div className="mb-4 flex flex-wrap gap-1">
        {PALETTE.map((c) => (
          <button key={c} onClick={() => updateSummary(id, { color: c })} className={`h-7 w-7 rounded-full border-2 ${s.color === c ? "border-gray-800" : "border-transparent"}`} style={{ background: c }} />
        ))}
      </div>
      <button onClick={() => removeSummary(id)} className="w-full rounded border border-red-200 py-1.5 text-sm text-red-600 hover:bg-red-50">
        要約を削除
      </button>
    </aside>
  );
}

function CalloutEditor({ id }: { id: string }) {
  const doc = useMapStore((s) => s.doc);
  const updateCallout = useMapStore((s) => s.updateCallout);
  const removeCallout = useMapStore((s) => s.removeCallout);
  const c = doc.callouts?.find((x) => x.id === id);
  if (!c) return <aside className="w-64 shrink-0 border-l border-black/10" />;
  const fs = c.fontSize ?? 14;
  return (
    <aside className="w-64 shrink-0 border-l border-black/10 p-4">
      <h3 className="mb-3 text-sm font-semibold text-gray-700">吹き出し</h3>
      <label className="mb-1 block text-sm text-gray-600">テキスト</label>
      <textarea
        value={c.text}
        onChange={(e) => updateCallout(id, { text: e.target.value })}
        rows={3}
        className="mb-3 w-full resize-none rounded border border-gray-300 px-2 py-1 text-sm focus:border-blue-500 focus:outline-none"
      />
      <div className="mb-1 text-sm text-gray-600">背景色</div>
      <div className="mb-3 flex flex-wrap gap-1">
        {["#fef9c3", "#fee2e2", "#dbeafe", "#dcfce7", "#f3e8ff", "#ffffff"].map((col) => (
          <button key={col} onClick={() => updateCallout(id, { background: col })} className={`h-7 w-7 rounded-full border-2 ${c.background === col ? "border-gray-800" : "border-gray-200"}`} style={{ background: col }} />
        ))}
      </div>
      <div className="mb-1 text-sm text-gray-600">枠線色</div>
      <div className="mb-3 flex flex-wrap gap-1">
        {PALETTE.map((col) => (
          <button key={col} onClick={() => updateCallout(id, { color: col })} className={`h-7 w-7 rounded-full border-2 ${c.color === col ? "border-gray-800" : "border-transparent"}`} style={{ background: col }} />
        ))}
      </div>
      <div className="mb-3 flex items-center justify-between gap-2">
        <span className="text-sm text-gray-600">文字サイズ</span>
        <input type="range" min={10} max={28} value={fs} onChange={(e) => updateCallout(id, { fontSize: Number(e.target.value) })} className="w-28" />
        <span className="w-6 text-right text-xs text-gray-500">{fs}</span>
      </div>
      <p className="mb-3 text-xs text-gray-400">本体ドラッグで移動、四隅でサイズ変更、しっぽの先端ハンドルで吹き出し元を変更できます。</p>
      <button onClick={() => removeCallout(id)} className="w-full rounded border border-red-200 py-1.5 text-sm text-red-600 hover:bg-red-50">
        吹き出しを削除
      </button>
    </aside>
  );
}

// 色を「ピッカー」と「hex 値テキスト」の両方で設定できる行。
// テキスト入力は途中の値 (#ff など) を打てるようローカル state を持ち、正しい hex のときだけ反映する。
function ColorField({ label, value, onChange, title }: { label: string; value: string; onChange: (v: string) => void; title?: string }) {
  const [text, setText] = useState(value);
  // 外部 (選択ノード変更・ピッカー操作) の値に追従
  useEffect(() => setText(value), [value]);
  const handleText = (v: string) => {
    setText(v);
    if (/^#[0-9a-fA-F]{6}$/.test(v) || /^#[0-9a-fA-F]{3}$/.test(v)) onChange(v);
  };
  return (
    <div className="flex items-center justify-between gap-2 py-1.5">
      <span className="text-sm text-gray-600">{label}</span>
      <div className="flex items-center gap-1">
        <input
          type="text"
          value={text}
          onChange={(e) => handleText(e.target.value)}
          onBlur={() => setText(value)}
          placeholder="#ffffff"
          className="w-20 rounded border border-gray-200 px-1.5 py-1 font-mono text-xs uppercase focus:border-blue-500 focus:outline-none"
        />
        <input type="color" value={value} onChange={(e) => onChange(e.target.value)} title={title} className="h-7 w-10 cursor-pointer rounded border" />
      </div>
    </div>
  );
}

export default function StylePanel() {
  const selectedIds = useMapStore((s) => s.selectedIds);
  const boundarySelectedId = useMapStore((s) => s.boundarySelectedId);
  const relationSelectedId = useMapStore((s) => s.relationSelectedId);
  const summarySelectedId = useMapStore((s) => s.summarySelectedId);
  const calloutSelectedId = useMapStore((s) => s.calloutSelectedId);
  const doc = useMapStore((s) => s.doc);
  const setNodeStyle = useMapStore((s) => s.setNodeStyle);
  const clearNodeStyle = useMapStore((s) => s.clearNodeStyle);
  const setIcon = useMapStore((s) => s.setIcon);
  const prependIcon = useMapStore((s) => s.prependIcon);
  const toggleCheckbox = useMapStore((s) => s.toggleCheckbox);
  const setNodeImage = useMapStore((s) => s.setNodeImage);

  const onPickImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const src = String(reader.result);
      const im = new Image();
      im.onload = () => selectedIds.forEach((id) => setNodeImage(id, { src, w: im.naturalWidth, h: im.naturalHeight }));
      im.src = src;
    };
    reader.readAsDataURL(file);
  };

  if (boundarySelectedId) return <BoundaryEditor id={boundarySelectedId} />;
  if (relationSelectedId) return <RelationEditor id={relationSelectedId} />;
  if (summarySelectedId) return <SummaryEditor id={summarySelectedId} />;
  if (calloutSelectedId) return <CalloutEditor id={calloutSelectedId} />;

  if (!selectedIds.length) {
    return (
      <aside className="w-64 shrink-0 border-l border-black/10 p-4 text-sm text-gray-400">
        ノードを選択するとスタイルを編集できます。複数選択して「枠で囲む」も可能です。
      </aside>
    );
  }

  // display values come from the first selected node; edits apply to all selected.
  const node = findInDoc(doc, selectedIds[0]);
  if (!node) return <aside className="w-64 shrink-0 border-l border-black/10" />;

  const apply = (style: NodeStyle) => selectedIds.forEach((id) => setNodeStyle(id, style));
  const theme = getTheme(doc.theme);
  const isRoot = doc.root.id === node.id;
  const base = isRoot ? theme.rootStyle : theme.nodeStyle;
  const st = node.style ?? {};
  const bg = st.background ?? base.background ?? "#ffffff";
  const color = st.color ?? base.color ?? "#1f2937";
  const lineColor = st.lineColor ?? theme.linkColor ?? "#9ca3af";
  const fontSize = st.fontSize ?? base.fontSize ?? 15;
  const shape = st.shape ?? base.shape ?? "rounded";

  const row = "flex items-center justify-between gap-2 py-1.5";

  return (
    <aside className="w-64 shrink-0 overflow-y-auto border-l border-black/10 p-4">
      <h3 className="mb-3 text-sm font-semibold text-gray-700">
        スタイル{selectedIds.length > 1 ? ` (${selectedIds.length}件)` : ""}
      </h3>

      <ColorField label="背景色" value={bg} onChange={(v) => apply({ background: v })} />
      <ColorField label="文字色" value={color} onChange={(v) => apply({ color: v })} />
      <ColorField label="線の色" value={lineColor} onChange={(v) => apply({ lineColor: v })} title="このノードに入る線の色" />
      <div className={row}>
        <span className="text-sm text-gray-600">文字サイズ</span>
        <div className="flex items-center gap-2">
          <input type="range" min={11} max={28} value={Math.min(28, Math.max(11, fontSize))} onChange={(e) => apply({ fontSize: Number(e.target.value) })} className="w-20" />
          <input
            type="number"
            min={8}
            max={96}
            value={fontSize}
            onChange={(e) => {
              const v = Number(e.target.value);
              if (Number.isFinite(v) && v >= 8 && v <= 96) apply({ fontSize: v });
            }}
            className="w-14 rounded border border-gray-200 px-1.5 py-1 text-xs focus:border-blue-500 focus:outline-none"
          />
        </div>
      </div>
      <div className={row}>
        <span className="text-sm text-gray-600">形状</span>
        <select value={shape} onChange={(e) => apply({ shape: e.target.value as NodeStyle["shape"] })} className="rounded border border-gray-200 px-2 py-1 text-sm">
          {SHAPES.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
      </div>

      <div className="mt-3">
        <div className="mb-1 text-sm text-gray-600">チェックボックス</div>
        <button
          onClick={() => selectedIds.forEach((id) => toggleCheckbox(id))}
          className={`flex w-full items-center justify-center gap-2 rounded border py-1.5 text-sm hover:bg-gray-50 ${
            node.checkbox !== undefined ? "border-green-500 bg-green-50 text-green-700" : "border-gray-200 text-gray-700"
          }`}
        >
          {node.checkbox !== undefined ? "☑ チェックボックスを外す" : "☐ チェックボックスを追加"}
        </button>
        <p className="mt-1 text-xs text-gray-400">ノード上の□をクリックでチェックの ON/OFF。</p>
      </div>

      <div className="mt-3">
        <div className="mb-1 text-sm text-gray-600">アイコン（テキスト先頭に挿入）</div>
        <div className="flex flex-wrap gap-1">
          {ICONS.map((ic) => (
            <button
              key={ic}
              onClick={() => selectedIds.forEach((id) => prependIcon(id, ic))}
              className="flex h-8 w-8 items-center justify-center rounded border border-gray-200 text-lg hover:bg-gray-50"
              title="クリックでテキストの先頭にアイコンを挿入"
            >
              {ic}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-3">
        <div className="mb-1 text-sm text-gray-600">画像</div>
        <div className="flex gap-2">
          <label className="flex-1 cursor-pointer rounded border border-gray-200 py-1.5 text-center text-sm hover:bg-gray-50">
            画像を挿入
            <input type="file" accept="image/*" className="hidden" onChange={onPickImage} />
          </label>
          {node.image && (
            <button onClick={() => selectedIds.forEach((id) => setNodeImage(id, undefined))} className="rounded border border-red-200 px-2 py-1.5 text-sm text-red-600 hover:bg-red-50">
              削除
            </button>
          )}
        </div>
        <p className="mt-1 text-xs text-gray-400">クリップボードの画像はノード選択中に貼り付けでも挿入できます。</p>
      </div>

      <button
        onClick={() => selectedIds.forEach((id) => { clearNodeStyle(id); setIcon(id, undefined); })}
        className="mt-4 w-full rounded border border-gray-200 py-1.5 text-sm text-gray-600 hover:bg-gray-50"
      >
        スタイルをリセット
      </button>

      {/* Comments are only available on cloud-backed maps (need a stable id + auth). */}
      <CommentsBoxIfCloud nodeId={node.id} />
    </aside>
  );
}

// Renders <CommentsBox> only when the current map is cloud-backed; otherwise it stays empty.
function CommentsBoxIfCloud({ nodeId }: { nodeId: string }) {
  const cloudMapId = useMapStore((s) => s.cloudMapId);
  if (!cloudMapId) return null;
  return <CommentsBox mapId={cloudMapId} nodeId={nodeId} />;
}
