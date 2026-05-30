export interface NodeStyle {
  color?: string;        // text color
  background?: string;   // node fill
  border?: string;       // border color
  lineColor?: string;    // color of the connector line coming into this node
  fontSize?: number;
  fontWeight?: number;
  shape?: "rounded" | "rect" | "pill" | "underline";
}

export interface MindNode {
  id: string;
  text: string;
  note?: string;
  icon?: string;
  collapsed?: boolean;
  style?: NodeStyle;
  layout?: LayoutType; // overrides layout for this node's subtree
  offset?: { dx: number; dy: number }; // manual drag offset applied to this node's whole subtree
  image?: { src: string; w: number; h: number }; // embedded image (data URL) shown above the text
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
  sharp?: boolean; // draw connectors with sharp right-angle corners instead of rounded curves
}

export type LayoutType =
  // マインドマップ（論理マップ・曲線）
  | "map-right"
  | "map-left"
  | "map-both"
  // ツリーマップ（直角コネクタ・子を積み上げ）
  | "tree-right"
  | "tree-left"
  | "tree-down"
  // 組織図（中央揃え・直角）
  | "org"
  | "org-up"
  // タイムライン
  | "timeline"
  | "timeline-down"
  // 魚の骨図
  | "fishbone"
  | "fishbone-left";

// A frame drawn around a group of nodes (EdrawMind "Boundary").
export interface Boundary {
  id: string;
  nodeIds: string[];
  label?: string;
  color?: string;
}

// An arbitrary association line between two nodes (EdrawMind "関連線").
export interface Relation {
  id: string;
  from: string;
  to: string;
  label?: string;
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
  color?: string;
}

export interface MindDoc {
  root: MindNode;
  floating?: MindNode[]; // independent trees not attached to root (フローティングトピック)
  theme?: MindTheme;
  boundaries?: Boundary[];
  relations?: Relation[];
  summaries?: Summary[];
  layout?: LayoutType;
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
