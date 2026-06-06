"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { useMapStore } from "@/lib/store/mapStore";
import { exportJSON, exportPNG, exportPDF, importJSON } from "@/lib/editor/export";
import { THEMES, getTheme, DEFAULT_THEME } from "@/lib/editor/themes";
import type { LayoutType } from "@/lib/editor/types";
import { useUserPlan } from "@/lib/hooks/useUserPlan";
import { canExport } from "@/lib/plans";
import LayoutPicker from "./LayoutPicker";
import ShareDialog from "./ShareDialog";
import VersionDialog from "./VersionDialog";

// Two-row tool button: label on top, icon below (EdrawMind-style).
function ToolButton({
  label,
  onClick,
  disabled,
  active,
  title,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  active?: boolean;
  title?: string;
  children: React.ReactNode; // icon
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title ?? label}
      className={`flex w-16 shrink-0 flex-col items-center gap-0.5 rounded px-1 py-1 text-[11px] leading-none hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-40 ${active ? "bg-green-50 text-green-700" : "text-gray-700"}`}
    >
      <span>{label}</span>
      <span className={active ? "text-green-600" : "text-gray-500"}>{children}</span>
    </button>
  );
}

const I = { width: 20, height: 20, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" } as const;

interface ToolbarProps {
  presenceCount?: number;
}

export default function Toolbar({ presenceCount = 0 }: ToolbarProps = {}) {
  const selectedIds = useMapStore((s) => s.selectedIds);
  const addBoundary = useMapStore((s) => s.addBoundary);
  const addSummary = useMapStore((s) => s.addSummary);
  const addFloating = useMapStore((s) => s.addFloating);
  const addCallout = useMapStore((s) => s.addCallout);
  const fontFamily = useMapStore((s) => s.doc.fontFamily ?? "");
  const setFontFamily = useMapStore((s) => s.setFontFamily);
  const startLinking = useMapStore((s) => s.startLinking);
  const cancelLinking = useMapStore((s) => s.cancelLinking);
  const linking = useMapStore((s) => s.linkingFrom !== null);
  const undo = useMapStore((s) => s.undo);
  const redo = useMapStore((s) => s.redo);
  const past = useMapStore((s) => s.past.length);
  const future = useMapStore((s) => s.future.length);
  const title = useMapStore((s) => s.title);
  const setTitle = useMapStore((s) => s.setTitle);
  const dirty = useMapStore((s) => s.dirty);
  const themeId = useMapStore((s) => getTheme(s.doc.theme).id);
  const setTheme = useMapStore((s) => s.setTheme);
  const setLayout = useMapStore((s) => s.setLayout);
  const setNodeLayout = useMapStore((s) => s.setNodeLayout);
  const layoutTargetId = useMapStore((s) => s.selectedIds[s.selectedIds.length - 1] ?? null);
  const rootId = useMapStore((s) => s.doc.root.id);
  const layoutTargetIsRoot = layoutTargetId == null || layoutTargetId === rootId;
  const currentLayout = useMapStore((s) => {
    const id = s.selectedIds[s.selectedIds.length - 1];
    if (id && id !== s.doc.root.id) {
      const findNode = (n: typeof s.doc.root): typeof s.doc.root | null =>
        n.id === id ? n : n.children.reduce<typeof s.doc.root | null>((acc, c) => acc ?? findNode(c), null);
      for (const r of [s.doc.root, ...(s.doc.floating ?? [])]) {
        const found = findNode(r);
        if (found) return found.layout ?? "inherit";
      }
      return "inherit";
    }
    return s.doc.layout ?? "map-right";
  });

  const fileRef = useRef<HTMLInputElement>(null);
  const [exporting, setExporting] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [versionOpen, setVersionOpen] = useState(false);
  const cloudMapId = useMapStore((s) => s.cloudMapId);
  const { plan, authenticated } = useUserPlan();
  const planLimited = authenticated; // only enforce paywall once we know the user
  const themeAllowed = (id: string) => {
    if (!planLimited || plan.themes === "all") return true;
    return THEMES.find((t) => t.id === id)?.free === true;
  };
  const blockedExport = (fmt: "png" | "pdf" | "json") => planLimited && !canExport(plan, fmt);
  const proPrompt = (label: string) => {
    if (confirm(`「${label}」は Pro プランの機能です。アップグレードページを開きますか？`)) {
      window.location.href = "/pricing";
    }
  };

  const getDoc = () => useMapStore.getState().doc;
  const getTitle = () => useMapStore.getState().title;
  const svg = () => document.getElementById("mindmap-svg") as SVGSVGElement | null;

  const runExport = async (fn: () => Promise<void> | void) => {
    setMenuOpen(false);
    setExporting(true);
    try {
      await fn();
    } catch (e) {
      alert(`エクスポートに失敗しました: ${e instanceof Error ? e.message : e}`);
    } finally {
      setExporting(false);
    }
  };

  const onImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const doc = await importJSON(file);
      useMapStore.getState().setDoc(doc, false);
      setTitle(file.name.replace(/\.json$/i, ""));
    } catch (err) {
      alert(`インポートに失敗しました: ${err instanceof Error ? err.message : err}`);
    }
  };

  const sep = <div className="mx-1 h-9 w-px shrink-0 bg-gray-200" />;

  return (
    <div className="flex items-center gap-1 border-b border-black/10 px-3 py-1.5">
      <Link
        href="/dashboard"
        className="rounded px-1 font-semibold text-gray-800 hover:bg-gray-100 hover:text-blue-600"
        title="ダッシュボードに戻る（ファイル切り替え）"
      >
        Mindmap
      </Link>
      <input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        className="ml-1 w-40 rounded border border-transparent px-2 py-1 text-sm hover:border-gray-200 focus:border-blue-400 focus:outline-none"
        aria-label="タイトル"
      />
      <span className="text-xs text-gray-400">{dirty ? "未保存…" : "保存済み"}</span>
      {presenceCount > 0 && (
        <span
          className="ml-2 inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700"
          title={`他に ${presenceCount} 人が編集中`}
        >
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
          他 {presenceCount} 人
        </span>
      )}

      {sep}

      <ToolButton label="フロート" title="どのノードとも結合しないフローティングトピックを追加" onClick={addFloating}>
        <svg {...I}>
          <rect x="3" y="4" width="9" height="6" rx="1.5" />
          <rect x="14" y="14" width="7" height="5" rx="1.5" strokeDasharray="2 2" />
          <path d="M18 8.5v3M16.5 10h3" />
        </svg>
      </ToolButton>

      <ToolButton label="吹き出し" title="吹き出しの注釈オブジェクトを追加" onClick={addCallout}>
        <svg {...I}>
          <path d="M4 5h16v10H10l-4 4v-4H4z" />
        </svg>
      </ToolButton>

      <ToolButton label="枠で囲む" disabled={!selectedIds.length} onClick={() => addBoundary(selectedIds)} title="選択したノードを枠線で囲む">
        <svg {...I}>
          <rect x="3" y="5" width="18" height="14" rx="2" strokeDasharray="3 2" />
        </svg>
      </ToolButton>

      <ToolButton label="要約" disabled={selectedIds.length < 2} onClick={() => addSummary(selectedIds)} title="選択した複数ノードを波括弧で要約">
        <svg {...I}>
          <path d="M9 4c-2 0-2 3-2 4s0 4-3 4c3 0 3 3 3 4s0 4 2 4" />
        </svg>
      </ToolButton>

      <ToolButton label="関連線" active={linking} onClick={() => (linking ? cancelLinking() : startLinking())} title="2つのノードをクリックして関連線を引く">
        <svg {...I}>
          <path d="M4 17c4-10 12-10 16 0" />
          <path d="M16 13l4 4-5 1" />
        </svg>
      </ToolButton>

      {sep}

      <ToolButton label="元に戻す" disabled={!past} onClick={undo}>
        <svg {...I}>
          <path d="M9 7L4 12l5 5" />
          <path d="M4 12h11a5 5 0 0 1 0 10h-1" />
        </svg>
      </ToolButton>
      <ToolButton label="やり直す" disabled={!future} onClick={redo}>
        <svg {...I}>
          <path d="M15 7l5 5-5 5" />
          <path d="M20 12H9a5 5 0 0 0 0 10h1" />
        </svg>
      </ToolButton>

      {sep}

      <LayoutPicker
        isRootTarget={layoutTargetIsRoot}
        isInherit={currentLayout === "inherit"}
        value={(currentLayout === "inherit" ? "map-right" : currentLayout) as LayoutType}
        onInherit={() => layoutTargetId && setNodeLayout(layoutTargetId, undefined)}
        onSelect={(v) => {
          if (layoutTargetId == null) setLayout(v);
          else setNodeLayout(layoutTargetId, v);
        }}
      />
      <label className="ml-1 flex flex-col items-center gap-0.5 text-[11px] text-gray-600">
        フォント
        <select
          value={fontFamily}
          onChange={(e) => setFontFamily(e.target.value || undefined)}
          className="rounded border border-gray-200 bg-white px-2 py-1 text-sm"
          title="マップ全体のフォント"
        >
          <option value="">（テーマ既定）</option>
          <option value='-apple-system, "Segoe UI", "Hiragino Kaku Gothic ProN", "Meiryo", sans-serif'>ゴシック</option>
          <option value='"Hiragino Mincho ProN", "Yu Mincho", "MS Mincho", serif'>明朝</option>
          <option value='"Hiragino Maru Gothic ProN", "Meiryo", sans-serif'>丸ゴシック</option>
          <option value='ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace'>等幅</option>
          <option value='Georgia, "Times New Roman", serif'>Serif (欧文)</option>
        </select>
      </label>
      <label className="ml-1 flex flex-col items-center gap-0.5 text-[11px] text-gray-600">
        テーマ
        <select
          value={themeId}
          onChange={(e) => {
            const id = e.target.value;
            if (!themeAllowed(id)) {
              proPrompt(`「${THEMES.find((t) => t.id === id)?.name}」テーマ`);
              // revert to a free theme
              const fallback = THEMES.find((t) => t.free) ?? DEFAULT_THEME;
              setTheme(fallback);
              return;
            }
            const t = THEMES.find((th) => th.id === id);
            if (t) setTheme(t);
          }}
          className="rounded border border-gray-200 bg-white px-2 py-1 text-sm"
        >
          {THEMES.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}{!themeAllowed(t.id) ? " 🔒" : ""}
            </option>
          ))}
        </select>
      </label>

      <div className="relative ml-auto">
        <ToolButton label="出力" onClick={() => setMenuOpen((o) => !o)} disabled={exporting} title="エクスポート">
          <svg {...I}>
            <path d="M12 3v12M8 11l4 4 4-4" />
            <path d="M5 19h14" />
          </svg>
        </ToolButton>
        {menuOpen && (
          <div className="absolute right-0 z-20 mt-1 w-44 rounded-md border border-gray-200 bg-white py-1 shadow-lg">
            <button
              className="block w-full px-3 py-1.5 text-left text-sm hover:bg-gray-50"
              onClick={() => blockedExport("png") ? proPrompt("PNG 出力") : runExport(() => exportPNG(svg()!, getDoc(), getTitle()))}
            >
              PNG画像 {blockedExport("png") && "🔒"}
            </button>
            <button
              className="block w-full px-3 py-1.5 text-left text-sm hover:bg-gray-50"
              onClick={() => blockedExport("pdf") ? proPrompt("PDF 出力") : runExport(() => exportPDF(svg()!, getDoc(), getTitle()))}
            >
              PDF {blockedExport("pdf") && "🔒"}
            </button>
            <button
              className="block w-full px-3 py-1.5 text-left text-sm hover:bg-gray-50"
              onClick={() => blockedExport("json") ? proPrompt("JSON 保存") : runExport(() => exportJSON(getDoc(), getTitle()))}
            >
              JSON（保存） {blockedExport("json") && "🔒"}
            </button>
          </div>
        )}
      </div>
      <ToolButton label="読込" onClick={() => fileRef.current?.click()} title="インポート">
        <svg {...I}>
          <path d="M12 15V3M8 7l4-4 4 4" />
          <path d="M5 19h14" />
        </svg>
      </ToolButton>
      <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={onImport} />

      {cloudMapId && (
        <>
          <ToolButton
            label="共有"
            title="公開リンクを発行・取消"
            onClick={() => setShareOpen(true)}
          >
            <svg {...I}>
              <circle cx="6" cy="12" r="2.5" />
              <circle cx="18" cy="6" r="2.5" />
              <circle cx="18" cy="18" r="2.5" />
              <path d="M8 11l8-4M8 13l8 4" />
            </svg>
          </ToolButton>
          <ToolButton
            label="履歴"
            title="バージョン履歴を見る"
            onClick={() => setVersionOpen(true)}
          >
            <svg {...I}>
              <circle cx="12" cy="12" r="9" />
              <path d="M12 7v5l3 2" />
            </svg>
          </ToolButton>
          <ShareDialog mapId={cloudMapId} open={shareOpen} onClose={() => setShareOpen(false)} />
          <VersionDialog
            mapId={cloudMapId}
            open={versionOpen}
            onClose={() => setVersionOpen(false)}
            onRestored={() => window.location.reload()}
          />
        </>
      )}
    </div>
  );
}
