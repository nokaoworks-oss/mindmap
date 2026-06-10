"use client";

import { useEffect, useRef, useState } from "react";

// HSL → hex（均整の取れたパレット生成用）
function hslHex(h: number, s: number, l: number): string {
  const sn = s / 100, ln = l / 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = sn * Math.min(ln, 1 - ln);
  const f = (n: number) => ln - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  const to = (x: number) => Math.round(x * 255).toString(16).padStart(2, "0");
  return `#${to(f(0))}${to(f(8))}${to(f(4))}`;
}

// 均整パレット: グレースケール列 + 9 色相、各列とも明度を等間隔(6段)で並べる。
const HUES = [0, 28, 45, 140, 190, 215, 250, 280, 320]; // 赤,橙,黄,緑,青緑,青,藍,紫,桃
const ROW_L = [86, 72, 58, 46, 34, 24]; // 明度(%) 明→暗・等間隔
const GRAY_L = [97, 80, 62, 45, 28, 10];
// COLUMNS[col] = 上から下への 6 色
const COLUMNS: string[][] = [
  GRAY_L.map((l) => hslHex(0, 0, l)),
  ...HUES.map((h) => ROW_L.map((l) => hslHex(h, 72, l))),
];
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

  // ポップオーバーが開いている間だけ、外側クリックで閉じる（setState は含めない）。
  useEffect(() => {
    if (!open) return;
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
        onClick={() => { if (!open) setRecent(getRecent()); setOpen((v) => !v); }}
        title={title}
        className="relative flex h-7 w-full cursor-pointer items-center justify-center rounded border border-gray-200 text-sm hover:bg-gray-50"
      >
        {trigger}
        <span className="pointer-events-none absolute bottom-0.5 h-1 w-4 rounded-sm border border-gray-300" style={{ background: value }} />
      </button>

      {open && (
        <div className="absolute right-0 z-50 mt-1 w-[196px] rounded-lg border border-gray-200 bg-white p-2 shadow-xl">
          {/* 均整パレット（グレースケール＋色相 × 明度6段） */}
          <div className="flex gap-0.5">
            {COLUMNS.map((col, i) => (
              <div key={i} className="flex flex-col gap-0.5">
                {col.map((c, j) => swatch(c, `c${i}-${j}`))}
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
