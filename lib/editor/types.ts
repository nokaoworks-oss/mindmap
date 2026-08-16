export interface NodeStyle {
  color?: string;        // text color
  highlight?: string;    // text highlight (background behind the text)
  background?: string;   // node fill
  border?: string;       // border color
  lineColor?: string;    // color of the connector line coming into this node
  fontSize?: number;
  fontWeight?: number;
  shape?: "rounded" | "rect" | "pill" | "underline";
  fontFamily?: string;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
}

// 部分スタイル(リッチテキスト)。runs を連結すると text と一致する不変条件を保つ。
// 省略時は従来通りノード単位スタイルで均一描画。style は run > node > theme の優先順位。
export interface TextRun {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  color?: string;
  highlight?: string;   // 文字のハイライト（背景）。文字色と同じパレットから選ぶ。
}

export interface MindNode {
  id: string;
  text: string;
  runs?: TextRun[];
  note?: string;
  icon?: string;
  collapsed?: boolean;
  checkbox?: boolean; // undefined = no checkbox; false = unchecked; true = checked
  style?: NodeStyle;
  layout?: LayoutType; // overrides layout for this node's subtree
  offset?: { dx: number; dy: number }; // manual drag offset applied to this node's whole subtree
  image?: { src: string; w: number; h: number; scale?: number }; // embedded image (data URL) shown above the text。scale=表示倍率(既定1)
  url?: string; // 外部リンク URL。設定するとノード右側に🔗アイコン表示、クリックで新規タブで開く
  widthOverride?: number; // ユーザーがドラッグで設定した横幅（省略時は自動計算）
  children: MindNode[];
}

export interface MindTheme {
  id: string;
  name: string;
  canvasBackground: string;
  rootStyle: NodeStyle;
  branchColors: string[]; // cycled per top-level branch
  nodeStyle: NodeStyle;   // default for non-root nodes
  linkColor: string;
  fontFamily: string;
  // 吹き出し/枠線/要約/関連線 の既定色（テーマ別）。未指定は配色から導出（annotationColors 参照）。
  annotation?: {
    callout?: string;     // 吹き出しの枠・しっぽ
    calloutBg?: string;   // 吹き出しの本体塗り
    boundary?: string;    // 枠線
    summary?: string;     // 要約（波括弧）
    relation?: string;    // 関連線
  };
  sharp?: boolean; // draw connectors with sharp right-angle corners instead of rounded curves
  free?: boolean;  // available on the Free plan (omitted = Pro-only)
}

export type LayoutType =
  // マインドマップ（論理マップ・曲線）
  | "map-right"
  | "map-left"
  // ツリーマップ（直角コネクタ・子を積み上げ）
  | "tree-right"
  | "tree-left"
  | "tree-both"
  // 組織図（中央揃え・直角）
  | "org"       // 下
  | "org-up"    // 上
  | "org-both"  // 上下（半分が上、半分が下）
  // タイムライン
  | "timeline"        // 右
  | "timeline-left"   // 左
  | "timeline-down"   // 下
  | "timeline-up"     // 上
  | "timeline-snake"  // 時系列（S字スネーク）
  // ツリーテーブル
  | "table-v"   // 縦テーブル: 深さ方向=右
  | "table-h"   // 横テーブル: 深さ方向=下
  // 旧形式（後方互換のため型は残すがUIからは隠す）
  | "map-both"
  | "tree-down"
  | "fishbone"
  | "fishbone-left";

// A frame drawn around a group of nodes (EdrawMind "Boundary").
export interface Boundary {
  id: string;
  nodeIds: string[];
  label?: string;
  labelRuns?: TextRun[]; // ラベルの文字単位リッチテキスト
  color?: string;
}

// An arbitrary association line between two nodes (EdrawMind "関連線").
export interface Relation {
  id: string;
  from: string;
  to: string;
  label?: string;
  labelRuns?: TextRun[]; // ラベルの文字単位リッチテキスト
  color?: string;
  dashed?: boolean; // line style: dashed vs solid
  bend?: { dx: number; dy: number }; // control-point offset from the midpoint (adjusts the curve angle)
  fromAnchor?: { dx: number; dy: number }; // start point offset from the `from` node center (on its border)
  toAnchor?: { dx: number; dy: number }; // end point offset from the `to` node center (on its border)
}

// A curly-brace summary spanning a group of nodes (EdrawMind "要約").
export interface Summary {
  id: string;
  nodeIds: string[];
  label?: string;
  labelRuns?: TextRun[]; // ラベルの文字単位リッチテキスト
  color?: string;
}

// A speech-balloon annotation that lives OUTSIDE the node tree (like PowerPoint callouts).
// Position, size and tail tip are all free — not connected to a parent node.
export type CalloutShape = "round" | "rect" | "oval" | "cloud"; // 吹き出しの形状（パワポ準拠）

export interface Callout {
  id: string;
  text: string;
  shape?: CalloutShape; // 既定 "round"（角丸四角）
  x: number;        // top-left of the body in content coords
  y: number;
  w: number;
  h: number;
  tipX: number;     // tail tip (absolute content coords)
  tipY: number;
  tail?: boolean;       // 既定 true（しっぽあり）。false にするとしっぽのない図形になる
  color?: string;       // border + tail + text color
  background?: string;  // body fill
  fontSize?: number;
  runs?: TextRun[];     // 文字単位リッチテキスト（join === text 不変）
  checkbox?: boolean;   // undefined=なし / true=チェック済 / false=未チェック
  icon?: string;        // 先頭に表示する絵文字
  url?: string;         // クリックで開くリンク
  image?: { src: string; w: number; h: number; scale?: number };
}

export interface MindDoc {
  root: MindNode;
  floating?: MindNode[]; // independent trees not attached to root (フローティングトピック)
  theme?: MindTheme;
  boundaries?: Boundary[];
  relations?: Relation[];
  summaries?: Summary[];
  callouts?: Callout[]; // free 吹き出し objects (independent of the node tree)
  layout?: LayoutType;
  fontFamily?: string; // overrides theme.fontFamily for the whole doc
  version: number;
}

// every independent tree root in the doc (main root + floating roots)
export function docRoots(doc: MindDoc): MindNode[] {
  return [doc.root, ...(doc.floating ?? [])];
}

export function createId(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

export function createNode(text: string): MindNode {
  return { id: createId(), text, children: [] };
}

export function createEmptyDoc(): MindDoc {
  return {
    version: 1,
    root: {
      id: createId(),
      text: "Central Topic",
      children: [
        createNode("Main Idea 1"),
        createNode("Main Idea 2"),
        createNode("Main Idea 3"),
      ],
    },
  };
}
