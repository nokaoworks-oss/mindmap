"use client";

import { useEffect, useRef, useState } from "react";
import type { LayoutType } from "@/lib/editor/types";

export const LAYOUT_GROUPS: { group: string; items: { value: LayoutType; label: string }[] }[] = [
  {
    group: "マインドマップ",
    items: [
      { value: "map-right", label: "右マップ" },
      { value: "map-left", label: "左マップ" },
      { value: "map-both", label: "両側マップ" },
    ],
  },
  {
    group: "ツリーマップ",
    items: [
      { value: "tree-right", label: "右ツリー" },
      { value: "tree-left", label: "左ツリー" },
      { value: "tree-both", label: "両ツリー" },
    ],
  },
  {
    group: "組織図",
    items: [
      { value: "org", label: "組織図(下)" },
      { value: "org-up", label: "組織図(上)" },
      { value: "org-both", label: "組織図(上下)" },
    ],
  },
  {
    group: "タイムライン",
    items: [
      { value: "timeline", label: "タイムライン(右)" },
      { value: "timeline-left", label: "タイムライン(左)" },
      { value: "timeline-down", label: "タイムライン(下)" },
      { value: "timeline-up", label: "タイムライン(上)" },
      { value: "timeline-snake", label: "時系列" },
    ],
  },
  {
    group: "ツリーテーブル",
    items: [
      { value: "table-v", label: "縦テーブル" },
      { value: "table-h", label: "横テーブル" },
    ],
  },
];

export const ALL_LAYOUTS = LAYOUT_GROUPS.flatMap((g) => g.items);

const C = "#9ca3af";
const N = "#6b7280";
function box(x: number, y: number, w = 8, h = 6, fill = "#fff") {
  return <rect x={x} y={y} width={w} height={h} rx={1.5} fill={fill} stroke={N} strokeWidth={1.2} />;
}

export function LayoutIcon({ type, className }: { type: LayoutType; className?: string }) {
  const common = { width: 24, height: 24, viewBox: "0 0 24 24", className } as const;
  switch (type) {
    case "map-right":
      return (
        <svg {...common}>
          <path d="M9 12 H14 M14 9 V15 M14 9 H17 M14 15 H17" fill="none" stroke={C} strokeWidth={1.2} />
          {box(2, 9, 7, 6, "#dbeafe")}
          {box(16, 6)}
          {box(16, 13)}
        </svg>
      );
    case "map-left":
      return (
        <svg {...common}>
          <path d="M15 12 H10 M10 9 V15 M10 9 H7 M10 15 H7" fill="none" stroke={C} strokeWidth={1.2} />
          {box(15, 9, 7, 6, "#dbeafe")}
          {box(0, 6)}
          {box(0, 13)}
        </svg>
      );
    case "map-both":
      return (
        <svg {...common}>
          <path d="M8 12 H6 M16 12 H18" fill="none" stroke={C} strokeWidth={1.2} />
          {box(8.5, 9, 7, 6, "#dbeafe")}
          {box(0, 9)}
          {box(16, 9)}
        </svg>
      );
    case "tree-right":
      return (
        <svg {...common}>
          <path d="M5 9 V19 M5 12 H9 M5 19 H9" fill="none" stroke={C} strokeWidth={1.2} />
          {box(1, 4, 7, 6, "#dbeafe")}
          {box(10, 9)}
          {box(10, 16)}
        </svg>
      );
    case "tree-left":
      return (
        <svg {...common}>
          <path d="M19 9 V19 M19 12 H15 M19 19 H15" fill="none" stroke={C} strokeWidth={1.2} />
          {box(16, 4, 7, 6, "#dbeafe")}
          {box(6, 9)}
          {box(6, 16)}
        </svg>
      );
    case "tree-down":
      return (
        <svg {...common}>
          <path d="M6 8 V21 M6 13 H10 M6 20 H10" fill="none" stroke={C} strokeWidth={1.2} />
          {box(2, 2, 8, 6, "#dbeafe")}
          {box(11, 10)}
          {box(11, 17)}
        </svg>
      );
    case "org":
      return (
        <svg {...common}>
          <path d="M12 8 V11 M5 11 H19 M5 11 V13 M12 11 V13 M19 11 V13" fill="none" stroke={C} strokeWidth={1.2} />
          {box(8, 2, 8, 6, "#dbeafe")}
          {box(1, 13)}
          {box(8, 13)}
          {box(15, 13)}
        </svg>
      );
    case "org-up":
      return (
        <svg {...common}>
          <path d="M12 16 V13 M5 13 H19 M5 13 V11 M12 13 V11 M19 13 V11" fill="none" stroke={C} strokeWidth={1.2} />
          {box(8, 16, 8, 6, "#dbeafe")}
          {box(1, 5)}
          {box(8, 5)}
          {box(15, 5)}
        </svg>
      );
    case "timeline":
      return (
        <svg {...common}>
          <path d="M4 12 H21" fill="none" stroke={C} strokeWidth={1.4} />
          {box(1, 9, 5, 6, "#dbeafe")}
          {box(8, 4)}
          {box(8, 14)}
          {box(17, 9)}
        </svg>
      );
    case "timeline-down":
      return (
        <svg {...common}>
          <path d="M12 3 V21" fill="none" stroke={C} strokeWidth={1.4} />
          {box(9, 1, 6, 5, "#dbeafe")}
          {box(2, 8)}
          {box(14, 8)}
          {box(8, 16)}
        </svg>
      );
    case "fishbone":
      return (
        <svg {...common}>
          <path d="M3 12 H21 M9 12 L6 6 M15 12 L18 18" fill="none" stroke={C} strokeWidth={1.2} />
          {box(2, 9.5, 5, 5, "#dbeafe")}
          {box(3, 3)}
          {box(15, 15)}
        </svg>
      );
    case "fishbone-left":
      return (
        <svg {...common}>
          <path d="M3 12 H21 M15 12 L18 6 M9 12 L6 18" fill="none" stroke={C} strokeWidth={1.2} />
          {box(17, 9.5, 5, 5, "#dbeafe")}
          {box(15, 3)}
          {box(3, 15)}
        </svg>
      );
    case "tree-both":
      return (
        <svg {...common}>
          <path d="M12 6 V18 M12 9 H16 M12 16 H16 M12 12 H8 M12 18 H8" fill="none" stroke={C} strokeWidth={1.2} />
          {box(8.5, 1.5, 7, 6, "#dbeafe")}
          {box(17, 6)}
          {box(17, 13)}
          {box(0, 9)}
          {box(0, 15)}
        </svg>
      );
    case "org-both":
      return (
        <svg {...common}>
          <path d="M12 6 V11 M12 13 V18 M5 11 H19 M5 11 V8 M19 11 V8 M5 13 H19 M5 13 V16 M19 13 V16" fill="none" stroke={C} strokeWidth={1.2} />
          {box(8.5, 9.5, 7, 5, "#dbeafe")}
          {box(2, 4)}
          {box(15, 4)}
          {box(2, 16)}
          {box(15, 16)}
        </svg>
      );
    case "timeline-left":
      return (
        <svg {...common}>
          <path d="M3 12 H20" fill="none" stroke={C} strokeWidth={1.4} />
          {box(18, 9, 5, 6, "#dbeafe")}
          {box(13, 4)}
          {box(13, 14)}
          {box(2, 9)}
        </svg>
      );
    case "timeline-up":
      return (
        <svg {...common}>
          <path d="M12 3 V21" fill="none" stroke={C} strokeWidth={1.4} />
          {box(9, 18, 6, 5, "#dbeafe")}
          {box(2, 14)}
          {box(14, 14)}
          {box(8, 4)}
        </svg>
      );
    case "timeline-snake":
      return (
        <svg {...common}>
          <path d="M3 6 H21 C22 6 22 10 21 10 H3 C2 10 2 14 3 14 H21" fill="none" stroke={C} strokeWidth={1.2} />
          {box(0.5, 4, 4, 4, "#dbeafe")}
          {box(8, 4)}
          {box(16, 4)}
          {box(8, 12)}
          {box(2, 12)}
        </svg>
      );
    case "table-v":
      return (
        <svg {...common}>
          <rect x={2} y={3} width={5} height={18} fill="#dbeafe" stroke={N} strokeWidth={1.2} />
          <rect x={7} y={3} width={8} height={6} fill="#fff" stroke={N} strokeWidth={1.2} />
          <rect x={7} y={9} width={8} height={6} fill="#fff" stroke={N} strokeWidth={1.2} />
          <rect x={7} y={15} width={8} height={6} fill="#fff" stroke={N} strokeWidth={1.2} />
          <rect x={15} y={9} width={7} height={3} fill="#fff" stroke={N} strokeWidth={1.2} />
          <rect x={15} y={12} width={7} height={3} fill="#fff" stroke={N} strokeWidth={1.2} />
        </svg>
      );
    case "table-h":
      return (
        <svg {...common}>
          <rect x={3} y={2} width={18} height={5} fill="#dbeafe" stroke={N} strokeWidth={1.2} />
          <rect x={3} y={7} width={6} height={7} fill="#fff" stroke={N} strokeWidth={1.2} />
          <rect x={9} y={7} width={6} height={7} fill="#fff" stroke={N} strokeWidth={1.2} />
          <rect x={15} y={7} width={6} height={7} fill="#fff" stroke={N} strokeWidth={1.2} />
          <rect x={9} y={14} width={3} height={7} fill="#fff" stroke={N} strokeWidth={1.2} />
          <rect x={12} y={14} width={3} height={7} fill="#fff" stroke={N} strokeWidth={1.2} />
        </svg>
      );
  }
}

export default function LayoutPicker({
  value,
  isInherit,
  isRootTarget,
  onSelect,
  onInherit,
}: {
  value: LayoutType;
  isInherit: boolean;
  isRootTarget: boolean;
  onSelect: (v: LayoutType) => void;
  onInherit: () => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("mousedown", onDoc);
    return () => window.removeEventListener("mousedown", onDoc);
  }, [open]);

  return (
    <div ref={ref} className="relative flex flex-col items-center gap-0.5 text-[11px] text-gray-600">
      <span>{isRootTarget ? "レイアウト" : "このノード以下"}</span>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-1 rounded border border-gray-200 bg-white px-1.5 py-1 hover:bg-gray-50"
        title="レイアウトを選択"
      >
        {isInherit ? <span className="px-1 text-xs text-gray-500">親と同じ</span> : <LayoutIcon type={value} />}
        <span className="text-gray-400">▾</span>
      </button>

      {open && (
        <div className="absolute right-0 top-full z-30 mt-1 w-56 max-h-[70vh] overflow-y-auto rounded-lg border border-gray-200 bg-white p-2 shadow-lg">
          {!isRootTarget && (
            <button
              type="button"
              onClick={() => {
                onInherit();
                setOpen(false);
              }}
              className={`mb-1 flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-xs hover:bg-gray-50 ${isInherit ? "bg-blue-50 text-blue-700" : ""}`}
            >
              <span className="flex h-6 w-6 items-center justify-center text-gray-400">↺</span>
              親と同じ
            </button>
          )}
          {LAYOUT_GROUPS.map((g) => (
            <div key={g.group} className="mb-1">
              <div className="px-1 py-0.5 text-[11px] font-semibold text-gray-400">{g.group}</div>
              <div className="grid grid-cols-3 gap-1">
                {g.items.map((o) => (
                  <button
                    key={o.value}
                    type="button"
                    title={o.label}
                    onClick={() => {
                      onSelect(o.value);
                      setOpen(false);
                    }}
                    className={`flex flex-col items-center gap-0.5 rounded border p-1 hover:bg-gray-50 ${!isInherit && value === o.value ? "border-blue-400 bg-blue-50" : "border-transparent"}`}
                  >
                    <LayoutIcon type={o.value} />
                    <span className="text-[10px] leading-tight text-gray-500">{o.label}</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
