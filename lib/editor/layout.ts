import type { MindNode, MindDoc, Boundary, Relation, Summary, LayoutType } from "./types";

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
  toggleAtBottom: boolean; // collapse toggle position depends on this node's own layout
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
const MAX_WIDTH = 520;
const H_LEVEL_GAP = 90;
const V_LEVEL_GAP = 70;

// Measure text width with a real canvas so CJK / mixed strings size correctly (the old
// char-count heuristic underestimated wide glyphs, causing text to spill out of the node).
let measureCtx: CanvasRenderingContext2D | null | undefined;
function measureLine(text: string, fontSize: number, fontWeight: number): number {
  if (measureCtx === undefined) {
    measureCtx = typeof document !== "undefined" ? document.createElement("canvas").getContext("2d") : null;
  }
  if (measureCtx) {
    measureCtx.font = `${fontWeight} ${fontSize}px system-ui, -apple-system, "Segoe UI", "Hiragino Kaku Gothic ProN", Meiryo, sans-serif`;
    return measureCtx.measureText(text).width;
  }
  // SSR fallback: assume ~1.0em per CJK char, ~0.55em otherwise
  let w = 0;
  for (const ch of text) w += /[　-鿿＀-￯]/.test(ch) ? fontSize : fontSize * 0.55;
  return w;
}

export function estimateNodeSize(node: MindNode): { width: number; height: number } {
  const fontSize = node.style?.fontSize ?? 15;
  const fontWeight = node.style?.fontWeight ?? 400;
  const text = node.text || " ";
  const rawLines = text.split("\n");
  const iconW = node.icon ? fontSize * 1.4 : 0;
  let longest = 0;
  rawLines.forEach((ln, i) => {
    const w = measureLine(ln || " ", fontSize, fontWeight) + (i === 0 ? iconW : 0);
    longest = Math.max(longest, w);
  });
  const width = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, Math.ceil(longest) + PADDING_X * 2));
  const height = rawLines.length * Math.round(fontSize * 1.4) + PADDING_Y * 2;
  return { width, height };
}

interface Placed {
  node: MindNode;
  x: number;
  y: number;
  depth: number;
  width: number;
  height: number;
  branchIndex: number;
  toggleAtBottom: boolean;
}

type PlacedMap = Map<string, Placed>;

// orientation each layout type renders its *own* children with
function orientationOf(type: LayoutType): Orientation {
  switch (type) {
    case "org":
    case "org-up":
    case "tree-down":
    case "timeline-down":
      return "v";
    case "timeline":
      return "timeline";
    case "fishbone":
    case "fishbone-left":
      return "fishbone";
    default:
      return "h";
  }
}

function toggleBottomFor(type: LayoutType): boolean {
  return type === "org" || type === "tree-down" || type === "timeline-down" || type === "org-up";
}

type ConnStyle = "curve" | "elbow-v" | "elbow-h" | "line";
function connStyleOf(type: LayoutType): ConnStyle {
  if (type.startsWith("map-")) return "curve";
  if (type === "fishbone" || type === "fishbone-left") return "line";
  if (type === "timeline") return "elbow-h";
  return "elbow-v"; // tree-*, org, org-up, tree-down, timeline-down
}

// ---- core: place a subtree rooted at `rootData` using `type`, honoring per-node layout overrides.
// Each function returns placed nodes only (relative coords, root at 0,0). Edges are generated
// once at the end from final positions, so they always connect correctly regardless of nesting.

function layoutSubtree(rootData: MindNode, type: LayoutType, depth: number, branchIndex: number): PlacedMap {
  switch (type) {
    case "map-both":
      return layoutBoth(rootData, depth, branchIndex);
    case "fishbone":
      return layoutFishbone(rootData, depth, branchIndex, 1);
    case "fishbone-left":
      return layoutFishbone(rootData, depth, branchIndex, -1);
    case "timeline":
      return layoutTimeline(rootData, depth, branchIndex, "h");
    case "timeline-down":
      return layoutTimeline(rootData, depth, branchIndex, "v");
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
    toggleAtBottom: toggleBottomFor(type),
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
    return { child, sub, bounds: boundsOf(sub) };
  });

  const elbow = connStyleOf(type).startsWith("elbow");
  const levelGap = orient === "h" ? H_LEVEL_GAP : V_LEVEL_GAP;
  const slotGap = orient === "h" ? (elbow ? 12 : 22) : 44;
  const crossExtents = childLayouts.map(({ bounds }) =>
    orient === "h" ? bounds.maxY - bounds.minY : bounds.maxX - bounds.minX
  );
  const totalCross = crossExtents.reduce((a, b) => a + b, 0) + slotGap * (childLayouts.length - 1);
  // "start": stack children beginning at the parent's near edge (outline/tree style).
  // "center": center the whole block on the parent (mindmap / org chart style).
  let crossCursor = align === "start" ? (orient === "h" ? rootSize.height / 2 : rootSize.width / 2) : -totalCross / 2;
  const mainOffset = (orient === "h" ? rootSize.width : rootSize.height) / 2 + levelGap;

  childLayouts.forEach(({ sub, bounds }, i) => {
    const crossSize = crossExtents[i];
    const crossCenter = crossCursor + crossSize / 2;
    crossCursor += crossSize + slotGap;
    // align the subtree's bounding-box center onto the slot center (NOT the root) so the
    // full footprint stays inside its slot even for one-sided layouts (timeline/org/fishbone).
    const boundsCenterCross = orient === "h" ? (bounds.minY + bounds.maxY) / 2 : (bounds.minX + bounds.maxX) / 2;
    if (orient === "h") {
      translate(sub, mainOffset * sign, crossCenter - boundsCenterCross);
    } else {
      translate(sub, crossCenter - boundsCenterCross, mainOffset * sign);
    }
    sub.forEach((p, k) => placed.set(k, p));
  });

  return placed;
}

function layoutBoth(rootData: MindNode, depth: number, branchIndex: number): PlacedMap {
  const kids = rootData.collapsed ? [] : rootData.children;
  const right = kids.filter((_, i) => i % 2 === 0);
  const left = kids.filter((_, i) => i % 2 === 1);
  const r = layoutDirectional({ ...rootData, children: right }, "h", 1, "map-right", depth, branchIndex, "center");
  const l = layoutDirectional({ ...rootData, children: left }, "h", -1, "map-left", depth, branchIndex, "center");
  const placed: PlacedMap = new Map(r);
  l.forEach((v, k) => {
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

function layoutTimeline(rootData: MindNode, depth: number, branchIndex: number, orient: "h" | "v"): PlacedMap {
  const placed: PlacedMap = new Map();
  const rootSize = placeRoot(placed, rootData, depth, branchIndex, orient === "h" ? "timeline" : "timeline-down");
  const kids = rootData.collapsed ? [] : rootData.children;
  const GAP = 70;
  if (orient === "h") {
    let cursorX = rootSize.width / 2 + 80;
    kids.forEach((child, i) => {
      const bi = depth === 0 ? i : branchIndex;
      const sub = layoutSubtree(child, child.layout ?? "org", depth + 1, bi);
      const b = boundsOf(sub);
      translate(sub, cursorX - b.minX, rootSize.height / 2 + 60 - b.minY);
      sub.forEach((v, k) => placed.set(k, v));
      cursorX += b.maxX - b.minX + GAP;
    });
  } else {
    let cursorY = rootSize.height / 2 + 70;
    kids.forEach((child, i) => {
      const bi = depth === 0 ? i : branchIndex;
      const sub = layoutSubtree(child, child.layout ?? "tree-right", depth + 1, bi);
      const b = boundsOf(sub);
      translate(sub, rootSize.width / 2 + 80 - b.minX, cursorY - b.minY);
      sub.forEach((v, k) => placed.set(k, v));
      cursorY += b.maxY - b.minY + GAP;
    });
  }
  return placed;
}

function translate(placed: PlacedMap, dx: number, dy: number) {
  placed.forEach((p) => {
    p.x += dx;
    p.y += dy;
  });
}

function boundsOf(placed: PlacedMap) {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  placed.forEach((p) => {
    minX = Math.min(minX, p.x - p.width / 2);
    maxX = Math.max(maxX, p.x + p.width / 2);
    minY = Math.min(minY, p.y - p.height / 2);
    maxY = Math.max(maxY, p.y + p.height / 2);
  });
  return { minX, maxX, minY, maxY };
}

// Connector between two placed nodes. Style chosen by the parent's layout:
//  - curve  : smooth S-curve (mind maps)
//  - elbow-v: drop vertically from parent, rounded corner, then horizontal to child (tree/org)
//  - elbow-h: horizontal from parent, rounded corner, then to child (horizontal timeline)
//  - line   : straight segment (fishbone ribs)
function connector(p: Placed, c: Placed, style: ConnStyle): string {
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

  if (style === "elbow-v") {
    // exit parent's bottom/top, vertical run, rounded corner, horizontal into child's side
    const down = dy >= 0;
    const sy = p.y + (down ? p.height / 2 : -p.height / 2);
    const fromLeft = c.x >= p.x;
    const tx = c.x + (fromLeft ? -c.width / 2 : c.width / 2);
    const ty = c.y;
    const r = Math.min(12, Math.abs(c.x - p.x) / 2, Math.abs(ty - sy) / 2);
    if (r < 2) return `M${p.x},${sy} L${c.x},${ty}`; // nearly aligned → straight
    const dirX = fromLeft ? 1 : -1;
    const dirY = down ? 1 : -1;
    return `M${p.x},${sy} L${p.x},${ty - dirY * r} Q${p.x},${ty} ${p.x + dirX * r},${ty} L${tx},${ty}`;
  }

  if (style === "elbow-h") {
    const right = dx >= 0;
    const sx = p.x + (right ? p.width / 2 : -p.width / 2);
    const ty = c.y;
    const cyTop = c.y - c.height / 2;
    const tyTo = c.y + (dy >= 0 ? -c.height / 2 : c.height / 2);
    void cyTop;
    const r = Math.min(12, Math.abs(c.x - p.x) / 2, Math.abs(ty - p.y) / 2);
    if (r < 2) return `M${sx},${p.y} L${c.x},${tyTo}`;
    const dirX = right ? 1 : -1;
    const dirY = ty >= p.y ? 1 : -1;
    return `M${sx},${p.y} L${c.x - dirX * r},${p.y} Q${c.x},${p.y} ${c.x},${p.y + dirY * r} L${c.x},${tyTo}`;
  }

  // curve
  const horizontal = Math.abs(dx) >= Math.abs(dy);
  if (horizontal) {
    const right = dx >= 0;
    const sx = p.x + (right ? p.width / 2 : -p.width / 2);
    const tx = c.x + (right ? -c.width / 2 : c.width / 2);
    const mx = (sx + tx) / 2;
    return `M${sx},${p.y} C${mx},${p.y} ${mx},${c.y} ${tx},${c.y}`;
  }
  const down = dy >= 0;
  const sy = p.y + (down ? p.height / 2 : -p.height / 2);
  const ty = c.y + (down ? -c.height / 2 : c.height / 2);
  const my = (sy + ty) / 2;
  return `M${p.x},${sy} C${p.x},${my} ${c.x},${my} ${c.x},${ty}`;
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

// Walk the (visible) tree and connect every parent to each child from final positions.
// `effType` is the parent's effective layout (used to pick curved vs elbow connectors).
function buildEdges(node: MindNode, effType: LayoutType, placed: PlacedMap, edges: LaidOutEdge[]) {
  if (node.collapsed) return;
  const style = connStyleOf(effType);
  const p = placed.get(node.id);
  for (const child of node.children) {
    const c = placed.get(child.id);
    if (p && c) edges.push({ id: `${node.id}-${child.id}`, branchIndex: c.branchIndex, path: connector(p, c, style), color: child.style?.lineColor });
    buildEdges(child, child.layout ?? effType, placed, edges);
  }
}

export function layoutMindMap(doc: MindDoc): LayoutResult {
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

  const edges: LaidOutEdge[] = [];
  buildEdges(doc.root, rootType, placed, edges);
  for (const f of doc.floating ?? []) buildEdges(f, f.layout ?? "map-right", placed, edges);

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
      toggleAtBottom: p.toggleAtBottom,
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

const BOUNDARY_PAD = 14;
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
}

// Curved arrow between two nodes. `bend` offsets the control point so the user can drag to
// adjust the curve angle; default bows perpendicular to the line.
export function computeRelationPaths(nodes: LaidOutNode[], relations: Relation[] | undefined): RelationPath[] {
  if (!relations?.length) return [];
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const out: RelationPath[] = [];
  for (const r of relations) {
    const a = byId.get(r.from);
    const b = byId.get(r.to);
    if (!a || !b) continue;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const ax = a.x + (dx / len) * (a.width / 2);
    const ay = a.y + (dy / len) * (a.height / 2);
    const bx = b.x - (dx / len) * (b.width / 2);
    const by = b.y - (dy / len) * (b.height / 2);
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
      label: s.label ?? "要約",
      labelX: x + K + 8,
      labelY: ym,
      bbox: { x: minX, y: minY, w: maxX - minX, h: maxY - minY },
    });
  }
  return out;
}
