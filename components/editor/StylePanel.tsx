"use client";

import { useState } from "react";
import { useMapStore } from "@/lib/store/mapStore";
import { getRuns } from "@/lib/editor/runs";
import { loadImageForAttach } from "@/lib/editor/image";
import ColorPicker from "./ColorPicker";
import type { MindDoc, MindNode, NodeStyle, CalloutShape } from "@/lib/editor/types";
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
const CALLOUT_SHAPES: { value: CalloutShape; label: string }[] = [
  { value: "round", label: "角丸" },
  { value: "rect", label: "四角" },
  { value: "oval", label: "楕円" },
  { value: "cloud", label: "雲" },
];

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
    <aside className="w-64 shrink-0 overflow-y-auto border-l border-black/10 p-3">
      <h3 className="text-sm font-semibold text-gray-700">枠線</h3>
      <GroupHeader>ラベル</GroupHeader>
      <input
        value={boundary.label ?? ""}
        placeholder="例: 第1章"
        onChange={(e) => updateBoundary(id, { label: e.target.value })}
        className="w-full rounded border border-gray-200 px-2 py-1 text-sm focus:border-blue-500 focus:outline-none"
      />
      <GroupHeader>色</GroupHeader>
      <ColorField label="枠の色" value={boundary.color ?? "#6366f1"} onChange={(v) => updateBoundary(id, { color: v })} title="枠線の色" />
      <button onClick={() => removeBoundary(id)} className="mt-4 w-full rounded border border-red-200 py-1 text-xs text-red-600 hover:bg-red-50">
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
    <aside className="w-64 shrink-0 overflow-y-auto border-l border-black/10 p-3">
      <h3 className="text-sm font-semibold text-gray-700">関連線</h3>
      <GroupHeader>ラベル</GroupHeader>
      <input
        value={rel.label ?? ""}
        placeholder="例: 影響する"
        onChange={(e) => updateRelation(id, { label: e.target.value })}
        className="w-full rounded border border-gray-200 px-2 py-1 text-sm focus:border-blue-500 focus:outline-none"
      />
      <GroupHeader>線</GroupHeader>
      <ColorField label="線の色" value={rel.color ?? "#6366f1"} onChange={(v) => updateRelation(id, { color: v })} title="関連線の色" />
      <div className="mt-1 flex gap-1">
        <button
          onClick={() => updateRelation(id, { dashed: false })}
          className={`h-7 flex-1 rounded border text-sm ${rel.dashed === false ? "border-blue-500 bg-blue-50 text-blue-700" : "border-gray-200 text-gray-700 hover:bg-gray-50"}`}
        >
          ── 実線
        </button>
        <button
          onClick={() => updateRelation(id, { dashed: true })}
          className={`h-7 flex-1 rounded border text-sm ${rel.dashed !== false ? "border-blue-500 bg-blue-50 text-blue-700" : "border-gray-200 text-gray-700 hover:bg-gray-50"}`}
        >
          ┄ 点線
        </button>
      </div>
      <p className="mt-2 text-xs text-gray-400">線を選択するとハンドル（○）が出ます。ドラッグで角度を調整できます。</p>
      <button onClick={() => removeRelation(id)} className="mt-4 w-full rounded border border-red-200 py-1 text-xs text-red-600 hover:bg-red-50">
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
    <aside className="w-64 shrink-0 overflow-y-auto border-l border-black/10 p-3">
      <h3 className="text-sm font-semibold text-gray-700">要約</h3>
      <GroupHeader>ラベル</GroupHeader>
      <input
        value={s.label ?? ""}
        placeholder="例: まとめ"
        onChange={(e) => updateSummary(id, { label: e.target.value })}
        className="w-full rounded border border-gray-200 px-2 py-1 text-sm focus:border-blue-500 focus:outline-none"
      />
      <GroupHeader>色</GroupHeader>
      <ColorField label="線の色" value={s.color ?? "#7c3aed"} onChange={(v) => updateSummary(id, { color: v })} title="要約の色" />
      <button onClick={() => removeSummary(id)} className="mt-4 w-full rounded border border-red-200 py-1 text-xs text-red-600 hover:bg-red-50">
        要約を削除
      </button>
    </aside>
  );
}

function CalloutEditor({ id }: { id: string }) {
  const doc = useMapStore((s) => s.doc);
  const updateCallout = useMapStore((s) => s.updateCallout);
  const removeCallout = useMapStore((s) => s.removeCallout);
  const editingId = useMapStore((s) => s.editingId);
  const editingSel = useMapStore((s) => s.editingSel);
  const applyRunStyle = useMapStore((s) => s.applyRunStyle);
  const c = doc.callouts?.find((x) => x.id === id);
  if (!c) return <aside className="w-64 shrink-0 border-l border-black/10" />;
  const fs = c.fontSize ?? 14;
  // 文字単位リッチ: 編集中＋選択範囲があれば選択に、無ければテキスト全体に適用。
  const selC = editingId === id && editingSel ? editingSel : null;
  const styleAt = <K extends "bold" | "italic" | "underline" | "strike">(k: K): boolean => {
    const runs = getRuns(c); const pos = selC ? selC.start : 0; let p = 0;
    for (const r of runs) { if (pos < p + r.text.length) return !!r[k]; p += r.text.length; }
    return false;
  };
  const colorAt = (): string => {
    const runs = getRuns(c); const pos = selC ? selC.start : 0; let p = 0;
    for (const r of runs) { if (pos < p + r.text.length) return r.color ?? "#1f2937"; p += r.text.length; }
    return "#1f2937";
  };
  const applyMark = (k: "bold" | "italic" | "underline" | "strike") => {
    const v = !styleAt(k);
    if (selC) applyRunStyle(id, selC.start, selC.end, { [k]: v });
    else applyRunStyle(id, 0, c.text.length, { [k]: v });
  };
  const applyTextColor = (col: string) => {
    if (selC) applyRunStyle(id, selC.start, selC.end, { color: col });
    else applyRunStyle(id, 0, c.text.length, { color: col });
  };
  const highlightAt = (): string => {
    const runs = getRuns(c); const pos = selC ? selC.start : 0; let p = 0;
    for (const r of runs) { if (pos < p + r.text.length) return r.highlight ?? "transparent"; p += r.text.length; }
    return "transparent";
  };
  const applyHighlight = (col: string) => {
    if (selC) applyRunStyle(id, selC.start, selC.end, { highlight: col });
    else applyRunStyle(id, 0, c.text.length, { highlight: col });
  };
  const onPickImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    void loadImageForAttach(file).then((image) => {
      if (image) updateCallout(id, { image });
    });
  };
  const CBTN = [
    { key: "B", k: "bold" as const, cls: "font-bold" },
    { key: "I", k: "italic" as const, cls: "italic" },
    { key: "U", k: "underline" as const, cls: "underline" },
    { key: "S", k: "strike" as const, cls: "line-through" },
  ];
  return (
    <aside className="w-64 shrink-0 overflow-y-auto border-l border-black/10 p-3">
      <h3 className="text-sm font-semibold text-gray-700">吹き出し</h3>
      {/* ===== テキスト ===== */}
      <GroupHeader>テキスト</GroupHeader>
      <div className="flex items-center justify-between gap-2 py-1">
        <span className="whitespace-nowrap text-sm text-gray-600">文字サイズ</span>
        <div className="flex items-center gap-2">
          <input type="range" min={10} max={40} value={Math.min(40, Math.max(10, fs))} onChange={(e) => updateCallout(id, { fontSize: Number(e.target.value) })} className="w-20" />
          <span className="w-8 text-right text-xs text-gray-500">{fs}</span>
        </div>
      </div>
      <div className="mt-1 flex gap-1">
        {CBTN.map((b) => (
          <button key={b.key} onMouseDown={(e) => { if (selC) e.preventDefault(); }} onClick={() => applyMark(b.k)}
            className={`h-7 flex-1 rounded border text-sm ${b.cls} ${styleAt(b.k) ? "border-blue-500 bg-blue-50 text-blue-700" : "border-gray-200 text-gray-700 hover:bg-gray-50"}`}>
            {b.key}
          </button>
        ))}
        <ColorPicker value={colorAt()} onChange={applyTextColor} trigger="A" title="文字色" noFill />
        <ColorPicker value={highlightAt()} onChange={applyHighlight} trigger={<span className="rounded-sm px-0.5" style={{ background: "#fde68a" }}>A</span>} title="ハイライト" noFill />
      </div>

      {/* ===== 線 ===== */}
      <GroupHeader>線</GroupHeader>
      <ColorField label="枠線の色" value={c.color ?? "#000000"} onChange={(v) => updateCallout(id, { color: v })} title="吹き出しの枠線の色" />

      {/* ===== 吹き出し ===== */}
      <GroupHeader>吹き出し</GroupHeader>
      <div className="flex items-center justify-between gap-2 py-1">
        <span className="text-sm text-gray-600">形状</span>
        <select value={c.shape ?? "round"} onChange={(e) => updateCallout(id, { shape: e.target.value as CalloutShape })} className="h-7 w-[72px] rounded border border-gray-200 px-2 text-sm">
          {CALLOUT_SHAPES.map((s) => (<option key={s.value} value={s.value}>{s.label}</option>))}
        </select>
      </div>
      <div className="flex items-center justify-between gap-2 py-1">
        <span className="text-sm text-gray-600">しっぽ</span>
        <div className="flex w-[72px]">
          <button onClick={() => updateCallout(id, { tail: true })}
            className={`h-7 flex-1 rounded-l border text-sm ${(c.tail ?? true) ? "border-blue-500 bg-blue-50 text-blue-700" : "border-gray-200 text-gray-700 hover:bg-gray-50"}`}>あり</button>
          <button onClick={() => updateCallout(id, { tail: false })}
            className={`-ml-px h-7 flex-1 rounded-r border text-sm ${(c.tail ?? true) ? "border-gray-200 text-gray-700 hover:bg-gray-50" : "border-blue-500 bg-blue-50 text-blue-700"}`}>なし</button>
        </div>
      </div>
      <div className="flex items-center justify-between gap-2 py-1">
        <span className="text-sm text-gray-600">背景色</span>
        <div className="w-[72px]"><ColorPicker value={c.background ?? "#ffffff"} onChange={(v) => updateCallout(id, { background: v })} trigger="🖊" title="吹き出しの背景色" noFill /></div>
      </div>

      {/* ===== その他 ===== */}
      <GroupHeader>その他</GroupHeader>
      <button onClick={() => updateCallout(id, { checkbox: c.checkbox === undefined ? false : undefined })}
        className={`flex w-full items-center justify-center gap-2 rounded border py-1 text-sm hover:bg-gray-50 ${c.checkbox !== undefined ? "border-green-500 bg-green-50 text-green-700" : "border-gray-200 text-gray-700"}`}>
        {c.checkbox !== undefined ? "☑ チェックボックスを外す" : "☐ チェックボックスを追加"}
      </button>
      <div className="mb-1 mt-2 text-xs text-gray-500">アイコン</div>
      <div className="grid grid-cols-11 gap-0.5">
        {ICONS.map((ic) => (
          <button key={ic} onClick={() => updateCallout(id, { icon: c.icon === ic ? undefined : ic })}
            className={`flex h-6 items-center justify-center rounded border text-sm hover:bg-gray-50 ${c.icon === ic ? "border-blue-500 bg-blue-50" : "border-gray-200"}`}
            title="クリックで先頭にアイコンを表示（再クリックで解除）">
            {ic}
          </button>
        ))}
      </div>
      <div className="mt-2 flex gap-1">
        <label className="flex-1 cursor-pointer rounded border border-gray-200 py-1 text-center text-sm hover:bg-gray-50">
          画像を挿入
          <input type="file" accept="image/*" className="hidden" onChange={onPickImage} />
        </label>
        {c.image && (
          <button onClick={() => updateCallout(id, { image: undefined })} className="rounded border border-red-200 px-2 py-1 text-sm text-red-600 hover:bg-red-50">削除</button>
        )}
      </div>
      {c.image && (
        <div className="mt-2 flex items-center gap-2">
          <span className="whitespace-nowrap text-sm text-gray-600">画像サイズ</span>
          <input type="range" min={0.25} max={5} step={0.05} value={c.image.scale ?? 1}
            onChange={(e) => updateCallout(id, { image: { ...c.image!, scale: Number(e.target.value) } })} className="flex-1" />
          <span className="w-10 text-right text-xs text-gray-500">{Math.round((c.image.scale ?? 1) * 100)}%</span>
        </div>
      )}
      <input value={c.url ?? ""} placeholder="URL (https://...)" onChange={(e) => updateCallout(id, { url: e.target.value || undefined })}
        className="mt-2 w-full rounded border border-gray-200 px-2 py-1 text-xs focus:border-blue-500 focus:outline-none" />

      <button onClick={() => updateCallout(id, { runs: undefined, checkbox: undefined, icon: undefined, url: undefined, image: undefined, color: "#000000", background: "#ffffff", shape: "round", tail: true, fontSize: undefined })}
        className="mt-4 w-full rounded border border-gray-200 py-1 text-xs text-gray-600 hover:bg-gray-50">
        スタイルをリセット
      </button>
      <button onClick={() => removeCallout(id)} className="mt-2 w-full rounded border border-red-200 py-1 text-xs text-red-600 hover:bg-red-50">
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
  // 外部から value が変わったらテキストも同期（レンダー中の差分検知。effect 不要）。
  const [prevValue, setPrevValue] = useState(value);
  if (value !== prevValue) {
    setPrevValue(value);
    setText(value);
  }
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
  const setNodeImageScale = useMapStore((s) => s.setNodeImageScale);
  const setNodeUrl = useMapStore((s) => s.setNodeUrl);
  const editingId = useMapStore((s) => s.editingId);
  const editingSel = useMapStore((s) => s.editingSel);
  const applyRunStyle = useMapStore((s) => s.applyRunStyle);

  // 文字サイズ手入力用の下書き。範囲外の途中打鍵で値が巻き戻らないようにする。
  const [fsDraft, setFsDraft] = useState<string | null>(null);
  // 選択ノードが変わったら下書きを破棄（レンダー中の差分検知。effect 不要）。
  const [prevSelId, setPrevSelId] = useState(selectedIds[0]);
  if (selectedIds[0] !== prevSelId) {
    setPrevSelId(selectedIds[0]);
    setFsDraft(null);
  }

  const onPickImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    void loadImageForAttach(file).then((image) => {
      if (image) selectedIds.forEach((id) => setNodeImage(id, image));
    });
  };

  if (boundarySelectedId) return <BoundaryEditor id={boundarySelectedId} />;
  if (relationSelectedId) return <RelationEditor id={relationSelectedId} />;
  if (summarySelectedId) return <SummaryEditor id={summarySelectedId} />;
  if (calloutSelectedId) return <CalloutEditor id={calloutSelectedId} />;

  if (!selectedIds.length) {
    return (
      <aside className="w-64 shrink-0 whitespace-nowrap border-l border-black/10 px-1 py-4 text-[11.5px] text-gray-400">
        ノードを選択するとスタイルを編集できます。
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
  const highlight = st.highlight ?? "transparent";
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
          <input type="range" min={11} max={40} value={Math.min(40, Math.max(11, fontSize))} onChange={(e) => apply({ fontSize: Number(e.target.value) })} className="w-20" />
          <input
            type="number"
            min={8}
            max={40}
            value={fsDraft ?? fontSize}
            onChange={(e) => {
              setFsDraft(e.target.value);
              const v = Number(e.target.value);
              if (Number.isFinite(v) && v >= 8 && v <= 40) apply({ fontSize: v });
            }}
            onBlur={() => {
              if (fsDraft !== null) {
                const v = Math.round(Number(fsDraft));
                if (fsDraft.trim() !== "" && Number.isFinite(v)) apply({ fontSize: Math.min(40, Math.max(8, v)) });
                setFsDraft(null);
              }
            }}
            onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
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
        <ColorPicker value={highlight} onChange={(v) => (sel ? applyRunStyle(editingId!, sel.start, sel.end, { highlight: v }) : apply({ highlight: v }))} trigger={<span className="rounded-sm px-0.5" style={{ background: "#fde68a" }}>A</span>} title="ハイライト" noFill />
      </div>

      {/* ===== 線 ===== */}
      <GroupHeader>線</GroupHeader>
      <ColorField label="線の色" value={lineColor} onChange={(v) => apply({ lineColor: v })} title="このノードに入る線の色" />

      {/* ===== ノード ===== */}
      <GroupHeader>ノード</GroupHeader>
      <div className={row}>
        <span className="text-sm text-gray-600">形状</span>
        <select value={shape} onChange={(e) => apply({ shape: e.target.value as NodeStyle["shape"] })} className="h-7 w-[72px] rounded border border-gray-200 px-2 text-sm">
          {SHAPES.map((s) => (
            <option key={s.value} value={s.value}>{s.label}</option>
          ))}
        </select>
      </div>
      <div className={row}>
        <span className="text-sm text-gray-600">背景色</span>
        <div className="w-[72px]"><ColorPicker value={bg} onChange={(v) => apply({ background: v })} trigger="🖊" title="背景色（塗り）" noFill /></div>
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
      {node.image && (
        <div className="mt-2 flex items-center gap-2">
          <span className="whitespace-nowrap text-sm text-gray-600">画像サイズ</span>
          <input
            type="range"
            min={0.25}
            max={5}
            step={0.05}
            value={node.image.scale ?? 1}
            onChange={(e) => selectedIds.forEach((id) => setNodeImageScale(id, Number(e.target.value)))}
            className="flex-1"
          />
          <span className="w-10 text-right text-xs text-gray-500">{Math.round((node.image.scale ?? 1) * 100)}%</span>
        </div>
      )}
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
