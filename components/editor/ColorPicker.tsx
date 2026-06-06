"use client";

import { useEffect, useRef, useState } from "react";

// ---- color helpers ----
function hexToRgb(hex: string) {
  const h = hex.replace("#", "");
  const n = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  return { r: parseInt(n.slice(0, 2), 16), g: parseInt(n.slice(2, 4), 16), b: parseInt(n.slice(4, 6), 16) };
}
function rgbToHex(r: number, g: number, b: number) {
  const c = (v: number) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0");
  return `#${c(r)}${c(g)}${c(b)}`;
}
function mix(hex: string, target: number, p: number) {
  const { r, g, b } = hexToRgb(hex);
  return rgbToHex(r + (target - r) * p, g + (target - g) * p, b + (target - b) * p);
}
const tint = (hex: string, p: number) => mix(hex, 255, p);
const shade = (hex: string, p: number) => mix(hex, 0, p);

// テーマ色の基準列（Office 既定に近い）。各列の下にティント/シェードを生成。
const BASE = ["#FFFFFF", "#000000", "#E7E6E6", "#44546A", "#4472C4", "#ED7D31", "#A5A5A5", "#FFC000", "#5B9BD5", "#70AD47"];
function columnTints(base: string, i: number): string[] {
  if (i === 0) return ["#F2F2F2", "#D9D9D9", "#BFBFBF", "#A6A6A6", "#808080"]; // 白→グレー
  if (i === 1) return ["#808080", "#595959", "#404040", "#262626", "#0D0D0D"]; // 黒→濃グレー
  return [tint(base, 0.8), tint(base, 0.6), tint(base, 0.4), shade(base, 0.25), shade(base, 0.5)];
}
const STANDARD = ["#C00000", "#FF0000", "#FFC000", "#FFFF00", "#92D050", "#00B050", "#00B0F0", "#0070C0", "#002060", "#7030A0"];

const RECENT_KEY = "mindmap:recentColors";
function getRecent(): string[] {
  if (typeof localStorage === "undefined") return [];
  try { return JSON.parse(localStorage.getItem(RECENT_KEY) || "[]"); } catch { return []; }
}
function pushRecent(hex: string) {
  if (typeof localStorage === "undefined" || hex === "transparent") return;
  const cur = getRecent().filter((c) => c.toLowerCase() !== hex.toLowerCase());
  localStorage.setItem(RECENT_KEY, JSON.stringify([hex, ...cur].slice(0, 10)));
}

interface Props {
  value: string;
  onChange: (v: string) => void;
  trigger: React.ReactNode; // ボタンの中身（A / 🖊 等）
  title?: string;
  noFill?: boolean; // 「塗りつぶしなし」を表示するか（背景色用）
}

export default function ColorPicker({ value, onChange, trigger, title, noFill }: Props) {
  const [open, setOpen] = useState(false);
  const [recent, setRecent] = useState<string[]>([]);
  const rootRef = useRef<HTMLDivElement>(null);
  const nativeRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setRecent(getRecent());
    const onDoc = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open]);

  const pick = (c: string) => {
    pushRecent(c);
    onChange(c);
    setOpen(false);
  };

  const swatch = (c: string, key: string) => (
    <button
      key={key}
      onMouseDown={(e) => e.preventDefault()} // textarea のフォーカス/選択を保つ
      onClick={() => pick(c)}
      title={c}
      className={`h-4 w-4 rounded-[2px] border ${value?.toLowerCase() === c.toLowerCase() ? "border-blue-600 ring-1 ring-blue-400" : "border-gray-300"}`}
      style={{ background: c }}
    />
  );

  const eyedrop = async () => {
    interface EyeDropperCtor { new (): { open: () => Promise<{ sRGBHex: string }> } }
    const ED = (window as unknown as { EyeDropper?: EyeDropperCtor }).EyeDropper;
    if (!ED) { nativeRef.current?.click(); return; }
    try { const r = await new ED().open(); pick(r.sRGBHex); } catch { /* canceled */ }
  };

  return (
    <div ref={rootRef} className="relative flex-1">
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()} // textarea の選択を保ったまま開く
        onClick={() => setOpen((v) => !v)}
        title={title}
        className="relative flex h-7 w-full cursor-pointer items-center justify-center rounded border border-gray-200 text-sm hover:bg-gray-50"
      >
        {trigger}
        <span className="pointer-events-none absolute bottom-0.5 h-1 w-4 rounded-sm border border-gray-300" style={{ background: value }} />
      </button>

      {open && (
        <div className="absolute right-0 z-50 mt-1 w-[196px] rounded-lg border border-gray-200 bg-white p-2 shadow-xl">
          {/* テーマ色グリッド */}
          <div className="flex gap-0.5">
            {BASE.map((base, i) => (
              <div key={i} className="flex flex-col gap-0.5">
                {swatch(base, `b${i}`)}
                {columnTints(base, i).map((c, j) => swatch(c, `t${i}-${j}`))}
              </div>
            ))}
          </div>

          <div className="mt-2 text-xs text-gray-500">標準色</div>
          <div className="mt-1 flex gap-0.5">{STANDARD.map((c, i) => swatch(c, `s${i}`))}</div>

          {recent.length > 0 && (
            <>
              <div className="mt-2 text-xs text-gray-500">最近使用した色</div>
              <div className="mt-1 flex gap-0.5">{recent.map((c, i) => swatch(c, `r${i}`))}</div>
            </>
          )}

          <div className="mt-2 flex items-center justify-between border-t border-gray-100 pt-2 text-sm">
            <button onMouseDown={(e) => e.preventDefault()} onClick={eyedrop} className="flex items-center gap-1 rounded px-1 py-0.5 hover:bg-gray-100" title="スポイト">
              <span>🖍️</span>
            </button>
            <button onMouseDown={(e) => e.preventDefault()} onClick={() => nativeRef.current?.click()} className="flex items-center gap-1 rounded px-1 py-0.5 hover:bg-gray-100">
              <span className="inline-block h-4 w-4 rounded-full" style={{ background: "conic-gradient(red,orange,yellow,green,cyan,blue,magenta,red)" }} />
              その他の色
            </button>
          </div>
          {noFill && (
            <button onMouseDown={(e) => e.preventDefault()} onClick={() => pick("transparent")} className="mt-1 flex w-full items-center gap-2 rounded px-1 py-1 text-sm hover:bg-gray-100">
              <span className="inline-block h-4 w-4 rounded-full border border-gray-300 bg-[repeating-linear-gradient(45deg,#fff,#fff_3px,#ddd_3px,#ddd_6px)]" />
              塗りつぶしなし
            </button>
          )}
          <input
            ref={nativeRef}
            type="color"
            value={/^#[0-9a-fA-F]{6}$/.test(value) ? value : "#000000"}
            onChange={(e) => pick(e.target.value)}
            className="absolute h-0 w-0 opacity-0"
          />
        </div>
      )}
    </div>
  );
}
