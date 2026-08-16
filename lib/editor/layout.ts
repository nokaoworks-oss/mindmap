import type { MindNode, MindDoc, Boundary, Relation, Summary, LayoutType, MindTheme, TextRun, Callout } from "./types";
import { getTheme } from "./themes";
import { getRuns } from "./runs";

export interface LaidOutNode {
  id: string;
  node: MindNode;
  x: number; // screen-space center
  y: number;
  depth: number;
  width: number;
  height: number;
  branchIndex: number; // top-level branch this node belongs to (-1 for root)
  hasHiddenChildren: boolean;
  // 折りたたみトグル(子数の〇)の位置。ノード中心からのオフセットで、レイアウトごとに
  // 「子ノードの線が出る場所」に一致させる。
  togglePos: { dx: number; dy: number };
}

export interface LaidOutEdge {
  id: string;
  branchIndex: number;
  path: string;
  color?: string; // per-node line color override (NodeStyle.lineColor on the child)
}

export type Orientation = "h" | "v" | "fishbone" | "timeline";

export interface LayoutResult {
  nodes: LaidOutNode[];
  edges: LaidOutEdge[];
  orientation: Orientation;
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
}

const PADDING_X = 16;
const PADDING_Y = 9;
const MIN_WIDTH = 60;
const MAX_WIDTH = 760;
const H_LEVEL_GAP = 36;
const H_TREE_LEVEL_GAP = 50; // 横ツリーの spine→子 near edge の固定水平距離
const TREE_SPINE_OFFSET = 16; // 親の near 端から spine 縦線までのオフセット（左端起点）
const V_LEVEL_GAP = 44;

// Measure text width with a real canvas so CJK / mixed strings size correctly (the old
// char-count heuristic underestimated wide glyphs, causing text to spill out of the node).
let measureCtx: CanvasRenderingContext2D | null | undefined;
// 実描画と同じフォントで計測しないと幅がずれて文字が枠から溢れる。layoutMindMap で doc のフォントを設定。
const DEFAULT_MEASURE_FONT = 'system-ui, -apple-system, "Segoe UI", "Hiragino Kaku Gothic ProN", Meiryo, sans-serif';
let measureFontFamily = DEFAULT_MEASURE_FONT;
export function measureLine(text: string, fontSize: number, fontWeight: number): number {
  if (measureCtx === undefined) {
    measureCtx = typeof document !== "undefined" ? document.createElement("canvas").getContext("2d") : null;
  }
  if (measureCtx) {
    measureCtx.font = `${fontWeight} ${fontSize}px ${measureFontFamily}`;
    return measureCtx.measureText(text).width;
  }
  // SSR fallback: assume ~1.0em per CJK char, ~0.55em otherwise
  let w = 0;
  for (const ch of text) w += /[　-鿿＀-￯]/.test(ch) ? fontSize : fontSize * 0.55;
  return w;
}

const WRAP_WIDTH = 520; // max text content width (px) before wrapping to a new line

// node のベースフォント（runs 未指定文字や run.bold 未指定時の既定）。root は theme.rootStyle。
function nodeBaseFont(node: MindNode): { fontSize: number; fontWeight: number } {
  const isRoot = measureRootIds.has(node.id);
  const base = measureTheme ? (isRoot ? measureTheme.rootStyle : measureTheme.nodeStyle) : null;
  return {
    fontSize: node.style?.fontSize ?? base?.fontSize ?? 15,
    fontWeight: node.style?.fontWeight ?? base?.fontWeight ?? 400,
  };
}

// 表示用セグメント（描画・計測共通）。run のスタイルを解決済みで保持。
export interface RunSeg extends TextRun { w: number } // w = このセグメントの描画幅(px)

// runs を「行(セグメント配列)」へ折り返す。per-run フォントで計測するので bold でも溢れない。
// 改行 \n を尊重し、WRAP_WIDTH を超えたら文字単位で改行（CJK 想定。latin は単語境界優先）。
export function wrapRuns(node: MindNode): RunSeg[][] {
  const runs = getRuns(node);
  const base = nodeBaseFont(node);
  const iconW = node.icon ? base.fontSize * 1.4 : 0;
  const cbW = node.checkbox !== undefined ? base.fontSize + CHECKBOX_GAP : 0;
  const wrapW = node.widthOverride ? Math.max(MIN_WIDTH, node.widthOverride) - PADDING_X * 2 - cbW : WRAP_WIDTH;
  const lines: RunSeg[][] = [];
  let cur: RunSeg[] = [];
  let curW = 0;
  const fwOf = (r: TextRun) => (r.bold ? 700 : base.fontWeight);

  const pushChar = (r: TextRun, ch: string) => {
    const fw = fwOf(r);
    const cw = measureLine(ch, base.fontSize, fw);
    const limit = wrapW - (lines.length === 0 ? iconW : 0);
    if (ch === "\n") { lines.push(cur); cur = []; curW = 0; return; }
    if (curW + cw > limit && cur.length) { lines.push(cur); cur = []; curW = 0; }
    const last = cur[cur.length - 1];
    if (last && !!last.bold === !!r.bold && !!last.italic === !!r.italic && !!last.underline === !!r.underline && !!last.strike === !!r.strike && (last.color ?? "") === (r.color ?? "")) {
      last.text += ch; last.w += cw;
    } else {
      cur.push({ ...r, text: ch, w: cw });
    }
    curW += cw;
  };

  for (const r of runs) for (const ch of r.text) pushChar(r, ch);
  lines.push(cur);
  return lines.length ? lines : [[]];
}

// Wrap node text into display lines: honors explicit \n, then breaks long lines at WRAP_WIDTH.
// Works for CJK (break anywhere) and latin (prefer breaking at spaces).
function wrapNodeText(node: MindNode): string[] {
  const fontSize = node.style?.fontSize ?? 15;
  const fontWeight = node.style?.fontWeight ?? 400;
  const iconW = node.icon ? fontSize * 1.4 : 0;
  const cbW = node.checkbox !== undefined ? fontSize + CHECKBOX_GAP : 0;
  const wrapW = node.widthOverride ? Math.max(MIN_WIDTH, node.widthOverride) - PADDING_X * 2 - cbW : WRAP_WIDTH;
  const out: string[] = [];
  const paras = (node.text || " ").split("\n");
  paras.forEach((para, pIdx) => {
    const limit = wrapW - (pIdx === 0 ? iconW : 0);
    if (measureLine(para, fontSize, fontWeight) <= limit) {
      out.push(para);
      return;
    }
    let cur = "";
    let lastSpace = -1; // index in cur where we could break (after a space)
    for (const ch of para) {
      const test = cur + ch;
      if (measureLine(test, fontSize, fontWeight) > limit && cur) {
        if (lastSpace > 0 && /\s/.test(ch) === false) {
          // break at the last space for latin words
          out.push(cur.slice(0, lastSpace).trimEnd());
          cur = cur.slice(lastSpace).trimStart() + ch;
        } else {
          out.push(cur);
          cur = ch;
        }
        lastSpace = -1;
      } else {
        cur = test;
        if (/\s/.test(ch)) lastSpace = cur.length - 1;
      }
    }
    if (cur) out.push(cur);
  });
  return out.length ? out : [" "];
}

const IMG_MAX_W = 200; // max displayed image width inside a node
const IMG_TEXT_GAP = 6;

export interface NodeContent {
  width: number;
  height: number;
  imgW: number;
  imgH: number;
  lines: string[];
  hasText: boolean;
  lineH: number;
  fontSize: number;
  fontWeight: number;
  cbW: number; // reserved width for an interactive checkbox at the node's left (0 if none)
  textW: number; // 計測したテキスト最大幅（下線/取り消し線の描画に使用）
  lineWidths: number[]; // 各行の実テキスト幅（下線/取り消し線を行ごとに正しい長さで描画）
}

const CHECKBOX_GAP = 6; // gap between checkbox and text

// Single source of truth for a node's content layout (image on top + wrapped text below).
export function measureNode(node: MindNode): NodeContent {
  // root は theme.rootStyle(太字・大きめ)で描画されるため、計測も同じ font を使わないと幅不足になる。
  const isRoot = measureRootIds.has(node.id);
  const baseStyle = measureTheme ? (isRoot ? measureTheme.rootStyle : measureTheme.nodeStyle) : null;
  const fontSize = node.style?.fontSize ?? baseStyle?.fontSize ?? 15;
  const fontWeight = node.style?.fontWeight ?? baseStyle?.fontWeight ?? 400;
  const lineH = Math.round(fontSize * 1.4);
  const iconW = node.icon ? fontSize * 1.4 : 0;
  let lines: string[];
  let textW = 0;
  const lineWidths: number[] = [];
  if (node.runs?.length) {
    // リッチテキスト: per-run フォントで折り返し・計測（bold でも溢れない）
    const rlines = wrapRuns(node);
    lines = rlines.map((segs) => segs.map((s) => s.text).join(""));
    rlines.forEach((segs, i) => {
      const w = segs.reduce((a, s) => a + s.w, 0) + (i === 0 ? iconW : 0);
      lineWidths[i] = w;
      textW = Math.max(textW, w);
    });
  } else {
    lines = wrapNodeText(node);
    lines.forEach((ln, i) => {
      const w = measureLine(ln || " ", fontSize, fontWeight) + (i === 0 ? iconW : 0);
      lineWidths[i] = w;
      textW = Math.max(textW, w);
    });
  }
  const hasText = !(lines.length === 1 && lines[0].trim() === "");
  let imgW = 0, imgH = 0;
  if (node.image && node.image.w > 0) {
    const scale = node.image.scale ?? 1;
    imgW = Math.min(IMG_MAX_W, node.image.w) * scale; // 既定幅(≤200) × ユーザー倍率
    imgH = Math.round((imgW * node.image.h) / node.image.w);
  }
  const cbW = node.checkbox !== undefined ? fontSize + CHECKBOX_GAP : 0;
  // テキストは MAX_WIDTH で制限するが、画像はユーザー倍率で MAX_WIDTH を超えてもよい（最大500%対応）。
  const textBoxW = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, Math.ceil((hasText ? textW : 0) + cbW) + PADDING_X * 2));
  const imgBoxW = imgW > 0 ? Math.ceil(imgW + cbW) + PADDING_X * 2 : 0;
  const autoWidth = Math.max(MIN_WIDTH, textBoxW, imgBoxW);
  const width = node.widthOverride ? Math.max(MIN_WIDTH, node.widthOverride) : autoWidth;
  const textH = hasText ? lines.length * lineH : 0;
  const gap = imgH && textH ? IMG_TEXT_GAP : 0;
  const inner = imgH + gap + textH;
  const height = (inner > 0 ? inner : lineH) + PADDING_Y * 2;
  return { width, height, imgW, imgH, lines, hasText, lineH, fontSize, fontWeight, cbW, textW, lineWidths };
}

function estimateNodeSize(node: MindNode): { width: number; height: number } {
  const c = measureNode(node);
  return { width: c.width, height: c.height };
}

interface Placed {
  node: MindNode;
  x: number;
  y: number;
  depth: number;
  width: number;
  height: number;
  branchIndex: number;
  togglePos: { dx: number; dy: number };
}

type PlacedMap = Map<string, Placed>;

// orientation each layout type renders its *own* children with
function orientationOf(type: LayoutType): Orientation {
  switch (type) {
    case "org":
    case "org-up":
    case "org-both":
    case "tree-down":
    case "timeline-down":
    case "timeline-up":
      return "v";
    case "timeline":
    case "timeline-left":
    case "timeline-snake":
      return "timeline";
    case "fishbone":
    case "fishbone-left":
      return "fishbone";
    default:
      return "h";
  }
}

const TOGGLE_GAP = 8; // ノード端からトグル〇の中心までの距離 = 〇の半径(8)。縁にぴったり接する（隙間ゼロ）
const TOGGLE_RADIUS = 8; // トグル〇の半径（MindMapCanvas の r={8} と一致）。端からの総はみ出し = TOGGLE_GAP + TOGGLE_RADIUS

// レイアウトごとに、子ノードへの線が親から出る場所（=トグル〇の位置）を
// ノード中心からのオフセットで返す。connector() の出射点と一致させる。
function toggleAnchorFor(type: LayoutType, w: number, h: number): { dx: number; dy: number } {
  switch (type) {
    // 縦: 子は下側（線は下端から出る）— 組織図/下ツリー/下タイムライン
    case "org":
    case "org-both":
    case "tree-down":
    case "tree-both":
    case "timeline-down":
      return { dx: 0, dy: h / 2 + TOGGLE_GAP };
    // 縦: 子は上側（線は上端から出る）
    case "org-up":
    case "timeline-up":
      return { dx: 0, dy: -(h / 2 + TOGGLE_GAP) };
    // 横インデントツリー: 線は下端から、spine は親の near 端(+TREE_SPINE_OFFSET)に落ちる
    case "tree-right":
      return { dx: -(w / 2 - TREE_SPINE_OFFSET), dy: h / 2 + TOGGLE_GAP };
    case "tree-left":
      return { dx: w / 2 - TREE_SPINE_OFFSET, dy: h / 2 + TOGGLE_GAP };
    // 横: 子は左側（線は左端から出る）
    case "map-left":
    case "timeline-left":
      return { dx: -(w / 2 + TOGGLE_GAP), dy: 0 };
    // 横: 子は右側（線は右端から出る）— map-right/map-both/timeline/fishbone/snake/table/既定
    default:
      return { dx: w / 2 + TOGGLE_GAP, dy: 0 };
  }
}

type ConnStyle = "curve" | "elbow-v" | "elbow-h" | "bus-v" | "line";
function connStyleOf(type: LayoutType): ConnStyle {
  if (type === "map-right" || type === "map-left" || type === "map-both") return "curve";
  if (type === "fishbone" || type === "fishbone-left") return "line";
  if (type === "timeline" || type === "timeline-left") return "elbow-h";
  if (type === "timeline-snake") return "line"; // chain handles its own connectors
  if (type === "table-v" || type === "table-h") return "line"; // table cells share edges, no connectors
  // 組織図: T-bus connector (parent's bottom → horizontal bus → child's top)
  if (type === "org" || type === "org-up" || type === "org-both") return "bus-v";
  return "elbow-v"; // tree-*, tree-down, timeline-down/up
}

// ---- core: place a subtree rooted at `rootData` using `type`, honoring per-node layout overrides.
// Each function returns placed nodes only (relative coords, root at 0,0). Edges are generated
// once at the end from final positions, so they always connect correctly regardless of nesting.

function layoutSubtree(rootData: MindNode, type: LayoutType, depth: number, branchIndex: number): PlacedMap {
  switch (type) {
    case "map-both":
      return layoutBoth(rootData, depth, branchIndex, "map-right", "map-left", "center");
    case "tree-both":
      return layoutBoth(rootData, depth, branchIndex, "tree-right", "tree-left", "start");
    case "org-both":
      return layoutOrgBoth(rootData, depth, branchIndex);
    case "fishbone":
      return layoutFishbone(rootData, depth, branchIndex, 1);
    case "fishbone-left":
      return layoutFishbone(rootData, depth, branchIndex, -1);
    case "timeline":
      return layoutTimeline(rootData, depth, branchIndex, "h", 1);
    case "timeline-left":
      return layoutTimeline(rootData, depth, branchIndex, "h", -1);
    case "timeline-down":
      return layoutTimeline(rootData, depth, branchIndex, "v", 1);
    case "timeline-up":
      return layoutTimeline(rootData, depth, branchIndex, "v", -1);
    case "timeline-snake":
      return layoutSnake(rootData, depth, branchIndex);
    case "table-v":
      return layoutTable(rootData, depth, branchIndex, true);
    case "table-h":
      return layoutTable(rootData, depth, branchIndex, false);
    case "org":
      return layoutDirectional(rootData, "v", 1, type, depth, branchIndex, "center");
    case "org-up":
      return layoutDirectional(rootData, "v", -1, type, depth, branchIndex, "center");
    case "tree-down":
      return layoutDirectional(rootData, "v", 1, type, depth, branchIndex, "start");
    case "tree-right":
      return layoutDirectional(rootData, "h", 1, type, depth, branchIndex, "start");
    case "tree-left":
      return layoutDirectional(rootData, "h", -1, type, depth, branchIndex, "start");
    case "map-left":
      return layoutDirectional(rootData, "h", -1, type, depth, branchIndex, "center");
    default:
      return layoutDirectional(rootData, "h", 1, type, depth, branchIndex, "center");
  }
}

function placeRoot(placed: PlacedMap, rootData: MindNode, depth: number, branchIndex: number, type: LayoutType) {
  const rootSize = estimateNodeSize(rootData);
  placed.set(rootData.id, {
    node: rootData,
    x: 0,
    y: 0,
    depth,
    width: rootSize.width,
    height: rootSize.height,
    branchIndex,
    togglePos: toggleAnchorFor(type, rootSize.width, rootSize.height),
  });
  return rootSize;
}

// Lay out each direct child as its own subtree (which may switch layout), then slot the subtrees
// along the cross axis using their full bounding boxes so nothing overlaps.
function layoutDirectional(
  rootData: MindNode,
  orient: "h" | "v",
  sign: 1 | -1,
  type: LayoutType,
  depth: number,
  branchIndex: number,
  align: "center" | "start"
): PlacedMap {
  const placed: PlacedMap = new Map();
  const rootSize = placeRoot(placed, rootData, depth, branchIndex, type);

  const kids = rootData.collapsed ? [] : rootData.children;
  if (!kids.length) return placed;

  const childLayouts = kids.map((child, i) => {
    const childType = child.layout ?? type;
    const bi = depth === 0 ? i : branchIndex;
    const sub = layoutSubtree(child, childType, depth + 1, bi);
    return { child, sub, bounds: boundsOf(sub), cs: estimateNodeSize(child) };
  });

  const elbow = connStyleOf(type).startsWith("elbow");
  // 横ツリー(tree-right/left/both): 子は親の「下」に並ぶので、横コネクタを親ノード幅に依存しない
  // 固定幅にできる（親の下端中央から出して、子の左端まで H_TREE_LEVEL_GAP の一定距離）。
  const horizTree = orient === "h" && align === "start" && elbow;
  // ツリーマップ(横, elbow)は親→子の横コネクタを短めにして詰める。マインドマップ(curve)は従来通り。
  const levelGap = orient === "h" ? (elbow ? H_TREE_LEVEL_GAP : H_LEVEL_GAP) : V_LEVEL_GAP;
  const slotGap = orient === "h" ? (elbow ? 8 : 14) : 26;
  const crossExtents = childLayouts.map(({ bounds }) =>
    orient === "h" ? bounds.maxY - bounds.minY : bounds.maxX - bounds.minX
  );
  // 兄弟間は基本 slotGap。枠の縁(メンバーシップが変わる隙間)だけ、枠線(BOUNDARY_PAD)が
  // 隣ノードに被らないようクリアランスを加算する。内側は slotGap のまま均等。
  const idSets = childLayouts.map(({ sub }) => subtreeBoundaryIds(sub));
  const EDGE_CLEAR = 4; // 枠線と隣（枠線 or ノード）の目標すき間（実値）
  const sameSet = (a: Set<string>, b: Set<string>) => a.size === b.size && [...a].every((x) => b.has(x));
  const parentBoundaried = nodeBoundaryKey.has(rootData.id);
  // 先頭子の「自身の」枠だけが親の真下に張り出す。子孫の枠(idSets=subtree)は無関係なので node 単位で判定。
  const firstChildId = childLayouts[0]?.child.id;
  const firstChildKey = firstChildId ? nodeBoundaryKey.get(firstChildId) : undefined;
  const firstChildBoundaried = !!firstChildKey;
  const firstChildLabeled = firstChildKey ? firstChildKey.split(",").some((id) => boundaryLabeled.has(id)) : false;
  const gaps = childLayouts.map(({ child, bounds, cs }, i) => {
    // 基本の隙間（枠線クリアランス込み）
    let base = slotGap;
    if (i + 1 < idSets.length) {
      const a = idSets[i], b = idSets[i + 1];
      if (!sameSet(a, b)) {
        // この隙間に張り出す枠線の数（両側が別々の枠なら 2、片側だけなら 1）
        const frames = (a.size ? 1 : 0) + (b.size ? 1 : 0);
        // orient h(縦積み)では、下側(b)で新たに始まる枠がラベル付きなら、上に伸びるラベル分を確保
        let labelExtra = 0;
        if (orient === "h") {
          for (const bid of b) if (!a.has(bid) && boundaryLabeled.has(bid)) labelExtra = BOUNDARY_LABEL_H;
        }
        base = frames * BOUNDARY_PAD + EDGE_CLEAR + labelExtra;
      }
    }
    // 横ツリー(縦積み)では、子ありノードの下辺に子数トグル〇が出る。畳むと〇が下辺から
    // (TOGGLE_GAP+半径) はみ出し、直下の兄弟に被る。はみ出す分だけこのノードの下の隙間を広げる。
    // 展開中は子が下に伸びて bounds.maxY が十分下にあるため overhang=0 となり広がらない。
    if (horizTree && child.children.length > 0) {
      const overhang = cs.height / 2 + TOGGLE_GAP + TOGGLE_RADIUS - bounds.maxY;
      if (overhang > 0) base = Math.max(base, overhang + EDGE_CLEAR);
    }
    return base;
  });
  const totalCross = crossExtents.reduce((a, b) => a + b, 0) + gaps.slice(0, -1).reduce((a, b) => a + b, 0);
  // "start": stack the children block starting at the parent's NEAR edge (bottom edge for a
  // horizontal tree, right edge for a vertical tree) so every child sits BELOW / AFTER the parent.
  // The connector then drops straight down from the parent's bottom-center and branches into each
  // child — the Edrawmind logic-chart look. (Earlier this centered the first child on the parent,
  // which left the first child level with the parent and produced an ugly side-branch.)
  // "center": center the whole block on the parent (mindmap / org chart style).
  let crossCursor = align === "start" ? (orient === "h" ? rootSize.height : rootSize.width) / 2 : -totalCross / 2;
  // 横ツリー: 親下端→先頭子上端のクロス距離。基本 slotGap。親 or 先頭子が枠を持つ場合は
  // 親枠の下端と子枠の上端が重ならないよう枠線(BOUNDARY_PAD)分を加える。
  if (horizTree) {
    crossCursor += slotGap;
    const parentUp = parentBoundaried ? BOUNDARY_PAD : 0;
    // 先頭子の枠が上に伸びる分。ラベル付きなら BOUNDARY_LABEL_H も加える。
    const childUp = firstChildBoundaried ? BOUNDARY_PAD + (firstChildLabeled ? BOUNDARY_LABEL_H : 0) : 0;
    if (parentUp || childUp) crossCursor += parentUp + childUp + EDGE_CLEAR;
  }
  // Children are aligned by their LEADING EDGE (the edge facing the parent), not their centers,
  // so wide/tall nodes don't extend back toward the parent and overlap the connector spine.
  // 横ツリーは親幅に依存しない固定幅(levelGap)。それ以外は親の half-size + gap で親をクリアする。
  // 横ツリー: spine が親の near 端 + TREE_SPINE_OFFSET にあるため、spine→子 near edge を
  // H_TREE_LEVEL_GAP に保つには lead を補正する。親中心 → 子 near edge = (rootSize.width/2 - TREE_SPINE_OFFSET) を引いた値。
  // 横ツリー: spine→子 near edge を H_TREE_LEVEL_GAP (50px) に固定。
  // 親が広い場合は子が親の X 範囲内に位置することがあるが、子は Y 軸下方向に並ぶので視覚OK。
  // 親子間(深さ方向)の距離は枠の有無に関わらず一定に保つ（ノードごとに距離が変わらないように）。
  const lead = horizTree
    ? levelGap - (rootSize.width / 2 - TREE_SPINE_OFFSET)
    : (orient === "h" ? rootSize.width : rootSize.height) / 2 + levelGap;

  childLayouts.forEach(({ sub, bounds }, i) => {
    const crossSize = crossExtents[i];
    const crossCenter = crossCursor + crossSize / 2;
    crossCursor += crossSize + gaps[i];
    const boundsCenterCross = orient === "h" ? (bounds.minY + bounds.maxY) / 2 : (bounds.minX + bounds.maxX) / 2;
    if (orient === "h") {
      // Place the sub-tree's NEAR edge (in main-axis) at `lead` — not the child node's edge.
      // If the child uses an inverted sub-layout (e.g. map-left below a map-right parent),
      // its bounding box extends back toward the parent; using the child width here would
      // let that backflow overlap siblings / the parent's connector.
      const cx = sign > 0 ? lead - bounds.minX : -lead - bounds.maxX;
      translate(sub, cx, crossCenter - boundsCenterCross);
    } else {
      const cy = sign > 0 ? lead - bounds.minY : -lead - bounds.maxY;
      translate(sub, crossCenter - boundsCenterCross, cy);
    }
    sub.forEach((p, k) => placed.set(k, p));
  });

  return placed;
}

// Symmetric two-sided layouts: half of the children go right (rightType), the other half left
// (leftType). Children alternate by index so both sides stay roughly balanced.
function layoutBoth(
  rootData: MindNode,
  depth: number,
  branchIndex: number,
  rightType: LayoutType,
  leftType: LayoutType,
  align: "center" | "start"
): PlacedMap {
  const kids = rootData.collapsed ? [] : rootData.children;
  const right = kids.filter((_, i) => i % 2 === 0);
  const left = kids.filter((_, i) => i % 2 === 1);
  const r = layoutDirectional({ ...rootData, children: right }, "h", 1, rightType, depth, branchIndex, align);
  const l = layoutDirectional({ ...rootData, children: left }, "h", -1, leftType, depth, branchIndex, align);
  // 横の両ツリー(tree-both): 片側用の lead は親が横長だと負になり、子が親の真下(中央寄り)に来る。
  // 単独ツリーでは意図的だが、両ツリーでは左右が中央で交差して重なる。各サイドを親の外側へ
  // 押し出し、右枝は中央より右・左枝は中央より左に分離する（root は動かさない）。
  if (rightType === "tree-right") {
    const clr = estimateNodeSize(rootData).width / 2 + TREE_SPINE_OFFSET; // 中央からの最小クリアランス
    const pushSide = (m: PlacedMap, dir: 1 | -1) => {
      let minX = Infinity, maxX = -Infinity;
      m.forEach((p, k) => {
        if (k === rootData.id) return;
        minX = Math.min(minX, p.x - p.width / 2);
        maxX = Math.max(maxX, p.x + p.width / 2);
      });
      if (!isFinite(minX)) return;
      const dx = dir > 0 ? (minX < clr ? clr - minX : 0) : (maxX > -clr ? -clr - maxX : 0);
      if (dx) m.forEach((p, k) => { if (k !== rootData.id) p.x += dx; });
    };
    pushSide(r, 1);
    pushSide(l, -1);
  }
  const placed: PlacedMap = new Map(r);
  l.forEach((v, k) => {
    if (k !== rootData.id) placed.set(k, v);
  });
  return placed;
}

// 組織図(上下): half of the children go below the root, the other half above. Children
// alternate by index so both columns stay balanced.
function layoutOrgBoth(rootData: MindNode, depth: number, branchIndex: number): PlacedMap {
  const kids = rootData.collapsed ? [] : rootData.children;
  const down = kids.filter((_, i) => i % 2 === 0);
  const up = kids.filter((_, i) => i % 2 === 1);
  const d = layoutDirectional({ ...rootData, children: down }, "v", 1, "org", depth, branchIndex, "center");
  const u = layoutDirectional({ ...rootData, children: up }, "v", -1, "org-up", depth, branchIndex, "center");
  const placed: PlacedMap = new Map(d);
  u.forEach((v, k) => {
    if (k !== rootData.id) placed.set(k, v);
  });
  return placed;
}

function layoutFishbone(rootData: MindNode, depth: number, branchIndex: number, dir: 1 | -1): PlacedMap {
  const placed: PlacedMap = new Map();
  placeRoot(placed, rootData, depth, branchIndex, dir > 0 ? "fishbone" : "fishbone-left");
  const kids = rootData.collapsed ? [] : rootData.children;
  const SPINE_STEP = 250;
  kids.forEach((child, i) => {
    const up = i % 2 === 0;
    const ax = (i + 1) * SPINE_STEP * dir;
    const bi = depth === 0 ? i : branchIndex;
    const childType = child.layout ?? "org"; // ribs go vertical by default
    const sub = layoutSubtree(child, childType, depth + 1, bi);
    const b = boundsOf(sub);
    const dy = up ? -130 - b.maxY : 130 - b.minY;
    translate(sub, ax, dy);
    sub.forEach((v, k) => placed.set(k, v));
  });
  return placed;
}

// Timeline = CHAIN. The root + every direct child sit on a single axis line; each chain link
// is connected to the next with a straight segment. Sub-trees (grand-children and deeper) of
// a chain node branch off perpendicular to the chain (horizontal chain → sub-tree drops down
// with tree-down; vertical chain → sub-tree extends right with tree-right).
//
// `dir` = +1 grows right/down from the root; -1 grows left/up.
function layoutTimeline(rootData: MindNode, depth: number, branchIndex: number, orient: "h" | "v", dir: 1 | -1): PlacedMap {
  const placed: PlacedMap = new Map();
  const typeId: LayoutType =
    orient === "h" ? (dir > 0 ? "timeline" : "timeline-left") : (dir > 0 ? "timeline-down" : "timeline-up");
  const rootSize = placeRoot(placed, rootData, depth, branchIndex, typeId);
  const kids = rootData.collapsed ? [] : rootData.children;
  if (!kids.length) return placed;

  const CHAIN_GAP = 36;
  // sub-tree default layout for each chain child's descendants
  const subDefault: LayoutType = orient === "h" ? "tree-down" : "tree-right";

  // cursor = signed position of the last placed edge on the chain axis (start at root's edge)
  let cursor = (orient === "h" ? rootSize.width / 2 : rootSize.height / 2) * dir;

  kids.forEach((child, i) => {
    const bi = depth === 0 ? i : branchIndex;
    const sub = layoutSubtree(child, child.layout ?? subDefault, depth + 1, bi);
    const childPlaced = sub.get(child.id);
    if (!childPlaced) return;
    // Advance the chain cursor by the SUB-TREE's full bbox on the chain axis, not just the
    // chain node's own width — otherwise neighboring sub-trees overlap when descendants are
    // wider/taller than their chain node.
    const b = boundsOf(sub);
    if (orient === "h") {
      const leadFromChild = childPlaced.x - b.minX;       // sub-tree extent on the leading side of the chain node
      const trailFromChild = b.maxX - childPlaced.x;      // and on the trailing side
      const targetX = dir > 0 ? cursor + CHAIN_GAP + leadFromChild : cursor - CHAIN_GAP - leadFromChild;
      translate(sub, targetX - childPlaced.x, 0 - childPlaced.y);
      cursor = dir > 0 ? targetX + trailFromChild : targetX - trailFromChild;
    } else {
      const leadFromChild = childPlaced.y - b.minY;
      const trailFromChild = b.maxY - childPlaced.y;
      const targetY = dir > 0 ? cursor + CHAIN_GAP + leadFromChild : cursor - CHAIN_GAP - leadFromChild;
      translate(sub, 0 - childPlaced.x, targetY - childPlaced.y);
      cursor = dir > 0 ? targetY + trailFromChild : targetY - trailFromChild;
    }
    sub.forEach((v, k) => placed.set(k, v));
  });
  return placed;
}

// 時系列 (snake): root → child1 → child2 → ... in a single chain that flows right, wraps
// down at the right edge, flows left, wraps down at the left edge, and so on (boustrophedon).
// Each chain child's own sub-tree hangs BELOW it in outline (tree-down) style. Chain edges
// are emitted as extras (sibling-to-sibling) by buildEdges since the data model has all
// chain children as siblings under the root.
const SNAKE_CHAIN_GAP = 32;     // horizontal gap between adjacent chain nodes
const SNAKE_ROW_BASE_GAP = 36;  // extra vertical padding between rows on top of the row's max sub-tree reach
const SNAKE_MAX_W = 1500;       // approximate max row width before wrapping
function layoutSnake(rootData: MindNode, depth: number, branchIndex: number): PlacedMap {
  const placed: PlacedMap = new Map();
  const rootSize = placeRoot(placed, rootData, depth, branchIndex, "timeline-snake");
  const kids = rootData.collapsed ? [] : rootData.children;
  if (!kids.length) return placed;

  // Pre-layout every chain child's sub-tree, shifted so the chain node sits at (0,0).
  // We need `reachBelow` (how far the sub-tree drops under the chain node) so the next row
  // can be placed below it without overlap.
  const subs = kids.map((child, i) => {
    const bi = depth === 0 ? i : branchIndex;
    const sub = layoutSubtree(child, child.layout ?? "tree-down", depth + 1, bi);
    const cp = sub.get(child.id)!;
    sub.forEach((p) => { p.x -= cp.x; p.y -= cp.y; });
    const b = boundsOf(sub);
    // lx / rx = sub-tree horizontal extent on the LEFT / RIGHT side of the chain node
    // (using bbox, not just the chain node width) — otherwise wider descendants overlap neighbors.
    return {
      sub,
      lx: -b.minX,
      rx: b.maxX,
      ch: cp.height,
      reachBelow: Math.max(0, b.maxY - cp.height / 2),
    };
  });

  // Walk the snake. `leadEdge` = signed x of the trailing edge of the last placed chain
  // node (the side the next node will continue from). `rowReach` = max distance from this
  // row's y to the bottom of any sub-tree in this row.
  const chainPos: { x: number; y: number }[] = [{ x: 0, y: 0 }]; // index 0 = root
  let dir: 1 | -1 = 1;
  let leadEdge = rootSize.width / 2;
  let curY = 0;
  let rowReach = rootSize.height / 2;

  for (let i = 0; i < kids.length; i++) {
    const s = subs[i];
    const leadReach = dir > 0 ? s.lx : s.rx;   // sub-tree extent facing the previous chain node
    const trailReach = dir > 0 ? s.rx : s.lx;  // and on the opposite side (becomes next leadEdge)
    const candidate = leadEdge + dir * (SNAKE_CHAIN_GAP + leadReach);
    const farEdge = candidate + dir * trailReach;
    const exceed = dir > 0 ? farEdge > SNAKE_MAX_W : farEdge < 0;

    if (exceed) {
      curY += rowReach + SNAKE_ROW_BASE_GAP + s.ch / 2;
      const newDir = (-dir) as 1 | -1;
      const newTrail = newDir > 0 ? s.rx : s.lx;
      const newLead = newDir > 0 ? s.lx : s.rx;
      const newCenter = leadEdge - newDir * newTrail;
      dir = newDir;
      chainPos.push({ x: newCenter, y: curY });
      leadEdge = newCenter + newDir * newLead;
      rowReach = s.ch / 2 + s.reachBelow;
    } else {
      chainPos.push({ x: candidate, y: curY });
      leadEdge = farEdge;
      rowReach = Math.max(rowReach, s.ch / 2 + s.reachBelow);
    }
  }

  // place each chain child's pre-laid-out sub-tree at its assigned chain position
  kids.forEach((_, i) => {
    const target = chainPos[i + 1];
    subs[i].sub.forEach((p, k) => {
      placed.set(k, { ...p, x: p.x + target.x, y: p.y + target.y });
    });
  });
  return placed;
}

// ツリーテーブル: nested-grid table. Each node's cell spans the rows of its descendants and
// stretches across any unused depth columns. `vertical = true` lays the table out with depth
// growing rightward (root is the leftmost column); `false` rotates 90° (depth grows down).
function layoutTable(rootData: MindNode, depth: number, branchIndex: number, vertical: boolean): PlacedMap {
  const placed: PlacedMap = new Map();
  const CELL_LONG = 180;                 // depth 軸の1ステップの既定サイズ
  const ROW_H = vertical ? 56 : 180;     // 縦テーブル=行の高さ / 横テーブル=depth(縦)の1段の高さ
  const MIN_X = 60;                       // 横方向セル幅の下限
  const leaves = (n: MindNode): number => {
    if (n.collapsed || !n.children.length) return 1;
    return n.children.reduce((s, c) => s + leaves(c), 0);
  };
  const maxDepth = (n: MindNode): number => {
    if (n.collapsed || !n.children.length) return 0;
    return 1 + Math.max(...n.children.map(maxDepth));
  };
  const totalCols = maxDepth(rootData) + 1;
  const totalRows = leaves(rootData);

  // 全セルに col / row / span を割り当て（pre-walk）
  type Cell = { n: MindNode; col: number; row: number; lcount: number; spanCols: number; bi: number };
  const cells: Cell[] = [];
  const pre = (n: MindNode, col: number, row: number, bi: number) => {
    const lcount = leaves(n);
    const spanCols = (n.collapsed || !n.children.length) ? totalCols - col : 1;
    cells.push({ n, col, row, lcount, spanCols, bi });
    if (!n.collapsed) {
      let cur = row;
      n.children.forEach((c, i) => { pre(c, col + 1, cur, col === 0 ? i : bi); cur += leaves(c); });
    }
  };
  pre(rootData, 0, 0, branchIndex);

  // 横方向(x)の帯幅を内容に合わせる。縦テーブルは depth 列、横テーブルは leaf 列が x 帯。
  const numX = vertical ? totalCols : totalRows;
  const xBandOf = (c: Cell) => (vertical ? { start: c.col, span: c.spanCols } : { start: c.row, span: c.lcount });
  const xW: number[] = new Array(numX).fill(vertical ? CELL_LONG : MIN_X);
  for (const c of cells) {
    const { start, span } = xBandOf(c);
    const w = measureNode(c.n).width;
    for (let i = start; i < start + span; i++) xW[i] = Math.max(xW[i], Math.ceil(w / span));
  }
  const xPos: number[] = [0];
  for (let i = 0; i < numX; i++) xPos[i + 1] = xPos[i] + xW[i];

  // 縦方向(y)の帯高。既定は ROW_H だが、画像など背の高いノードが収まるよう内容に合わせて広げる。
  // 縦テーブルは leaf(row) が y 帯、横テーブルは depth(col) が y 帯（x 帯と対）。
  const numY = vertical ? totalRows : totalCols;
  const yBandOf = (c: Cell) => (vertical ? { start: c.row, span: c.lcount } : { start: c.col, span: c.spanCols });
  const yH: number[] = new Array(numY).fill(ROW_H);
  for (const c of cells) {
    const { start, span } = yBandOf(c);
    const h = measureNode(c.n).height;
    for (let i = start; i < start + span; i++) yH[i] = Math.max(yH[i], Math.ceil(h / span));
  }
  const yPos: number[] = [0];
  for (let i = 0; i < numY; i++) yPos[i + 1] = yPos[i] + yH[i];

  for (const c of cells) {
    const { start: xs, span: xspan } = xBandOf(c);
    const xExtent = xPos[xs + xspan] - xPos[xs];
    const xCenter = xPos[xs] + xExtent / 2;
    const { start: ys, span: yspan } = yBandOf(c);
    const yExtent = yPos[ys + yspan] - yPos[ys];
    const yCenter = yPos[ys] + yExtent / 2;
    placed.set(c.n.id, {
      node: c.n,
      x: xCenter,
      y: yCenter,
      depth: depth + c.col,
      width: xExtent,
      height: yExtent,
      branchIndex: c.col === 0 ? -1 : c.bi,
      togglePos: toggleAnchorFor(vertical ? "table-v" : "table-h", xExtent, yExtent),
    });
  }
  // recenter so the table is centered around (0,0) like other layouts
  const b = boundsOf(placed);
  translate(placed, -(b.minX + b.maxX) / 2, -(b.minY + b.maxY) / 2);
  return placed;
}

function translate(placed: PlacedMap, dx: number, dy: number) {
  placed.forEach((p) => {
    p.x += dx;
    p.y += dy;
  });
}

// Per-node 枠で囲む (boundary) signature: nodeId -> sorted-joined boundary ids the node belongs to.
// 枠の縁(メンバーシップが変わる隙間)にだけクリアランスを足し、枠線と隣ノードの距離を確保する。
let nodeBoundaryKey: Map<string, string> = new Map();
let boundaryLabeled: Set<string> = new Set(); // ラベル(テキスト)付き boundary の id
// measureNode が root/通常ノードを theme の font で正しく計測するための参照（layoutMindMap で設定）
let measureTheme: MindTheme | null = null;
let measureRootIds: Set<string> = new Set(); // メインroot + フローティングroot（rootStyle で描画される）
// subtree が属する boundary id の集合
function subtreeBoundaryIds(sub: PlacedMap): Set<string> {
  const out = new Set<string>();
  if (!nodeBoundaryKey.size) return out;
  for (const id of sub.keys()) {
    const k = nodeBoundaryKey.get(id);
    if (k) for (const bid of k.split(",")) out.add(bid);
  }
  return out;
}

// サブツリーの外形。ノードの矩形だけでなく、子数トグル〇のはみ出しも含める。
// 〇はノードの外側（横ツリーなら下、マインドマップなら左右）に描かれるため、
// 含めないと外形が実際より小さくなり、隣のサブツリーと重なる。
// 特に「展開された子の、末端にある子孫の〇」は親の外形からこぼれやすい。
function boundsOf(placed: PlacedMap) {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  placed.forEach((p) => {
    minX = Math.min(minX, p.x - p.width / 2);
    maxX = Math.max(maxX, p.x + p.width / 2);
    minY = Math.min(minY, p.y - p.height / 2);
    maxY = Math.max(maxY, p.y + p.height / 2);
    // 〇は子を持つノードにだけ描かれる（MindMapCanvas の描画条件と一致させる）。
    if (p.node.children.length > 0) {
      const cx = p.x + p.togglePos.dx;
      const cy = p.y + p.togglePos.dy;
      minX = Math.min(minX, cx - TOGGLE_RADIUS);
      maxX = Math.max(maxX, cx + TOGGLE_RADIUS);
      minY = Math.min(minY, cy - TOGGLE_RADIUS);
      maxY = Math.max(maxY, cy + TOGGLE_RADIUS);
    }
  });
  return { minX, maxX, minY, maxY };
}

// Connector between two placed nodes. Style chosen by the parent's layout:
//  - curve  : smooth S-curve (mind maps)
//  - elbow-v: drop vertically from parent, rounded corner, then horizontal to child (tree/org)
//  - elbow-h: horizontal from parent, rounded corner, then to child (horizontal timeline)
//  - line   : straight segment (fishbone ribs)
function connector(p: Placed, c: Placed, style: ConnStyle, sharp: boolean, treeH = false, treeDir?: 1 | -1): string {
  const dx = c.x - p.x;
  const dy = c.y - p.y;

  if (style === "line") {
    const len = Math.hypot(dx, dy) || 1;
    const sx = p.x + (dx / len) * (p.width / 2);
    const sy = p.y + (dy / len) * (p.height / 2);
    const tx = c.x - (dx / len) * (c.width / 2);
    const ty = c.y - (dy / len) * (c.height / 2);
    return `M${sx},${sy} L${tx},${ty}`;
  }

  // a "sharp" theme renders mind-map curves as right-angle elbows too
  let s = style;
  if (sharp && s === "curve") s = Math.abs(dx) >= Math.abs(dy) ? "elbow-h" : "elbow-v";

  if (s === "bus-v") {
    // 組織図: parent's bottom (or top, if dy<0) → horizontal bus midway → child's top (or bottom).
    // Children always enter from their top/bottom edge — never from the side.
    const down = dy >= 0;
    const sy = p.y + (down ? p.height / 2 : -p.height / 2);
    const ty = c.y + (down ? -c.height / 2 : c.height / 2);
    const busY = (sy + ty) / 2;
    const r = sharp ? 0 : Math.min(8, Math.abs(c.x - p.x) / 2, Math.abs(busY - sy) / 2, Math.abs(ty - busY) / 2);
    if (r < 2 || Math.abs(c.x - p.x) < 1) {
      // child directly below/above the parent → straight vertical line, no bus segment
      return `M${p.x},${sy} L${p.x},${busY} L${c.x},${busY} L${c.x},${ty}`;
    }
    const dirX = c.x > p.x ? 1 : -1;
    const dirY = down ? 1 : -1;
    // rounded corners at the two bus joints so the bus looks like a tidy T
    return (
      `M${p.x},${sy} L${p.x},${busY - dirY * r}` +
      ` Q${p.x},${busY} ${p.x + dirX * r},${busY}` +
      ` L${c.x - dirX * r},${busY}` +
      ` Q${c.x},${busY} ${c.x},${busY + dirY * r}` +
      ` L${c.x},${ty}`
    );
  }

  if (s === "elbow-v") {
    // exit parent's bottom/top, vertical run, corner, horizontal into child's side
    const down = dy >= 0;
    const sy = p.y + (down ? p.height / 2 : -p.height / 2);
    // 横ツリーは effType で方向を固定 (lead<0 で c.x が p.x より左に来ても反転しない)
    const dirX = treeDir ?? (c.x >= p.x ? 1 : -1);
    const tx = c.x + (dirX > 0 ? -c.width / 2 : c.width / 2);
    const ty = c.y;
    // 横ツリーは spine を子と逆側へ少し寄せる（右ツリー→左寄り / 左ツリー→右寄り）。縦(tree-down等)は中央のまま。
    // 横ツリーは親の左端(右ツリー)/右端(左ツリー)から固定オフセットに spine を置く。
    // 親ノード幅が変わってもコネクタ位置が一定 → 全階層で揃った見た目になる。
    // 両ツリー(treeDir未定義)は左右の子で spine がずれないよう中央(=中央下端)を起点にする。
    const spineX = treeH && treeDir !== undefined ? p.x - dirX * (p.width / 2 - TREE_SPINE_OFFSET) : p.x;
    const r = sharp ? 0 : Math.min(12, Math.abs(c.x - spineX) / 2, Math.abs(ty - sy) / 2);
    if (r < 2) return `M${spineX},${sy} L${spineX},${ty} L${tx},${ty}`; // sharp / aligned → hard corner
    const dirY = down ? 1 : -1;
    return `M${spineX},${sy} L${spineX},${ty - dirY * r} Q${spineX},${ty} ${spineX + dirX * r},${ty} L${tx},${ty}`;
  }

  if (s === "elbow-h") {
    const right = dx >= 0;
    const sx = p.x + (right ? p.width / 2 : -p.width / 2);
    const ty = c.y;
    const tyTo = c.y + (dy >= 0 ? -c.height / 2 : c.height / 2);
    const r = sharp ? 0 : Math.min(12, Math.abs(c.x - p.x) / 2, Math.abs(ty - p.y) / 2);
    if (r < 2) return `M${sx},${p.y} L${c.x},${p.y} L${c.x},${tyTo}`; // sharp / aligned → hard corner
    const dirX = right ? 1 : -1;
    const dirY = ty >= p.y ? 1 : -1;
    return `M${sx},${p.y} L${c.x - dirX * r},${p.y} Q${c.x},${p.y} ${c.x},${p.y + dirY * r} L${c.x},${tyTo}`;
  }

  // curve (mind map): always exit from the parent's left/right edge, regardless of where
  // the child sits vertically. The old auto-detect (|dx| vs |dy|) made connectors leak out
  // of the parent's top/bottom whenever there were enough siblings to push a child far
  // above/below the parent — visible as a sibling that "starts from the wrong edge".
  const right = dx >= 0;
  const sx = p.x + (right ? p.width / 2 : -p.width / 2);
  const tx = c.x + (right ? -c.width / 2 : c.width / 2);
  const mx = (sx + tx) / 2;
  return `M${sx},${p.y} C${mx},${p.y} ${mx},${c.y} ${tx},${c.y}`;
}

// Apply manual drag offsets: shift each offset node's whole subtree. Parent-before-child order
// so nested offsets accumulate. Overlap is allowed here (user-driven free positioning).
function applyOffsets(node: MindNode, placed: PlacedMap) {
  if (node.offset && (node.offset.dx || node.offset.dy)) {
    const shift = (n: MindNode) => {
      const p = placed.get(n.id);
      if (p) {
        p.x += node.offset!.dx;
        p.y += node.offset!.dy;
      }
      if (!n.collapsed) n.children.forEach(shift);
    };
    shift(node);
  }
  if (!node.collapsed) node.children.forEach((c) => applyOffsets(c, placed));
}

// あるノードの「子レイアウト」に使われる実効レイアウト種別を求める（layout の継承規則に準拠）。
export function effectiveLayoutType(doc: MindDoc, nodeId: string): LayoutType {
  const rootEff: LayoutType = doc.root.layout ?? doc.layout ?? "map-right";
  const dfs = (n: MindNode, eff: LayoutType): LayoutType | null => {
    const myEff = n.layout ?? eff;
    if (n.id === nodeId) return myEff;
    for (const c of n.children) { const r = dfs(c, myEff); if (r) return r; }
    return null;
  };
  if (doc.root.id === nodeId) return rootEff;
  for (const c of doc.root.children) { const r = dfs(c, rootEff); if (r) return r; }
  for (const f of doc.floating ?? []) { const r = dfs(f, f.layout ?? "map-right"); if (r) return r; }
  return rootEff;
}

// 兄弟ノードが縦に積まれるレイアウトか（true=縦積み→挿入線は横 / false=横並び→挿入線は縦）。
export function isSiblingStackVertical(type: LayoutType): boolean {
  switch (type) {
    case "org": case "org-up": case "org-both":
    case "tree-down":
    case "timeline": case "timeline-left":
    case "table-h":
    case "fishbone": case "fishbone-left":
      return false;
    default:
      return true; // map-*, tree-right/left/both, timeline-down/up, table-v など
  }
}

// ドラッグ中のプレビュー用: 親ノードの実効レイアウトに沿ったコネクタ path を返す。
export function previewConnectorPath(
  doc: MindDoc,
  parent: LaidOutNode,
  to: { x: number; y: number; width: number; height: number },
  sharp = false
): string {
  const effType = effectiveLayoutType(doc, parent.node.id);
  const style = connStyleOf(effType);
  const treeDir: 1 | -1 | undefined = effType === "tree-right" ? 1 : effType === "tree-left" ? -1 : undefined;
  const p: Placed = { node: parent.node, x: parent.x, y: parent.y, depth: parent.depth, width: parent.width, height: parent.height, branchIndex: parent.branchIndex, togglePos: parent.togglePos };
  const c: Placed = { node: parent.node, x: to.x, y: to.y, depth: parent.depth + 1, width: to.width, height: to.height, branchIndex: 0, togglePos: { dx: 0, dy: 0 } };
  return connector(p, c, style, sharp, style === "elbow-v", treeDir);
}

// Walk the (visible) tree and connect every parent to each child from final positions.
// `effType` is the parent's effective layout (used to pick curved vs elbow connectors).
function buildEdges(node: MindNode, effType: LayoutType, placed: PlacedMap, edges: LaidOutEdge[], sharp: boolean) {
  if (node.collapsed) return;
  // Tables share cell edges — no separate connectors. (Sub-tables of the same type also skip.)
  if (effType === "table-v" || effType === "table-h") {
    // recurse only so per-node layout overrides under the table still work
    for (const child of node.children) buildEdges(child, child.layout ?? effType, placed, edges, sharp);
    return;
  }
  // 時系列(snake): the visual line is a sibling CHAIN (root → c1 → c2 → ...) — not a fan.
  // Same-row edges → straight line; row-wrap edges → U-curve bulging out the row's far edge.
  if (effType === "timeline-snake") {
    const chain = [node, ...node.children];
    for (let i = 0; i + 1 < chain.length; i++) {
      const a = placed.get(chain[i].id);
      const b = placed.get(chain[i + 1].id);
      if (!a || !b) continue;
      const sameRow = Math.abs(a.y - b.y) < 4;
      let path: string;
      if (sameRow) {
        const right = b.x >= a.x;
        const sx = a.x + (right ? a.width / 2 : -a.width / 2);
        const tx = b.x + (right ? -b.width / 2 : b.width / 2);
        path = `M${sx},${a.y} L${tx},${b.y}`;
      } else {
        // wrap: detect which side the row hit. After a same-row segment going right, the
        // wrap happens at the right edge; going left → left edge. For the very first edge
        // (root → c1) with different y (unusual), fall back to looking at b.
        let side: "right" | "left" = "right";
        if (i > 0) {
          const prev = placed.get(chain[i - 1].id);
          if (prev) side = a.x >= prev.x ? "right" : "left";
        } else {
          side = b.x >= a.x ? "right" : "left";
        }
        const BULGE = 80;
        if (side === "right") {
          const sx = a.x + a.width / 2;
          const tx = b.x + b.width / 2;
          const cx = Math.max(sx, tx) + BULGE;
          path = `M${sx},${a.y} C${cx},${a.y} ${cx},${b.y} ${tx},${b.y}`;
        } else {
          const sx = a.x - a.width / 2;
          const tx = b.x - b.width / 2;
          const cx = Math.min(sx, tx) - BULGE;
          path = `M${sx},${a.y} C${cx},${a.y} ${cx},${b.y} ${tx},${b.y}`;
        }
      }
      edges.push({ id: `${chain[i].id}-${chain[i + 1].id}`, branchIndex: b.branchIndex, path, color: chain[i + 1].style?.lineColor });
    }
    // recurse on each chain child's own subtree (default: tree-down outline)
    for (const child of node.children) buildEdges(child, child.layout ?? "tree-down", placed, edges, sharp);
    return;
  }
  // タイムライン (right/left/down/up): same chain idea as snake but a single row/column with
  // straight segments between adjacent chain nodes. Sub-trees branch perpendicular.
  if (effType === "timeline" || effType === "timeline-left" || effType === "timeline-down" || effType === "timeline-up") {
    const horizontal = effType === "timeline" || effType === "timeline-left";
    const chain = [node, ...node.children];
    for (let i = 0; i + 1 < chain.length; i++) {
      const a = placed.get(chain[i].id);
      const b = placed.get(chain[i + 1].id);
      if (!a || !b) continue;
      let path: string;
      if (horizontal) {
        const right = b.x >= a.x;
        const sx = a.x + (right ? a.width / 2 : -a.width / 2);
        const tx = b.x + (right ? -b.width / 2 : b.width / 2);
        path = `M${sx},${a.y} L${tx},${b.y}`;
      } else {
        const down = b.y >= a.y;
        const sy = a.y + (down ? a.height / 2 : -a.height / 2);
        const ty = b.y + (down ? -b.height / 2 : b.height / 2);
        path = `M${a.x},${sy} L${b.x},${ty}`;
      }
      edges.push({ id: `${chain[i].id}-${chain[i + 1].id}`, branchIndex: b.branchIndex, path, color: chain[i + 1].style?.lineColor });
    }
    // recurse on each chain child's own subtree using its sub-layout (tree-down for horizontal
    // chain, tree-right for vertical chain — matching the perpendicular branching)
    const subDefault: LayoutType = horizontal ? "tree-down" : "tree-right";
    for (const child of node.children) buildEdges(child, child.layout ?? subDefault, placed, edges, sharp);
    return;
  }
  const style = connStyleOf(effType);
  const treeH = effType === "tree-right" || effType === "tree-left" || effType === "tree-both";
  // tree-right→常に1, tree-left→常に-1, tree-both→子位置で判定(undefined で従来動作)
  const treeDir: 1 | -1 | undefined = effType === "tree-right" ? 1 : effType === "tree-left" ? -1 : undefined;
  const p = placed.get(node.id);
  for (const child of node.children) {
    const c = placed.get(child.id);
    if (p && c) edges.push({ id: `${node.id}-${child.id}`, branchIndex: c.branchIndex, path: connector(p, c, style, sharp, treeH, treeDir), color: child.style?.lineColor });
    buildEdges(child, child.layout ?? effType, placed, edges, sharp);
  }
}

export function layoutMindMap(doc: MindDoc): LayoutResult {
  // 枠で囲むメンバーシップを node 単位で記録（枠の縁クリアランス用）。
  measureTheme = getTheme(doc.theme);
  measureFontFamily = doc.fontFamily ?? measureTheme.fontFamily ?? DEFAULT_MEASURE_FONT;
  measureRootIds = new Set([doc.root.id, ...(doc.floating ?? []).map((f) => f.id)]);
  nodeBoundaryKey = new Map();
  boundaryLabeled = new Set();
  {
    const acc = new Map<string, string[]>();
    for (const b of doc.boundaries ?? []) {
      if (b.label) boundaryLabeled.add(b.id);
      for (const id of b.nodeIds) {
        const arr = acc.get(id) ?? [];
        arr.push(b.id);
        acc.set(id, arr);
      }
    }
    for (const [id, arr] of acc) nodeBoundaryKey.set(id, arr.sort().join(","));
  }

  const rootType: LayoutType = doc.root.layout ?? doc.layout ?? "map-right";
  const placed = layoutSubtree(doc.root, rootType, 0, -1);
  applyOffsets(doc.root, placed);

  // lay out each floating tree independently; its root.offset positions it on the canvas
  for (const f of doc.floating ?? []) {
    const fType: LayoutType = f.layout ?? "map-right";
    const fp = layoutSubtree(f, fType, 0, -1);
    applyOffsets(f, fp);
    fp.forEach((p, k) => placed.set(k, p));
  }

  const sharp = !!doc.theme?.sharp;
  const edges: LaidOutEdge[] = [];
  buildEdges(doc.root, rootType, placed, edges, sharp);
  for (const f of doc.floating ?? []) buildEdges(f, f.layout ?? "map-right", placed, edges, sharp);

  const nodes: LaidOutNode[] = [];
  placed.forEach((p) => {
    nodes.push({
      id: p.node.id,
      node: p.node,
      x: p.x,
      y: p.y,
      depth: p.depth,
      width: p.width,
      height: p.height,
      branchIndex: p.branchIndex,
      hasHiddenChildren: !!p.node.collapsed && p.node.children.length > 0,
      togglePos: p.togglePos,
    });
  });

  let { minX, maxX, minY, maxY } = boundsOf(placed);
  if (!isFinite(minX)) {
    minX = minY = maxX = maxY = 0;
  }
  return { nodes, edges, orientation: orientationOf(rootType), bounds: { minX, minY, maxX, maxY } };
}

export interface BoundaryRect {
  id: string;
  label: string;
  color: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

const BOUNDARY_PAD = 7;
const BOUNDARY_LABEL_H = 20;

export function computeBoundaryRects(nodes: LaidOutNode[], boundaries: Boundary[] | undefined): BoundaryRect[] {
  if (!boundaries?.length) return [];
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const rects: BoundaryRect[] = [];
  for (const b of boundaries) {
    const members = b.nodeIds.map((id) => byId.get(id)).filter((n): n is LaidOutNode => !!n);
    if (!members.length) continue;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const m of members) {
      minX = Math.min(minX, m.x - m.width / 2);
      maxX = Math.max(maxX, m.x + m.width / 2);
      minY = Math.min(minY, m.y - m.height / 2);
      maxY = Math.max(maxY, m.y + m.height / 2);
    }
    rects.push({
      id: b.id,
      label: b.label ?? "",
      color: b.color ?? "#6366f1",
      x: minX - BOUNDARY_PAD,
      y: minY - BOUNDARY_PAD - (b.label ? BOUNDARY_LABEL_H : 0),
      width: maxX - minX + BOUNDARY_PAD * 2,
      height: maxY - minY + BOUNDARY_PAD * 2 + (b.label ? BOUNDARY_LABEL_H : 0),
    });
  }
  return rects;
}

export interface RelationPath {
  id: string;
  path: string;
  color: string;
  label: string;
  dashed: boolean;
  labelX: number;
  labelY: number;
  ctrlX: number; // draggable control-point handle (adjusts angle)
  ctrlY: number;
  ax: number; // start endpoint (draggable along the `from` node border)
  ay: number;
  bx: number; // end endpoint (draggable along the `to` node border)
  by: number;
}

// Curved arrow between two nodes. `bend` offsets the control point so the user can drag to
// adjust the curve angle; `fromAnchor`/`toAnchor` move the endpoints along the node borders.
export function computeRelationPaths(
  nodes: LaidOutNode[],
  relations: Relation[] | undefined,
  callouts?: Callout[],
  boundaries?: Boundary[],
  summaries?: Summary[],
): RelationPath[] {
  if (!relations?.length) return [];
  // ノードに加えて 吹き出し/枠線(囲み)/要約 も端点にできるよう、中心座標の擬似ノードとして登録する。
  const byId = new Map<string, { x: number; y: number; width: number; height: number }>(
    nodes.map((n) => [n.id, n]),
  );
  for (const c of callouts ?? []) {
    byId.set(c.id, { x: c.x + c.w / 2, y: c.y + c.h / 2, width: c.w, height: c.h });
  }
  for (const b of computeBoundaryRects(nodes, boundaries)) {
    byId.set(b.id, { x: b.x + b.width / 2, y: b.y + b.height / 2, width: b.width, height: b.height });
  }
  for (const s of computeSummaryBraces(nodes, summaries)) {
    byId.set(s.id, { x: s.bbox.x + s.bbox.w / 2, y: s.bbox.y + s.bbox.h / 2, width: s.bbox.w, height: s.bbox.h });
  }
  const out: RelationPath[] = [];
  for (const r of relations) {
    const a = byId.get(r.from);
    const b = byId.get(r.to);
    if (!a || !b) continue;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const ax = r.fromAnchor ? a.x + r.fromAnchor.dx : a.x + (dx / len) * (a.width / 2);
    const ay = r.fromAnchor ? a.y + r.fromAnchor.dy : a.y + (dy / len) * (a.height / 2);
    const bx = r.toAnchor ? b.x + r.toAnchor.dx : b.x - (dx / len) * (b.width / 2);
    const by = r.toAnchor ? b.y + r.toAnchor.dy : b.y - (dy / len) * (b.height / 2);
    // control point is offset from the midpoint of the two node CENTERS (so the canvas can map a
    // dragged handle straight back to `bend` = handle - centerMidpoint).
    const mcx = (a.x + b.x) / 2;
    const mcy = (a.y + b.y) / 2;
    let cx: number;
    let cy: number;
    if (r.bend) {
      cx = mcx + r.bend.dx;
      cy = mcy + r.bend.dy;
    } else {
      const bow = Math.min(80, len * 0.35);
      cx = mcx + (-dy / len) * bow;
      cy = mcy + (dx / len) * bow;
    }
    out.push({
      id: r.id,
      path: `M${ax},${ay} Q${cx},${cy} ${bx},${by}`,
      color: r.color ?? "#16a34a",
      dashed: r.dashed ?? true,
      label: r.label ?? "",
      labelX: 0.25 * ax + 0.5 * cx + 0.25 * bx,
      labelY: 0.25 * ay + 0.5 * cy + 0.25 * by,
      ctrlX: cx,
      ctrlY: cy,
      ax, ay, bx, by,
    });
  }
  return out;
}

export interface SummaryBrace {
  id: string;
  path: string;
  color: string;
  label: string;
  labelX: number;
  labelY: number;
  bbox: { x: number; y: number; w: number; h: number }; // member bounding box (for selection frame)
}

// A right-side bracket embracing a group of nodes, with the label anchored to the right of the tip.
export function computeSummaryBraces(nodes: LaidOutNode[], summaries: Summary[] | undefined): SummaryBrace[] {
  if (!summaries?.length) return [];
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const out: SummaryBrace[] = [];
  const PAD = 12;
  const K = 16; // brace depth
  for (const s of summaries) {
    const members = s.nodeIds.map((id) => byId.get(id)).filter((n): n is LaidOutNode => !!n);
    if (!members.length) continue;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const m of members) {
      minX = Math.min(minX, m.x - m.width / 2);
      maxX = Math.max(maxX, m.x + m.width / 2);
      minY = Math.min(minY, m.y - m.height / 2);
      maxY = Math.max(maxY, m.y + m.height / 2);
    }
    const x = maxX + PAD;
    const ym = (minY + maxY) / 2;
    out.push({
      id: s.id,
      path: `M${x},${minY} Q${x + K},${minY} ${x + K},${ym} Q${x + K},${maxY} ${x},${maxY}`,
      color: s.color ?? "#7c3aed",
      label: s.label ?? "",
      labelX: x + K + 8,
      labelY: ym,
      bbox: { x: minX, y: minY, w: maxX - minX, h: maxY - minY },
    });
  }
  return out;
}
