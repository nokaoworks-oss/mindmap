import type { MindTheme } from "./types";

export const THEMES: MindTheme[] = [
  {
    id: "classic",
    name: "Classic",
    canvasBackground: "#f7f8fa",
    rootStyle: { background: "#2563eb", color: "#ffffff", fontSize: 18, fontWeight: 700, shape: "rounded" },
    nodeStyle: { background: "#ffffff", color: "#1f2937", border: "#d1d5db", fontSize: 15, shape: "rounded" },
    // default: every branch uses the same neutral border so the map looks unified.
    // Users can still recolor individual nodes from the StylePanel.
    branchColors: ["#9ca3af", "#9ca3af", "#9ca3af", "#9ca3af", "#9ca3af", "#9ca3af"],
    annotation: { boundary: "#6366f1", summary: "#7c3aed", relation: "#0891b2" },
    linkColor: "#9ca3af",
    fontFamily: '"Segoe UI", "Yu Gothic UI", Meiryo, system-ui, sans-serif',
    free: true,
  },
  {
    id: "colorful",
    name: "Colorful",
    canvasBackground: "#f7f8fa",
    rootStyle: { background: "#2563eb", color: "#ffffff", fontSize: 18, fontWeight: 700, shape: "rounded" },
    nodeStyle: { background: "#ffffff", color: "#1f2937", border: "#d1d5db", fontSize: 15, shape: "rounded" },
    branchColors: ["#2563eb", "#16a34a", "#ea580c", "#9333ea", "#dc2626", "#0891b2"],
    linkColor: "#9ca3af",
    fontFamily: '"Segoe UI", "Yu Gothic UI", Meiryo, system-ui, sans-serif',
  },
  {
    id: "forest",
    name: "Forest",
    canvasBackground: "#f3f7f2",
    rootStyle: { background: "#166534", color: "#ffffff", fontSize: 18, fontWeight: 700, shape: "pill" },
    nodeStyle: { background: "#ffffff", color: "#14532d", border: "#bbf7d0", fontSize: 15, shape: "rounded" },
    branchColors: ["#16a34a", "#65a30d", "#0d9488", "#ca8a04", "#15803d"],
    linkColor: "#86efac",
    fontFamily: '"Segoe UI", "Yu Gothic UI", Meiryo, system-ui, sans-serif',
  },
  {
    id: "midnight",
    name: "Midnight",
    canvasBackground: "#0f172a",
    rootStyle: { background: "#6366f1", color: "#ffffff", fontSize: 18, fontWeight: 700, shape: "rounded" },
    nodeStyle: { background: "#1e293b", color: "#e2e8f0", border: "#334155", fontSize: 15, shape: "rounded" },
    branchColors: ["#818cf8", "#22d3ee", "#f472b6", "#a3e635", "#fbbf24"],
    linkColor: "#475569",
    fontFamily: '"Segoe UI", "Yu Gothic UI", Meiryo, system-ui, sans-serif',
  },
  {
    id: "sunset",
    name: "Sunset",
    canvasBackground: "#fff7ed",
    rootStyle: { background: "#c2410c", color: "#ffffff", fontSize: 18, fontWeight: 700, shape: "pill" },
    nodeStyle: { background: "#ffffff", color: "#7c2d12", border: "#fed7aa", fontSize: 15, shape: "rounded" },
    branchColors: ["#ea580c", "#db2777", "#d97706", "#dc2626", "#9333ea"],
    linkColor: "#fdba74",
    fontFamily: '"Segoe UI", "Yu Gothic UI", Meiryo, system-ui, sans-serif',
  },
  {
    id: "simple",
    name: "Simple",
    canvasBackground: "#ffffff",
    rootStyle: { background: "#374151", color: "#ffffff", fontSize: 18, fontWeight: 700, shape: "rounded" },
    nodeStyle: { background: "#ffffff", color: "#374151", border: "#9ca3af", fontSize: 15, shape: "rounded" },
    branchColors: ["#9ca3af", "#9ca3af", "#9ca3af", "#9ca3af", "#9ca3af"],
    annotation: { boundary: "#4b5563", summary: "#6b7280", relation: "#94a3b8" },
    linkColor: "#9ca3af",
    fontFamily: '"Segoe UI", "Yu Gothic UI", Meiryo, system-ui, sans-serif',
    free: true,
  },
  {
    id: "blueprint",
    name: "直角ライン",
    canvasBackground: "#f8fafc",
    rootStyle: { background: "#1e3a8a", color: "#ffffff", fontSize: 18, fontWeight: 700, shape: "rect" },
    nodeStyle: { background: "#ffffff", color: "#1e293b", border: "#94a3b8", fontSize: 15, shape: "rect" },
    branchColors: ["#475569", "#475569", "#475569", "#475569", "#475569"],
    annotation: { boundary: "#1e3a8a", summary: "#0e7490", relation: "#475569" },
    linkColor: "#64748b",
    fontFamily: '"Segoe UI", "Yu Gothic UI", Meiryo, system-ui, sans-serif',
    sharp: true,
  },
];

export const DEFAULT_THEME = THEMES[0];

export function getTheme(theme?: MindTheme): MindTheme {
  return theme ?? DEFAULT_THEME;
}

// 吹き出し/枠線/要約/関連線 のテーマ別デフォルト色。
// theme.annotation が指定されていればそれを、無ければ各テーマの配色から導出する。
export function annotationColors(theme: MindTheme): {
  callout: string; calloutBg: string; boundary: string; summary: string; relation: string;
} {
  const a = theme.annotation ?? {};
  const bc = theme.branchColors;
  return {
    callout: a.callout ?? "#000000",     // 枠・しっぽ・文字: 黒
    calloutBg: a.calloutBg ?? "#ffffff", // 本体の塗り: 白
    boundary: a.boundary ?? bc[0] ?? theme.linkColor,
    summary: a.summary ?? bc[1] ?? bc[0] ?? theme.linkColor,
    relation: a.relation ?? bc[2] ?? bc[0] ?? theme.linkColor,
  };
}
