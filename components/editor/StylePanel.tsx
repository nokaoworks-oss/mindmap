"use client";

import { useEffect, useState } from "react";
import { useMapStore } from "@/lib/store/mapStore";
import { getRuns } from "@/lib/editor/runs";
import ColorPicker from "./ColorPicker";
import type { MindDoc, MindNode, NodeStyle } from "@/lib/editor/types";
import { docRoots } from "@/lib/editor/types";
import { getTheme } from "@/lib/editor/themes";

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

// テンプレ色（1 行 10 色）。
const COLOR_PRESETS = [
  "#e5e7eb", "#374151", "#bbf7d0", "#c4b5fd", "#a7f3d0", "#fde68a", "#fed7aa", "#fecaca", "#fbcfe8", "#bae6fd",
];

// 色を「ピッカー」「hex 値テキスト」「プリセットスウォッチ」で設定できる。
function ColorField({ label, value, onChange, title }: { label: string; value: string; onChange: (v: string) => void; title?: string }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const handleText = (v: string) => {
    setText(v);
    if (/^#[0-9a-fA-F]{6}$/.test(v) || /^#[0-9a-fA-F]{3}$/.test(v)) onChange(v);
  };
  return (
    <div className="py-1.5">
      <div className="flex items-center justify-between gap-2">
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
      <div className="mt-1 grid grid-cols-10 gap-0.5">
        {COLOR_PRESETS.map((c) => (
          <button
            key={c}
            onClick={() => onChange(c)}
            title={c}
            className={`h-4 w-full rounded-sm border ${value.toLowerCase() === c ? "border-blue-500 ring-1 ring-blue-300" : "border-gray-200"}`}
            style={{ background: c }}
          />
        ))}
      </div>
    </div>
  );
}

// グループ見出し: ラベルの右に区切り線を伸ばす（例: テキスト————————）
function GroupHeader({ children }: { children: React.ReactNode }) {
  return (
    <div className="mb-1 mt-4 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-gray-400">
      <span className="whitespace-nowrap">{children}</span>
      <span className="h-px flex-1 bg-gray-200" />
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
  const setNodeUrl = useMapStore((s) => s.setNodeUrl);
  const editingId = useMapStore((s) => s.editingId);
  const editingSel = useMapStore((s) => s.editingSel);
  const applyRunStyle = useMapStore((s) => s.applyRunStyle);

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

  const row = "flex items-center justify-between gap-2 py-1";

  const sel = editingId && editingSel ? editingSel : null;
  const runValAt = (k: "bold" | "italic" | "underline" | "strike"): boolean => {
    if (!editingId || !sel) return false;
    const en = findInDoc(doc, editingId);
    if (!en) return false;
    const runs = getRuns(en);
    let pos = 0;
    for (const r of runs) { if (sel.start < pos + r.text.length) return !!r[k]; pos += r.text.length; }
    return false;
  };
  const BTN = [
    { key: "B", k: "bold" as const, cls: "font-bold", nodeActive: (st.fontWeight ?? 400) >= 600, nodeApply: () => apply({ fontWeight: (st.fontWeight ?? 400) >= 600 ? 400 : 700 }) },
    { key: "I", k: "italic" as const, cls: "italic", nodeActive: !!st.italic, nodeApply: () => apply({ italic: !st.italic }) },
    { key: "U", k: "underline" as const, cls: "underline", nodeActive: !!st.underline, nodeApply: () => apply({ underline: !st.underline }) },
    { key: "S", k: "strike" as const, cls: "line-through", nodeActive: !!st.strike, nodeApply: () => apply({ strike: !st.strike }) },
  ];

  return (
    <aside className="w-64 shrink-0 overflow-y-auto border-l border-black/10 p-3">
      <h3 className="text-sm font-semibold text-gray-700">
        スタイル{selectedIds.length > 1 ? ` (${selectedIds.length}件)` : ""}
      </h3>

      {/* ===== テキスト ===== */}
      <GroupHeader>テキスト</GroupHeader>
      <div className={row}>
        <span className="whitespace-nowrap text-sm text-gray-600">文字サイズ</span>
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
      {/* 太字 / 斜体 / 下線 / 取り消し線 / 文字色。編集中に選択があれば選択範囲のみに適用。 */}
      <div className="mt-1 flex gap-1">
        {BTN.map((b) => (
          <button
            key={b.key}
            onMouseDown={(e) => { if (sel) e.preventDefault(); }}
            onClick={() => {
              if (sel) applyRunStyle(editingId!, sel.start, sel.end, { [b.k]: !runValAt(b.k) });
              else b.nodeApply();
            }}
            className={`h-7 flex-1 rounded border text-sm ${b.cls} ${!sel && b.nodeActive ? "border-blue-500 bg-blue-50 text-blue-700" : "border-gray-200 text-gray-700 hover:bg-gray-50"}`}
          >
            {b.key}
          </button>
        ))}
        <ColorPicker value={color} onChange={(v) => (sel ? applyRunStyle(editingId!, sel.start, sel.end, { color: v }) : apply({ color: v }))} trigger="A" title="文字色" noFill />
      </div>

      {/* ===== 線 ===== */}
      <GroupHeader>線</GroupHeader>
      <ColorField label="線の色" value={lineColor} onChange={(v) => apply({ lineColor: v })} title="このノードに入る線の色" />

      {/* ===== ノード ===== */}
      <GroupHeader>ノード</GroupHeader>
      <div className={row}>
        <span className="text-sm text-gray-600">形状</span>
        <select value={shape} onChange={(e) => apply({ shape: e.target.value as NodeStyle["shape"] })} className="rounded border border-gray-200 px-2 py-1 text-sm">
          {SHAPES.map((s) => (
            <option key={s.value} value={s.value}>{s.label}</option>
          ))}
        </select>
      </div>
      <div className={row}>
        <span className="text-sm text-gray-600">背景色</span>
        <div className="w-24"><ColorPicker value={bg} onChange={(v) => apply({ background: v })} trigger="🖊" title="背景色（塗り）" noFill /></div>
      </div>

      {/* ===== その他（便利機能） ===== */}
      <GroupHeader>その他</GroupHeader>
      <button
        onClick={() => selectedIds.forEach((id) => toggleCheckbox(id))}
        className={`flex w-full items-center justify-center gap-2 rounded border py-1 text-sm hover:bg-gray-50 ${
          node.checkbox !== undefined ? "border-green-500 bg-green-50 text-green-700" : "border-gray-200 text-gray-700"
        }`}
      >
        {node.checkbox !== undefined ? "☑ チェックボックスを外す" : "☐ チェックボックスを追加"}
      </button>
      <div className="mb-1 mt-2 text-xs text-gray-500">アイコン</div>
      <div className="grid grid-cols-11 gap-0.5">
        {ICONS.map((ic) => (
          <button
            key={ic}
            onClick={() => selectedIds.forEach((id) => prependIcon(id, ic))}
            className="flex h-6 items-center justify-center rounded border border-gray-200 text-sm hover:bg-gray-50"
            title="クリックでテキストの先頭にアイコンを挿入"
          >
            {ic}
          </button>
        ))}
      </div>
      <div className="mt-2 flex gap-1">
        <label className="flex-1 cursor-pointer rounded border border-gray-200 py-1 text-center text-sm hover:bg-gray-50">
          画像を挿入
          <input type="file" accept="image/*" className="hidden" onChange={onPickImage} />
        </label>
        {node.image && (
          <button onClick={() => selectedIds.forEach((id) => setNodeImage(id, undefined))} className="rounded border border-red-200 px-2 py-1 text-sm text-red-600 hover:bg-red-50">
            削除
          </button>
        )}
      </div>
      <input
        type="url"
        value={node.url ?? ""}
        placeholder="URL (https://...)"
        onChange={(e) => selectedIds.forEach((id) => setNodeUrl(id, e.target.value))}
        className="mt-2 w-full rounded border border-gray-200 px-2 py-1 text-xs focus:border-blue-500 focus:outline-none"
      />

      <button
        onClick={() => selectedIds.forEach((id) => { clearNodeStyle(id); setIcon(id, undefined); })}
        className="mt-4 w-full rounded border border-gray-200 py-1 text-xs text-gray-600 hover:bg-gray-50"
      >
        スタイルをリセット
      </button>
    </aside>
  );
}
