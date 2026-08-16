"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useMapStore } from "@/lib/store/mapStore";
import { layoutMindMap, computeBoundaryRects, computeRelationPaths, computeSummaryBraces, measureNode, measureLine, wrapRuns, previewConnectorPath, effectiveLayoutType, isSiblingStackVertical, type LaidOutNode } from "@/lib/editor/layout";
import { getTheme } from "@/lib/editor/themes";
import type { MindNode, NodeStyle, TextRun } from "@/lib/editor/types";
import { docRoots } from "@/lib/editor/types";
import { getRuns } from "@/lib/editor/runs";
import { loadImageForAttach } from "@/lib/editor/image";
import type { RemoteFocus } from "./EditorShell";
import RichEditor from "./RichEditor";

// ノードのコピー&ペースト用のアプリ内クリップボード（サブツリーのスナップショット）。
// system clipboard の copy イベントはノード選択時(DOM選択なし)に発火しないため、モジュール変数で保持する。
let nodeClipboard: MindNode | null = null;

interface Viewport {
  tx: number;
  ty: number;
  scale: number;
}

function collectSubtreeIds(node: MindNode): Set<string> {
  const out = new Set<string>();
  const walk = (n: MindNode) => {
    out.add(n.id);
    n.children.forEach(walk);
  };
  walk(node);
  return out;
}

function findNodeInDoc(doc: { root: MindNode; floating?: MindNode[] }, id: string): MindNode | null {
  const search = (n: MindNode): MindNode | null => {
    if (n.id === id) return n;
    for (const c of n.children) {
      const r = search(c);
      if (r) return r;
    }
    return null;
  };
  for (const root of docRoots(doc as never)) {
    const r = search(root);
    if (r) return r;
  }
  return null;
}

function resolvedStyle(
  n: LaidOutNode,
  theme: ReturnType<typeof getTheme>
): Required<Pick<NodeStyle, "background" | "color" | "border" | "fontSize" | "fontWeight" | "shape">> {
  const isRoot = n.depth === 0;
  const base = isRoot ? theme.rootStyle : theme.nodeStyle;
  const branchColor = n.branchIndex >= 0 ? theme.branchColors[n.branchIndex % theme.branchColors.length] : undefined;
  const s = n.node.style ?? {};
  return {
    background: s.background ?? base.background ?? "#ffffff",
    color: s.color ?? base.color ?? "#1f2937",
    border: s.border ?? (isRoot ? base.background : branchColor) ?? base.border ?? "#d1d5db",
    fontSize: s.fontSize ?? base.fontSize ?? 15,
    fontWeight: s.fontWeight ?? base.fontWeight ?? 400,
    shape: s.shape ?? base.shape ?? "rounded",
  };
}

function radiusFor(shape: string, h: number): number {
  if (shape === "pill") return h / 2;
  if (shape === "rect") return 2;
  if (shape === "underline") return 0;
  return 8;
}

// 吹き出し: rounded rect body + triangular tail pointing from the nearest box edge to (tipX,tipY).
// The tail base is centered on the perpendicular foot of the tip on whichever edge is nearest.
// 雲形（スキャロップ）の輪郭を二次ベジェのこぶで生成。
function cloudBody(x: number, y: number, w: number, h: number) {
  const bump = 8;
  const nbH = Math.max(2, Math.round(w / 28));
  const nbV = Math.max(1, Math.round(h / 28));
  let p = `M${x},${y}`;
  for (let i = 0; i < nbH; i++) { const x1 = x + (w * i) / nbH, x2 = x + (w * (i + 1)) / nbH; p += ` Q${(x1 + x2) / 2},${y - bump} ${x2},${y}`; }
  for (let i = 0; i < nbV; i++) { const y1 = y + (h * i) / nbV, y2 = y + (h * (i + 1)) / nbV; p += ` Q${x + w + bump},${(y1 + y2) / 2} ${x + w},${y2}`; }
  for (let i = 0; i < nbH; i++) { const x1 = x + w - (w * i) / nbH, x2 = x + w - (w * (i + 1)) / nbH; p += ` Q${(x1 + x2) / 2},${y + h + bump} ${x2},${y + h}`; }
  for (let i = 0; i < nbV; i++) { const y1 = y + h - (h * i) / nbV, y2 = y + h - (h * (i + 1)) / nbV; p += ` Q${x - bump},${(y1 + y2) / 2} ${x},${y2}`; }
  return p + " Z";
}

function calloutShape(x: number, y: number, w: number, h: number, tipX: number, tipY: number, shape: "round" | "rect" | "oval" | "cloud" = "round") {
  const r = 10;
  const cx = x + w / 2;
  const cy = y + h / 2;
  const dx = tipX - cx;
  const dy = tipY - cy;
  // pick the nearest edge (top/bottom/left/right) of the body to attach the tail base
  const ax = Math.abs(dx) / (w / 2);
  const ay = Math.abs(dy) / (h / 2);
  const horizontal = ax >= ay;
  const baseW = 14;
  let b1x: number, b1y: number, b2x: number, b2y: number;
  if (horizontal) {
    const ex = dx > 0 ? x + w : x;
    const ey = Math.max(y + r + 4, Math.min(y + h - r - 4, cy + dy * 0.4));
    b1x = ex; b1y = ey - baseW / 2;
    b2x = ex; b2y = ey + baseW / 2;
  } else {
    const ey = dy > 0 ? y + h : y;
    const ex = Math.max(x + r + 4, Math.min(x + w - r - 4, cx + dx * 0.4));
    b1x = ex - baseW / 2; b1y = ey;
    b2x = ex + baseW / 2; b2y = ey;
  }
  // body outline by shape
  const rxE = w / 2, ryE = h / 2;
  const body =
    shape === "rect"
      ? `M${x},${y} L${x + w},${y} L${x + w},${y + h} L${x},${y + h} Z`
      : shape === "oval"
      ? `M${x},${cy} A${rxE},${ryE} 0 1 1 ${x + w},${cy} A${rxE},${ryE} 0 1 1 ${x},${cy} Z`
      : shape === "cloud"
      ? cloudBody(x, y, w, h)
      : `M${x + r},${y} L${x + w - r},${y} Q${x + w},${y} ${x + w},${y + r} L${x + w},${y + h - r} Q${x + w},${y + h} ${x + w - r},${y + h} L${x + r},${y + h} Q${x},${y + h} ${x},${y + h - r} L${x},${y + r} Q${x},${y} ${x + r},${y} Z`;
  // tail (filled triangle, drawn separately so the body's rounded corners stay clean)
  const tail = `M${b1x},${b1y} L${tipX},${tipY} L${b2x},${b2y} Z`;
  return { body, tail };
}


// Custom gray scrollbar (track + draggable thumb). Two instances: horizontal at bottom, vertical at right.
function Scrollbars({
  bounds,
  vp,
  setVp,
  viewSize,
}: {
  bounds: { minX: number; maxX: number; minY: number; maxY: number };
  vp: Viewport;
  setVp: (fn: (v: Viewport) => Viewport) => void;
  viewSize: { w: number; h: number };
}) {
  const PAD = 100;
  const minCX = bounds.minX - PAD, maxCX = bounds.maxX + PAD;
  const minCY = bounds.minY - PAD, maxCY = bounds.maxY + PAD;
  const rangeX = maxCX - minCX, rangeY = maxCY - minCY;
  const centerX = (viewSize.w / 2 - vp.tx) / vp.scale;
  const centerY = (viewSize.h / 2 - vp.ty) / vp.scale;
  const tx = Math.max(0, Math.min(1, (centerX - minCX) / rangeX));
  const ty = Math.max(0, Math.min(1, (centerY - minCY) / rangeY));

  const VBAR = 10, HBAR = 10; // bar thickness px
  const V_TOP = 52; // 縦トラックの上部インセット（トグルボタンを避けて短く）
  const trackW = Math.max(0, viewSize.w - VBAR - 4);
  const trackH = Math.max(0, viewSize.h - V_TOP - HBAR - 4);
  // thumb size proportional to viewport/content ratio (min 30)
  const visibleFracX = rangeX > 0 ? Math.min(1, viewSize.w / vp.scale / rangeX) : 1;
  const visibleFracY = rangeY > 0 ? Math.min(1, viewSize.h / vp.scale / rangeY) : 1;
  const thumbW = 30; // 固定長
  const thumbH = 30;
  const thumbX = (trackW - thumbW) * tx;
  const thumbY = (trackH - thumbH) * ty;
  void visibleFracX; void visibleFracY;

  const dragH = useRef<{ startClientX: number; startTx: number } | null>(null);
  const dragV = useRef<{ startClientY: number; startTy: number } | null>(null);

  if (viewSize.w < 50 || viewSize.h < 50) return null;
  return (
    <>
      {/* horizontal track at bottom (track はクリック透過, thumb のみ操作可) */}
      <div className="pointer-events-none absolute bottom-0 left-0 z-20 bg-gray-100/80" style={{ height: HBAR, width: trackW + 2 }}>
        <div
          onPointerDown={(e) => {
            (e.currentTarget as Element).setPointerCapture(e.pointerId);
            dragH.current = { startClientX: e.clientX, startTx: tx };
            e.stopPropagation();
          }}
          onPointerMove={(e) => {
            if (!dragH.current || trackW <= thumbW) return;
            const dx = e.clientX - dragH.current.startClientX;
            const newTx = Math.max(0, Math.min(1, dragH.current.startTx + dx / (trackW - thumbW)));
            const newCX = minCX + newTx * rangeX;
            setVp((v) => ({ ...v, tx: viewSize.w / 2 - newCX * v.scale }));
          }}
          onPointerUp={() => { dragH.current = null; }}
          className="pointer-events-auto absolute top-1 cursor-grab touch-none rounded-full bg-gray-400 hover:bg-gray-500 active:cursor-grabbing"
          style={{ height: HBAR - 4, width: thumbW, left: thumbX + 1 }}
        />
      </div>
      {/* vertical track at right (track はクリック透過, thumb のみ操作可) */}
      <div className="pointer-events-none absolute right-0 z-20 bg-gray-100/80" style={{ top: V_TOP, width: VBAR, height: trackH + 2 }}>
        <div
          onPointerDown={(e) => {
            (e.currentTarget as Element).setPointerCapture(e.pointerId);
            dragV.current = { startClientY: e.clientY, startTy: ty };
            e.stopPropagation();
          }}
          onPointerMove={(e) => {
            if (!dragV.current || trackH <= thumbH) return;
            const dy = e.clientY - dragV.current.startClientY;
            const newTy = Math.max(0, Math.min(1, dragV.current.startTy + dy / (trackH - thumbH)));
            const newCY = minCY + newTy * rangeY;
            setVp((v) => ({ ...v, ty: viewSize.h / 2 - newCY * v.scale }));
          }}
          onPointerUp={() => { dragV.current = null; }}
          className="pointer-events-auto absolute left-1 cursor-grab touch-none rounded-full bg-gray-400 hover:bg-gray-500 active:cursor-grabbing"
          style={{ width: VBAR - 4, height: thumbH, top: thumbY + 1 }}
        />
      </div>
    </>
  );
}

export default function MindMapCanvas({
  remoteFoci = [],
}: {
  remoteFoci?: RemoteFocus[];
}) {
  const doc = useMapStore((s) => s.doc);
  const selectedIds = useMapStore((s) => s.selectedIds);
  const boundarySelectedId = useMapStore((s) => s.boundarySelectedId);
  const relationSelectedId = useMapStore((s) => s.relationSelectedId);
  const summarySelectedId = useMapStore((s) => s.summarySelectedId);
  const calloutSelectedId = useMapStore((s) => s.calloutSelectedId);
  const selectedCalloutIds = useMapStore((s) => s.selectedCalloutIds);
  const setRegionSelection = useMapStore((s) => s.setRegionSelection);
  const selectCallout = useMapStore((s) => s.selectCallout);
  const setCalloutTransient = useMapStore((s) => s.setCalloutTransient);
  const updateCallout = useMapStore((s) => s.updateCallout);
  const setNodeImageScaleTransient = useMapStore((s) => s.setNodeImageScaleTransient);
  const setViewCenter = useMapStore((s) => s.setViewCenter);
  const linkingFrom = useMapStore((s) => s.linkingFrom);
  const selectRelation = useMapStore((s) => s.selectRelation);
  const selectSummary = useMapStore((s) => s.selectSummary);
  const editingId = useMapStore((s) => s.editingId);
  const select = useMapStore((s) => s.select);
  const selectBoundary = useMapStore((s) => s.selectBoundary);
  const startEditing = useMapStore((s) => s.startEditing);
  const startEditingCallout = useMapStore((s) => s.startEditingCallout);
  const addChild = useMapStore((s) => s.addChild);
  const addSibling = useMapStore((s) => s.addSibling);
  const setRichTransient = useMapStore((s) => s.setRichTransient);
  const commitRich = useMapStore((s) => s.commitRich);
  const setEditingSel = useMapStore((s) => s.setEditingSel);
  const deleteNode = useMapStore((s) => s.deleteNode);
  const beginInteraction = useMapStore((s) => s.beginInteraction);
  const setNodeOffset = useMapStore((s) => s.setNodeOffset);
  const setRelationBendTransient = useMapStore((s) => s.setRelationBendTransient);
  const setRelationAnchorTransient = useMapStore((s) => s.setRelationAnchorTransient);
  const updateRelation = useMapStore((s) => s.updateRelation);
  const updateSummary = useMapStore((s) => s.updateSummary);
  const removeBoundary = useMapStore((s) => s.removeBoundary);
  const toggleCollapse = useMapStore((s) => s.toggleCollapse);
  const toggleChecked = useMapStore((s) => s.toggleChecked);
  const undo = useMapStore((s) => s.undo);
  const redo = useMapStore((s) => s.redo);

  // Node sizes are measured with a <canvas> (client-only); the SSR fallback differs, so render
  // the map only after mount to avoid a hydration mismatch on the generated SVG paths.
  const [mounted, setMounted] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- mount flag to gate client-only SVG
  useEffect(() => setMounted(true), []);

  const theme = getTheme(doc.theme);
  const fontFamily = doc.fontFamily ?? theme.fontFamily;
  const { nodes, edges, bounds } = useMemo(() => layoutMindMap(doc), [doc]);
  const boundaryRects = useMemo(() => computeBoundaryRects(nodes, doc.boundaries), [nodes, doc.boundaries]);
  const summaryBraces = useMemo(() => computeSummaryBraces(nodes, doc.summaries), [nodes, doc.summaries]);
  const relationPaths = useMemo(() => computeRelationPaths(nodes, doc.relations, doc.callouts, doc.boundaries, doc.summaries), [nodes, doc.relations, doc.callouts, doc.boundaries, doc.summaries]);
  // 関連線の端点ハンドルを動かすとき、端点はノード/吹き出し/枠線(囲み)/要約 のいずれでもよい。中心座標+サイズで解決する。
  const findRelEndpoint = (id: string | undefined): { x: number; y: number; width: number; height: number } | undefined => {
    if (!id) return undefined;
    const n = nodes.find((nn) => nn.id === id);
    if (n) return n;
    const c = (doc.callouts ?? []).find((cc) => cc.id === id);
    if (c) return { x: c.x + c.w / 2, y: c.y + c.h / 2, width: c.w, height: c.h };
    const b = boundaryRects.find((bb) => bb.id === id);
    if (b) return { x: b.x + b.width / 2, y: b.y + b.height / 2, width: b.width, height: b.height };
    const s = summaryBraces.find((ss) => ss.id === id);
    return s ? { x: s.bbox.x + s.bbox.w / 2, y: s.bbox.y + s.bbox.h / 2, width: s.bbox.w, height: s.bbox.h } : undefined;
  };
  // id -> parentId across all roots (for sibling reorder during drag)
  const parentMap = useMemo(() => {
    const m = new Map<string, string>();
    const walk = (n: MindNode) => n.children.forEach((c) => { m.set(c.id, n.id); walk(c); });
    docRoots(doc).forEach(walk);
    return m;
  }, [doc]);
  const parentMapRef = useRef(parentMap);

  const containerRef = useRef<HTMLDivElement>(null);
  const [vp, setVp] = useState<Viewport>({ tx: 0, ty: 0, scale: 1 });
  const [viewSize, setViewSize] = useState({ w: 0, h: 0 });
  const vpRef = useRef(vp);
  const nodesRef = useRef(nodes);

  // 可視領域の中心(content 座標)をストアへ公開。吹き出し/フローティング追加時の配置に使う。
  useEffect(() => {
    if (viewSize.w === 0) return;
    setViewCenter((viewSize.w / 2 - vp.tx) / vp.scale, (viewSize.h / 2 - vp.ty) / vp.scale);
  }, [vp, viewSize, setViewCenter]);

  const pan = useRef({ active: false, moved: false, sx: 0, sy: 0, ox: 0, oy: 0 });
  const marquee = useRef({ active: false });
  const [marqueeRect, setMarqueeRect] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  // drag to change parent / reorder among siblings (no free placement)
  const nodeDrag = useRef<{ id: string; ids: string[]; sx: number; sy: number; active: boolean; baseDx: number; baseDy: number; wasSelected: boolean; isFloating: boolean; exclude: Set<string> } | null>(null);
  type DropInfo = { targetId: string; mode: "child" | "before" | "after"; line: { x1: number; y1: number; x2: number; y2: number } | null };
  const [dropInfo, setDropInfo] = useState<DropInfo | null>(null);
  const dropInfoRef = useRef<DropInfo | null>(null);
  // dragging the resize handle on a node's image (changes node.image.scale)
  const imgResize = useRef<{ kind: "node" | "callout"; id: string; sx: number; scale0: number; baseW: number; active: boolean } | null>(null);
  // dragging a node's right-edge handle to resize width
  const nodeWidthResize = useRef<{ id: string; sx: number; startW: number; active: boolean } | null>(null);
  // dragging a relation's curve control handle to adjust its angle
  const relDrag = useRef<
    | { id: string; kind: "bend"; midX: number; midY: number; active: boolean }
    | { id: string; kind: "from" | "to"; cx: number; cy: number; w: number; h: number; active: boolean }
    | null
  >(null);
  // dragging a callout body / corner / tail tip
  type CalloutDragKind = "move" | "tip" | "nw" | "ne" | "sw" | "se";
  const calloutDrag = useRef<{ id: string; kind: CalloutDragKind; sx: number; sy: number; ox: number; oy: number; ow: number; oh: number; otipX: number; otipY: number; active: boolean } | null>(null);
  // inline editing of a summary / relation / callout label
  const [labelEdit, setLabelEdit] = useState<{ kind: "summary" | "relation"; id: string; x: number; y: number; value: string } | null>(null);

  // mirrored refs so the mount-only global listeners read fresh values
  const marqueeRectRef = useRef(marqueeRect);
  useEffect(() => {
    vpRef.current = vp;
    nodesRef.current = nodes;
    marqueeRectRef.current = marqueeRect;
    dropInfoRef.current = dropInfo;
    parentMapRef.current = parentMap;
  });

  const fittedRef = useRef(false);
  const fit = () => {
    const el = containerRef.current;
    if (!el) return;
    const w = el.clientWidth;
    const h = el.clientHeight;
    const bw = bounds.maxX - bounds.minX || 1;
    const bh = bounds.maxY - bounds.minY || 1;
    const scale = Math.min(1.2, Math.min((w - 120) / bw, (h - 120) / bh));
    const s = scale > 0 ? scale : 1;
    setVp({
      scale: s,
      tx: w / 2 - ((bounds.minX + bounds.maxX) / 2) * s,
      ty: h / 2 - ((bounds.minY + bounds.maxY) / 2) * s,
    });
  };

  // fit once, but only after the container actually has a measured size
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const tryFit = () => {
      setViewSize({ w: el.clientWidth, h: el.clientHeight });
      if (!fittedRef.current && el.clientWidth > 0 && el.clientHeight > 0 && nodesRef.current.length) {
        fittedRef.current = true;
        fit();
      }
    };
    const ro = new ResizeObserver(tryFit);
    ro.observe(el);
    tryFit();
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // re-fit when the layout type changes (positions shift dramatically)
  const layoutRef = useRef(doc.layout);
  useEffect(() => {
    if (layoutRef.current !== doc.layout) {
      layoutRef.current = doc.layout;
      fit();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc.layout]);

  const screenToContent = (clientX: number, clientY: number) => {
    const rect = containerRef.current!.getBoundingClientRect();
    const v = vpRef.current;
    return {
      x: (clientX - rect.left - v.tx) / v.scale,
      y: (clientY - rect.top - v.ty) / v.scale,
      lx: clientX - rect.left,
      ly: clientY - rect.top,
    };
  };

  // Decide the drop target + mode (child / before / after) from the cursor's content position.
  // Hovering a node's center = make child; hovering its near/far edge = reorder among siblings.
  const computeDrop = (cx: number, cy: number, exclude: Set<string>): DropInfo | null => {
    const M = 16; // hit margin
    let t: LaidOutNode | null = null;
    for (const n of nodesRef.current) {
      if (exclude.has(n.id)) continue;
      if (cx >= n.x - n.width / 2 - M && cx <= n.x + n.width / 2 + M && cy >= n.y - n.height / 2 - M && cy <= n.y + n.height / 2 + M) {
        t = n;
        break;
      }
    }
    if (!t) return null;
    const parentId = parentMapRef.current.get(t.id);
    // 兄弟の並び方向は位置推定ではなく、親の実効レイアウトから確定（同一レイアウト内で一貫）。
    const vertical = parentId
      ? isSiblingStackVertical(effectiveLayoutType(useMapStore.getState().doc, parentId))
      : true;
    let mode: "child" | "before" | "after" = "child";
    if (parentId) {
      const rel = vertical ? (cy - (t.y - t.height / 2)) / t.height : (cx - (t.x - t.width / 2)) / t.width;
      if (rel < 0.32) mode = "before";
      else if (rel > 0.68) mode = "after";
    }
    const GAP = 18; // distance from the node to the insertion indicator (kept clear for visibility)
    let line: DropInfo["line"] = null;
    if (mode !== "child") {
      if (vertical) {
        const yy = mode === "before" ? t.y - t.height / 2 - GAP : t.y + t.height / 2 + GAP;
        line = { x1: t.x - t.width / 2, y1: yy, x2: t.x + t.width / 2, y2: yy };
      } else {
        const xx = mode === "before" ? t.x - t.width / 2 - GAP : t.x + t.width / 2 + GAP;
        line = { x1: xx, y1: t.y - t.height / 2, x2: xx, y2: t.y + t.height / 2 };
      }
    }
    return { targetId: t.id, mode, line };
  };

  // global pointer move/up so drags keep working outside elements
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (nodeWidthResize.current) {
        const wr = nodeWidthResize.current;
        if (!wr.active) { wr.active = true; beginInteraction(); }
        const dx = (e.clientX - wr.sx) / vpRef.current.scale;
        const next = Math.max(60, Math.round(wr.startW + dx));
        useMapStore.getState().setNodeWidth(wr.id, next);
        return;
      }
      if (imgResize.current) {
        const ir = imgResize.current;
        if (!ir.active) { ir.active = true; beginInteraction(); }
        const dx = (e.clientX - ir.sx) / vpRef.current.scale; // content-space horizontal delta
        const next = Math.round(Math.max(0.25, Math.min(5, ir.scale0 + (ir.baseW > 0 ? dx / ir.baseW : 0))) * 100) / 100;
        if (ir.kind === "callout") useMapStore.getState().setCalloutImageScaleTransient(ir.id, next);
        else setNodeImageScaleTransient(ir.id, next);
        return;
      }
      if (calloutDrag.current) {
        const cd = calloutDrag.current;
        if (!cd.active) {
          cd.active = true;
          beginInteraction();
        }
        const scale = vpRef.current.scale;
        const dx = (e.clientX - cd.sx) / scale;
        const dy = (e.clientY - cd.sy) / scale;
        if (cd.kind === "move") {
          // move body and tail together so the relative tail direction is preserved
          setCalloutTransient(cd.id, { x: cd.ox + dx, y: cd.oy + dy, tipX: cd.otipX + dx, tipY: cd.otipY + dy });
        } else if (cd.kind === "tip") {
          setCalloutTransient(cd.id, { tipX: cd.otipX + dx, tipY: cd.otipY + dy });
        } else {
          // corner resize — keep the opposite corner fixed
          const MIN = 40;
          let nx = cd.ox, ny = cd.oy, nw = cd.ow, nh = cd.oh;
          if (cd.kind === "nw") { nx = cd.ox + dx; ny = cd.oy + dy; nw = cd.ow - dx; nh = cd.oh - dy; }
          else if (cd.kind === "ne") { ny = cd.oy + dy; nw = cd.ow + dx; nh = cd.oh - dy; }
          else if (cd.kind === "sw") { nx = cd.ox + dx; nw = cd.ow - dx; nh = cd.oh + dy; }
          else if (cd.kind === "se") { nw = cd.ow + dx; nh = cd.oh + dy; }
          if (nw < MIN) { nx = cd.kind === "nw" || cd.kind === "sw" ? cd.ox + cd.ow - MIN : nx; nw = MIN; }
          if (nh < MIN) { ny = cd.kind === "nw" || cd.kind === "ne" ? cd.oy + cd.oh - MIN : ny; nh = MIN; }
          setCalloutTransient(cd.id, { x: nx, y: ny, w: nw, h: nh });
        }
        return;
      }
      if (relDrag.current) {
        const rd = relDrag.current;
        if (!rd.active) {
          rd.active = true;
          beginInteraction(); // one undo step for the whole handle drag
        }
        const { x, y } = screenToContent(e.clientX, e.clientY);
        if (rd.kind === "bend") {
          setRelationBendTransient(rd.id, x - rd.midX, y - rd.midY);
        } else {
          // clamp the endpoint onto the node's border rectangle
          let nx = Math.max(-rd.w / 2, Math.min(rd.w / 2, x - rd.cx));
          let ny = Math.max(-rd.h / 2, Math.min(rd.h / 2, y - rd.cy));
          if (Math.abs(nx) / (rd.w / 2) >= Math.abs(ny) / (rd.h / 2)) nx = Math.sign(nx || 1) * (rd.w / 2);
          else ny = Math.sign(ny || 1) * (rd.h / 2);
          setRelationAnchorTransient(rd.id, rd.kind, nx, ny);
        }
        return;
      }
      if (nodeDrag.current) {
        const nd = nodeDrag.current;
        if (!nd.active && Math.hypot(e.clientX - nd.sx, e.clientY - nd.sy) > 4) {
          nd.active = true;
          beginInteraction(); // one undo step for the whole drag
        }
        if (nd.active) {
          const scale = vpRef.current.scale;
          const dx = (e.clientX - nd.sx) / scale;
          const dy = (e.clientY - nd.sy) / scale;
          setNodeOffset(nd.id, nd.baseDx + dx, nd.baseDy + dy);
          const { x, y } = screenToContent(e.clientX, e.clientY);
          setDropInfo(computeDrop(x, y, nd.exclude));
        }
        return;
      }
      if (pan.current.active) {
        const dx = e.clientX - pan.current.sx;
        const dy = e.clientY - pan.current.sy;
        if (Math.hypot(dx, dy) > 3) pan.current.moved = true;
        setVp((v) => ({ ...v, tx: pan.current.ox + dx, ty: pan.current.oy + dy }));
        return;
      }
      if (marquee.current.active) {
        const { lx, ly } = screenToContent(e.clientX, e.clientY);
        setMarqueeRect((r) => (r ? { ...r, w: lx - r.x, h: ly - r.y } : r));
      }
    };
    const onUp = () => {
      if (nodeWidthResize.current) {
        nodeWidthResize.current = null;
        return;
      }
      if (imgResize.current) {
        imgResize.current = null; // beginInteraction で履歴は1ステップ済み
        return;
      }
      if (calloutDrag.current) {
        const cd = calloutDrag.current;
        calloutDrag.current = null;
        // no drag movement → treat as click (selection already happened on pointerdown)
        if (!cd.active) return;
        return;
      }
      if (relDrag.current) {
        relDrag.current = null;
        return;
      }
      if (nodeDrag.current) {
        const nd = nodeDrag.current;
        nodeDrag.current = null;
        const drop = dropInfoRef.current;
        setDropInfo(null);
        if (nd.active && drop) {
          // change parent / reorder among siblings (free placement not allowed)
          useMapStore.getState().moveNodes(nd.ids, drop.targetId, drop.mode);
        } else if (nd.active && nd.isFloating) {
          // floating topics may be freely repositioned — keep the offset set during the drag
        } else if (nd.active) {
          // regular node not dropped on a target — snap back to the tidy auto-layout
          useMapStore.getState().cancelInteraction();
        } else if (nd.wasSelected) {
          // 既に選択済みのノードを再クリック → 編集開始。
          // 未選択ノードの初回クリックは選択のみ（十字キー移動を可能にするため編集には入らない）。
          useMapStore.getState().startEditing(nd.id);
        }
        return;
      }
      if (pan.current.active) {
        pan.current.active = false;
        return;
      }
      if (marquee.current.active) {
        marquee.current.active = false;
        const r = marqueeRectRef.current;
        setMarqueeRect(null);
        if (r && (Math.abs(r.w) > 6 || Math.abs(r.h) > 6)) {
          const v = vpRef.current;
          // convert screen rect to content rect
          const x0 = (Math.min(r.x, r.x + r.w) - v.tx) / v.scale;
          const x1 = (Math.max(r.x, r.x + r.w) - v.tx) / v.scale;
          const y0 = (Math.min(r.y, r.y + r.h) - v.ty) / v.scale;
          const y1 = (Math.max(r.y, r.y + r.h) - v.ty) / v.scale;
          const ids = nodesRef.current
            .filter((n) => n.x >= x0 && n.x <= x1 && n.y >= y0 && n.y <= y1)
            .map((n) => n.id);
          // 吹き出しも範囲内（本体中心が矩形内）なら選択対象に含める
          const calloutIds = (useMapStore.getState().doc.callouts ?? [])
            .filter((c) => { const cx = c.x + c.w / 2, cy = c.y + c.h / 2; return cx >= x0 && cx <= x1 && cy >= y0 && cy <= y1; })
            .map((c) => c.id);
          if (ids.length || calloutIds.length) setRegionSelection(ids, calloutIds);
          else select(null); // also clears boundary/relation/summary/callout (see store)
        } else {
          // plain click on empty canvas: unfocus everything
          select(null);
        }
      }
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      const typing = target.tagName === "TEXTAREA" || target.tagName === "INPUT" || target.isContentEditable;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        redo();
        return;
      }
      // Ctrl+A: select every node across the main tree and floating roots (so the user can
      // bulk-delete with one keystroke).
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "a") {
        if (typing) return; // let inputs/textarea select their own text
        e.preventDefault();
        const ids: string[] = [];
        const walk = (n: MindNode) => { ids.push(n.id); n.children.forEach(walk); };
        const d = useMapStore.getState().doc;
        for (const root of docRoots(d)) walk(root);
        const calloutIds = (d.callouts ?? []).map((c) => c.id);
        useMapStore.getState().setRegionSelection(ids, calloutIds);
        return;
      }
      // Ctrl+C: 選択ノードのサブツリーをアプリ内クリップボードへコピー（子・スタイル・レイアウトすべて維持）。
      // 貼り付けは document の paste イベントで処理（選択ノードの子として挿入）。
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "c") {
        if (typing) return; // テキスト選択中は通常のコピーに任せる
        const s = useMapStore.getState();
        if (s.editingId || s.calloutSelectedId) return;
        const id = s.selectedIds[s.selectedIds.length - 1];
        const node = id ? s.getNode(id) : null;
        if (!node) return;
        e.preventDefault();
        nodeClipboard = JSON.parse(JSON.stringify(node)); // コピー時点のスナップショット
        return;
      }
      if (typing) return;
      // Shift+1 = Central Topic のみ展開 / Shift+N = 第(N-1)階層まで展開 / Shift+0 = 全展開。
      // 深さ (N-1) 以上を折りたたむ。Shift+数字は配列差で e.key が記号化するため e.code(DigitN) で判定。
      if (e.shiftKey && /^Digit[0-9]$/.test(e.code)) {
        e.preventDefault();
        const d = Number(e.code.slice(5));
        useMapStore.getState().collapseToLevel(d === 0 ? Infinity : d - 1);
        return;
      }
      const st = useMapStore.getState();
      if (e.key === "Escape" && st.linkingFrom !== null) {
        e.preventDefault();
        st.cancelLinking();
        return;
      }
      // キー長押しのオートリピート(e.repeat)では削除しない。テキスト編集で最後の1文字を消した
      // 勢いでノード→親ノードと連鎖削除される誤操作を防ぐ（単発の意図的な削除は従来どおり可能）。
      if ((e.key === "Delete" || e.key === "Backspace") && !e.repeat) {
        if (st.boundarySelectedId) {
          e.preventDefault();
          removeBoundary(st.boundarySelectedId);
          return;
        }
        if (st.relationSelectedId) {
          e.preventDefault();
          st.removeRelation(st.relationSelectedId);
          return;
        }
        if (st.summarySelectedId) {
          e.preventDefault();
          st.removeSummary(st.summarySelectedId);
          return;
        }
        if (st.calloutSelectedId && !st.selectedCalloutIds.length && !st.selectedIds.length) {
          e.preventDefault();
          st.removeCallout(st.calloutSelectedId);
          return;
        }
        if (st.selectedIds.length || st.selectedCalloutIds.length) {
          e.preventDefault();
          if (st.selectedIds.length === 1 && !st.selectedCalloutIds.length) {
            deleteNode(st.selectedIds[0]); // 単一ノードは親へフォーカス移動（従来動作）
          } else {
            st.deleteSelection(st.selectedIds, st.selectedCalloutIds); // 複数/吹き出し含む→1回の履歴でまとめて削除
          }
          return;
        }
      }
      const id = st.selectedIds[st.selectedIds.length - 1];
      if (!id) return;
      if (e.key === "Tab") {
        e.preventDefault();
        if (e.shiftKey) st.navigateBack(id); // Shift+Tab: 直前の兄弟（無ければ親）へ
        else addChild(id);
      } else if (e.key === "Enter") {
        e.preventDefault();
        addSibling(id);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        st.navigateDir(id, "up");
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        st.navigateDir(id, "down");
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        st.navigateDir(id, "left");
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        st.navigateDir(id, "right");
      } else if (e.key === "F2") {
        e.preventDefault();
        startEditing(id);
      } else if (e.key === " ") {
        e.preventDefault();
        toggleCollapse(id);
      } else if ((e.key.length === 1 || e.keyCode === 229 || e.isComposing) && !e.ctrlKey && !e.metaKey && !e.altKey) {
        // 選択中ノードで印字キー/IME → 文字は自前で挿入せず「編集モードに入るだけ」。
        // 自前で1文字目を入れると IME を通らず半角になるため。文字入力は編集エディタに任せる。
        e.preventDefault();
        startEditing(id);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [addChild, addSibling, deleteNode, removeBoundary, startEditing, toggleCollapse, undo, redo]);

  // Native non-passive wheel listener so preventDefault actually blocks browser/page zoom
  // (React's onWheel is passive and cannot stop pinch-zoom).
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const handler = (e: WheelEvent) => {
      e.preventDefault();
      // Shift+wheel (or trackpad pinch, which arrives as ctrlKey) zooms; plain scroll pans.
      if (e.shiftKey || e.ctrlKey) {
        const rect = el.getBoundingClientRect();
        const cx = e.clientX - rect.left;
        const cy = e.clientY - rect.top;
        const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
        setVp((v) => {
          const scale = Math.min(3, Math.max(0.2, v.scale * factor));
          const k = scale / v.scale;
          return { scale, tx: cx - (cx - v.tx) * k, ty: cy - (cy - v.ty) * k };
        });
      } else {
        setVp((v) => ({ ...v, tx: v.tx - e.deltaX, ty: v.ty - e.deltaY }));
      }
    };
    el.addEventListener("wheel", handler, { passive: false });
    return () => el.removeEventListener("wheel", handler);
  }, []);

  const onBgPointerDown = (e: React.PointerEvent) => {
    const rect = containerRef.current!.getBoundingClientRect();
    // middle mouse button = pan (mouse users); two-finger scroll also pans.
    if (e.button === 1) {
      e.preventDefault();
      pan.current = { active: true, moved: false, sx: e.clientX, sy: e.clientY, ox: vp.tx, oy: vp.ty };
      return;
    }
    if (e.button !== 0) return;
    // left drag on empty canvas = rubber-band selection (default)
    marquee.current.active = true;
    setMarqueeRect({ x: e.clientX - rect.left, y: e.clientY - rect.top, w: 0, h: 0 });
  };

  const onNodePointerDown = (e: React.PointerEvent, node: LaidOutNode) => {
    e.stopPropagation();
    if (e.button !== 0) return;
    // 関連線 drawing mode: clicks pick source then target, no drag/select
    if (useMapStore.getState().linkingFrom !== null) {
      useMapStore.getState().nodeClickedForLink(node.id);
      return;
    }
    if (e.ctrlKey || e.metaKey || e.shiftKey) {
      select(node.id, true);
      return; // multi-select, no drag
    }
    const alreadyMulti = selectedIds.length > 1 && selectedIds.includes(node.id);
    const wasSelected = selectedIds.length === 1 && selectedIds[0] === node.id;
    if (!selectedIds.includes(node.id)) select(node.id);
    // drag moves this node (or all selected nodes) to change parent / reorder
    const ids = alreadyMulti ? [...selectedIds] : [node.id];
    const exclude = new Set<string>();
    ids.forEach((id) => {
      const n = findNodeInDoc(doc, id);
      if (n) collectSubtreeIds(n).forEach((x) => exclude.add(x));
    });
    const base = node.node.offset ?? { dx: 0, dy: 0 };
    const isFloating = (doc.floating ?? []).some((f) => f.id === node.id);
    nodeDrag.current = {
      id: node.id,
      ids,
      sx: e.clientX,
      sy: e.clientY,
      active: false,
      baseDx: base.dx,
      baseDy: base.dy,
      wasSelected,
      isFloating,
      exclude,
    };
  };

  const editingNode = editingId ? nodes.find((n) => n.id === editingId) : null;
  const editingCallout = editingId ? (doc.callouts ?? []).find((c) => c.id === editingId) : null;

  // 編集中も画像を見せ続けるための「画像分の上余白」(content 単位)。
  // >0 ならエディタ背景を透明にし、SVG 側で描かれている画像をそのまま見せ、
  // テキストは画像の下から始まるよう paddingTop を入れる（画像と文字が重ならない）。
  const editNodeImgPad = (() => {
    if (!editingNode) return 0;
    const mc = measureNode(editingNode.node);
    if (mc.imgW <= 0) return 0;
    const textH = mc.hasText ? mc.lines.length * mc.lineH : 0;
    const maxImgW = Math.max(0, editingNode.width - 32);
    const maxImgH = Math.max(0, editingNode.height - 18 - textH);
    const ratio = Math.min(1, maxImgW / mc.imgW, maxImgH / mc.imgH);
    const imgH = mc.imgH * ratio;
    if (imgH <= 1) return 0;
    const gap = mc.hasText ? 6 : 0;
    const contentH = imgH + gap + textH;
    const topOffset = Math.max(0, (editingNode.height - contentH) / 2); // contentTop - nodeTop
    return topOffset + imgH + gap;
  })();
  const editCalloutImgPad = (() => {
    if (!editingCallout?.image || editingCallout.image.w <= 0) return 0;
    const c = editingCallout;
    const pad = 10;
    const innerW = Math.max(4, c.w - pad * 2);
    const innerH = Math.max(0, c.h - pad * 2);
    const hasTxt = !!(c.text || c.icon);
    const maxH = hasTxt ? innerH * 0.6 : innerH;
    const r = Math.max(0, Math.min(innerW / c.image!.w, maxH / c.image!.h)) * (c.image!.scale ?? 1);
    const imgH = c.image!.h * r;
    return imgH <= 1 ? 0 : pad + imgH;
  })();

  // Document-level paste: works even when no input is focused (a node is just selected).
  //  - image in clipboard => attach to the selected/edited node
  //  - text while editing  => let the textarea insert it (newlines preserved)
  //  - text while a node is selected => split lines into multiple nodes
  useEffect(() => {
    const handler = (e: ClipboardEvent) => {
      const tgt = e.target as HTMLElement | null;
      const inField = !!tgt && (tgt.tagName === "INPUT" || tgt.tagName === "TEXTAREA" || tgt.isContentEditable);
      const st = useMapStore.getState();
      const cd = e.clipboardData;
      if (!cd) return;
      // 画像はフォーカス状態に関わらずノード/吹き出しへ添付する（編集中の contentEditable へインライン挿入させない）
      // 実際に画像がある場合を最優先（明示的な画像コピーを優先）。
      const imgItem = Array.from(cd.items).find((it) => it.type.startsWith("image/"));
      if (imgItem) {
        const file = imgItem.getAsFile();
        const calloutId = st.calloutSelectedId; // 吹き出し選択中はそちらへ
        const nodeId = calloutId ? null : (st.editingId ?? st.selectedIds[st.selectedIds.length - 1] ?? null);
        if (file && (calloutId || nodeId)) {
          e.preventDefault();
          void loadImageForAttach(file).then((image) => {
            if (!image) return;
            if (calloutId) useMapStore.getState().updateCallout(calloutId, { image });
            else useMapStore.getState().setNodeImage(nodeId!, image);
          });
        }
        return;
      }
      // アプリ内でコピーしたノード（サブツリー）の貼り付け。選択ノードの子として、新 id・全スタイル維持で挿入。
      if (nodeClipboard && !inField && !st.editingId && !st.calloutSelectedId) {
        const targetId = st.selectedIds[st.selectedIds.length - 1] ?? null;
        if (targetId) {
          e.preventDefault();
          useMapStore.getState().pasteNodeSubtree(targetId, nodeClipboard);
          return;
        }
      }
      // テキストはフィールド入力中ならブラウザ標準の貼り付けに任せる（改行・部分スタイル維持）
      if (inField || st.editingId) return;
      const targetId = st.selectedIds[st.selectedIds.length - 1] ?? null;
      if (!targetId) return;
      const lines = (cd.getData("text") || "").split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length > 0);
      if (!lines.length) return;
      e.preventDefault();
      useMapStore.getState().pasteLines(targetId, lines);
    };
    document.addEventListener("paste", handler);
    return () => document.removeEventListener("paste", handler);
  }, []);

  // 実際のテキスト/要素コピー（DOM 選択あり）が起きたら、アプリ内ノードクリップボードをクリアする。
  // これにより「直近にコピーしたもの」が優先され、ノードコピー後に別物をコピーすれば
  // そちらが貼り付けられる（= 自然な recency）。ノードの Ctrl+C は DOM 選択が無く copy が
  // 発火しないため、ここで誤ってクリアされることはない。
  useEffect(() => {
    const onCopy = () => { nodeClipboard = null; };
    document.addEventListener("copy", onCopy);
    return () => document.removeEventListener("copy", onCopy);
  }, []);

  return (
    <div
      ref={containerRef}
      className="relative h-full w-full cursor-default overflow-hidden select-none"
    >
      <svg className="h-full w-full" id="mindmap-svg" style={{ overflow: "visible" }} onPointerDown={onBgPointerDown}>
        <defs>
          <marker id="rel-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0,0 L10,5 L0,10 z" fill="context-stroke" />
          </marker>
        </defs>
        <g transform={`translate(${vp.tx},${vp.ty}) scale(${vp.scale})`}>
          {mounted && <>
          {/* boundaries (behind everything) */}
          {boundaryRects.map((b) => {
            const sel = b.id === boundarySelectedId;
            return (
              <g
                key={b.id}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  if (useMapStore.getState().linkingFrom !== null) { useMapStore.getState().nodeClickedForLink(b.id); return; }
                  selectBoundary(b.id);
                }}
                style={{ cursor: linkingFrom !== null ? "crosshair" : "pointer" }}
              >
                {/* 背面は塗りのみ（選択ヒット領域兼背景）。枠線・ラベルは前面 overlay で描画 */}
                <rect
                  x={b.x}
                  y={b.y}
                  width={b.width}
                  height={b.height}
                  rx={14}
                  fill={b.color}
                  fillOpacity={sel ? 0.12 : 0.07}
                />
              </g>
            );
          })}

          {edges.map((edge) => (
            <path
              key={edge.id}
              d={edge.path}
              fill="none"
              stroke={edge.color ?? theme.linkColor}
              strokeWidth={2}
              strokeOpacity={0.85}
            />
          ))}

          {nodes.map((n) => {
            const st = resolvedStyle(n, theme);
            const x = n.x - n.width / 2;
            const y = n.y - n.height / 2;
            const selected = selectedIds.includes(n.id);
            const isLinkSource = linkingFrom === n.id;
            const isMergeTarget = dropInfo?.targetId === n.id && dropInfo.mode === "child";
            const linkStroke = isLinkSource ? "#16a34a" : selected ? "#3b82f6" : st.border;
            const mc = measureNode(n.node);
            const lines = mc.lines;
            // Scale the displayed image down if the node's final width/height (which the
            // layout may have overridden — e.g. table cells) is smaller than the image's
            // natural display size. Without this the image overflows the node box.
            const textH = mc.hasText ? lines.length * mc.lineH : 0;
            const maxImgW = Math.max(0, n.width - 32);    // inner width minus left/right padding
            const maxImgH = Math.max(0, n.height - 18 - textH); // inner height minus padding & text
            const imgRatio = mc.imgW > 0 ? Math.min(1, maxImgW / mc.imgW, maxImgH / mc.imgH) : 1;
            const displayImgW = mc.imgW * imgRatio;
            const displayImgH = mc.imgH * imgRatio;
            const gap = displayImgW && mc.hasText ? 6 : 0;
            const contentH = displayImgH + gap + textH;
            const contentTop = n.y - contentH / 2;
            const imgX = n.x - displayImgW / 2;
            const textCenterY = contentTop + displayImgH + gap + (mc.hasText ? textH / 2 : 0);
            return (
              <g key={n.id} onPointerDown={(e) => onNodePointerDown(e, n)} onDoubleClick={(e) => { e.stopPropagation(); startEditing(n.id); }} style={{ cursor: linkingFrom !== null ? "crosshair" : "grab" }}>
                {/* selection box: thin light-blue frame around the selected node */}
                {selected && (
                  <rect
                    x={x - 5}
                    y={y - 5}
                    width={n.width + 10}
                    height={n.height + 10}
                    rx={radiusFor(st.shape, n.height) + 4}
                    fill="none"
                    stroke="#7dd3fc"
                    strokeWidth={1.5}
                  />
                )}
                {/* ノード幅リサイズハンドル（選択時に右端中央に表示） */}
                {selected && st.shape !== "underline" && (
                  <rect
                    x={x + n.width - 3}
                    y={n.y - 10}
                    width={6}
                    height={20}
                    rx={2}
                    fill="#ffffff"
                    stroke="#3b82f6"
                    strokeWidth={1.5}
                    style={{ cursor: "ew-resize" }}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      nodeWidthResize.current = { id: n.id, sx: e.clientX, startW: n.width, active: false };
                    }}
                  />
                )}
                {/* drop-as-child の対象親ノードを緑の破線で囲む（どの親に紐づくか明示） */}
                {isMergeTarget && (
                  <rect
                    x={x - 5}
                    y={y - 5}
                    width={n.width + 10}
                    height={n.height + 10}
                    rx={radiusFor(st.shape, n.height) + 4}
                    fill="none"
                    stroke="#22c55e"
                    strokeWidth={2}
                    strokeDasharray="6 4"
                  />
                )}
                {st.shape === "underline" ? (
                  <>
                    {/* 透明の当たり判定（テキスト無しでもノード全体をクリック/選択できる） */}
                    <rect x={x} y={n.y - n.height / 2} width={n.width} height={n.height} fill="transparent" />
                    <line x1={x} y1={n.y + n.height / 2} x2={x + n.width} y2={n.y + n.height / 2} stroke={st.border} strokeWidth={2} />
                  </>
                ) : (
                  <rect
                    x={x}
                    y={y}
                    width={n.width}
                    height={n.height}
                    rx={radiusFor(st.shape, n.height)}
                    fill={st.background}
                    stroke={linkStroke}
                    strokeWidth={selected || isLinkSource ? 2.5 : 1.5}
                  />
                )}
                {displayImgW > 1 && (
                  <image href={n.node.image!.src} x={imgX} y={contentTop} width={displayImgW} height={displayImgH} preserveAspectRatio="xMidYMid meet" />
                )}
                {/* 画像リサイズハンドル（選択時に画像右下に表示。掴んでドラッグで拡大縮小） */}
                {selected && displayImgW > 1 && (
                  <rect
                    x={imgX + displayImgW - 5}
                    y={contentTop + displayImgH - 5}
                    width={10}
                    height={10}
                    fill="#ffffff"
                    stroke="#3b82f6"
                    strokeWidth={1.5}
                    style={{ cursor: "nwse-resize" }}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      const scale0 = n.node.image!.scale ?? 1;
                      imgResize.current = { kind: "node", id: n.id, sx: e.clientX, scale0, baseW: displayImgW / scale0, active: false };
                    }}
                  />
                )}
                {/* interactive checkbox at the node's left — click to toggle checked/unchecked */}
                {n.node.checkbox !== undefined && (() => {
                  const cb = st.fontSize;                 // square side
                  const cbX = x + 16;                     // node left + PADDING_X
                  const cbY = n.y - cb / 2;
                  const checked = n.node.checkbox === true;
                  return (
                    <g onPointerDown={(e) => { e.stopPropagation(); toggleChecked(n.id); }} style={{ cursor: "pointer" }}>
                      <rect x={cbX} y={cbY} width={cb} height={cb} rx={3}
                        fill={checked ? "#16a34a" : "#ffffff"} stroke={checked ? "#16a34a" : "#9ca3af"} strokeWidth={1.5} />
                      {checked && (
                        <path d={`M${cbX + cb * 0.24},${cbY + cb * 0.52} L${cbX + cb * 0.42},${cbY + cb * 0.70} L${cbX + cb * 0.76},${cbY + cb * 0.28}`}
                          fill="none" stroke="#ffffff" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
                      )}
                    </g>
                  );
                })()}
                {/* リッチテキスト(部分スタイル): run ごとに tspan + 装飾線 */}
                {editingId !== n.id && mc.hasText && n.node.runs?.length ? (() => {
                  const textStartX = x + 16 + mc.cbW;
                  const iconW = n.node.icon ? st.fontSize * 1.4 : 0;
                  const rlines = wrapRuns(n.node);
                  const line0CenterY = textCenterY - (rlines.length - 1) * st.fontSize * 0.7;
                  const sw = Math.max(1, st.fontSize / 14);
                  // ハイライト(文字背景): run > ノード単位 の優先。transparent/未設定は描かない。
                  const nodeHL = n.node.style?.highlight;
                  const hlColor = (c?: string): string | null => { const h = c ?? nodeHL; return h && h !== "transparent" ? h : null; };
                  return rlines.map((segs, li) => {
                    const cy = line0CenterY + li * st.fontSize * 1.4;
                    let sx = textStartX + (li === 0 ? iconW : 0);
                    let hx = textStartX + (li === 0 ? iconW : 0);
                    return (
                      <g key={`rl${li}`}>
                        {/* ハイライト矩形はテキストより先に描いて背面に置く */}
                        {segs.map((s, si) => {
                          const x0 = hx; hx += s.w; const h = hlColor(s.highlight);
                          return h ? <rect key={`h${si}`} x={x0} y={cy - st.fontSize * 0.62} width={s.w} height={st.fontSize * 1.24} fill={h} /> : null;
                        })}
                        <text x={textStartX} y={cy} textAnchor="start" dominantBaseline="central" fontFamily={n.node.style?.fontFamily ?? fontFamily} fontSize={st.fontSize}>
                          {li === 0 && n.node.icon ? <tspan>{n.node.icon + " "}</tspan> : null}
                          {segs.map((s, si) => (
                            <tspan key={si} fontWeight={s.bold ? 700 : st.fontWeight} fontStyle={s.italic ? "italic" : undefined} fill={s.color ?? st.color}>
                              {s.text || " "}
                            </tspan>
                          ))}
                        </text>
                        {segs.map((s, si) => {
                          const segX = sx;
                          sx += s.w;
                          if (!s.underline && !s.strike) return null;
                          const col = s.color ?? st.color;
                          return (
                            <g key={`d${si}`}>
                              {s.underline && <line x1={segX} y1={cy + st.fontSize * 0.55} x2={segX + s.w} y2={cy + st.fontSize * 0.55} stroke={col} strokeWidth={sw} />}
                              {s.strike && <line x1={segX} y1={cy} x2={segX + s.w} y2={cy} stroke={col} strokeWidth={sw} />}
                            </g>
                          );
                        })}
                      </g>
                    );
                  });
                })() : null}

                {/* プレーン: ノード単位ハイライト（文字背景）。テキストより先に描いて背面へ。 */}
                {editingId !== n.id && mc.hasText && !n.node.runs?.length && n.node.style?.highlight && n.node.style.highlight !== "transparent" && (() => {
                  const textStartX = x + 16 + mc.cbW;
                  const line0CenterY = textCenterY - (lines.length - 1) * st.fontSize * 0.7;
                  return lines.map((_, i) => {
                    const cy = line0CenterY + i * st.fontSize * 1.4;
                    const w = mc.lineWidths[i] ?? mc.textW;
                    return <rect key={`hl-${i}`} x={textStartX} y={cy - st.fontSize * 0.62} width={w} height={st.fontSize * 1.24} fill={n.node.style!.highlight} />;
                  });
                })()}

                {/* プレーン(ノード単位スタイル)テキスト */}
                {editingId !== n.id && mc.hasText && !n.node.runs?.length && (() => {
                  // 中央左揃え: vertically centered (textCenterY), horizontally left-aligned at the
                  // node's left padding (PADDING_X = 16), shifted right past the checkbox (cbW).
                  const textStartX = x + 16 + mc.cbW;
                  return (
                    <text
                      key={`${textStartX},${textCenterY},${st.fontSize},${n.node.icon ?? ""},${mc.cbW},${n.node.text}`}
                      x={textStartX}
                      y={textCenterY}
                      textAnchor="start"
                      dominantBaseline="central"
                      fontFamily={n.node.style?.fontFamily ?? fontFamily}
                      fontSize={st.fontSize}
                      fontWeight={st.fontWeight}
                      fontStyle={n.node.style?.italic ? "italic" : undefined}
                      fill={st.color}
                    >
                      {lines.map((ln, i) => (
                        <tspan key={i} x={textStartX} dy={i === 0 ? -(lines.length - 1) * st.fontSize * 0.7 : st.fontSize * 1.4}>
                          {(i === 0 && n.node.icon ? n.node.icon + " " : "") + (ln || " ")}
                        </tspan>
                      ))}
                    </text>
                  );
                })()}

                {/* プレーン: ノード単位の下線 / 取り消し線（各行に明示線） */}
                {editingId !== n.id && mc.hasText && !n.node.runs?.length && (n.node.style?.underline || n.node.style?.strike) && (() => {
                  const lineStartX = n.x - n.width / 2 + 16 + mc.cbW;
                  const sw = Math.max(1, st.fontSize / 14);
                  const line0CenterY = textCenterY - (lines.length - 1) * st.fontSize * 0.7;
                  return lines.map((_, i) => {
                    const cy = line0CenterY + i * st.fontSize * 1.4;
                    const w = mc.lineWidths[i] ?? mc.textW; // 行ごとの実幅でテキスト分のみ描画
                    return (
                      <g key={`dec-${i}`}>
                        {n.node.style?.underline && (
                          <line x1={lineStartX} y1={cy + st.fontSize * 0.55} x2={lineStartX + w} y2={cy + st.fontSize * 0.55} stroke={st.color} strokeWidth={sw} />
                        )}
                        {n.node.style?.strike && (
                          <line x1={lineStartX} y1={cy} x2={lineStartX + w} y2={cy} stroke={st.color} strokeWidth={sw} />
                        )}
                      </g>
                    );
                  });
                })()}

                {n.node.url ? (() => {
                  // ノード右上の枠の外に小さな丸を置き、中に SVG リンク記号を描画（テキストと被らない）
                  // 右上角の枠線上に重ねる（テキストには被らず、枠と重なる位置）
                  const ux = n.x + n.width / 2;
                  const uy = n.y - n.height / 2;
                  const url = n.node.url;
                  return (
                    <g
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        const safe = /^https?:\/\//i.test(url) ? url : `https://${url}`;
                        window.open(safe, "_blank", "noopener,noreferrer");
                      }}
                      style={{ cursor: "pointer" }}
                    >
                      <title>{url}</title>
                      <circle cx={ux} cy={uy} r={7} fill="#ffffff" stroke="#3b82f6" strokeWidth={1.5} />
                      {/* simple link glyph: two diagonal chain segments */}
                      <path
                        d={`M${ux - 2.5},${uy + 1} l-1.5,-1.5 a2,2 0 0 1 0,-2.8 l1.5,-1.5 M${ux + 2.5},${uy - 1} l1.5,1.5 a2,2 0 0 1 0,2.8 l-1.5,1.5 M${ux - 2},${uy + 0.5} l4,-1`}
                        fill="none"
                        stroke="#3b82f6"
                        strokeWidth={1.2}
                        strokeLinecap="round"
                      />
                    </g>
                  );
                })() : null}

                {n.node.children.length > 0 ? (() => {
                  const tcx = n.x + n.togglePos.dx;
                  const tcy = n.y + n.togglePos.dy;
                  return (
                    <g onPointerDown={(e) => { e.stopPropagation(); toggleCollapse(n.id); }} style={{ cursor: "pointer" }}>
                      <circle cx={tcx} cy={tcy} r={8} fill="#ffffff" stroke={st.border} strokeWidth={1.5} />
                      <text x={tcx} y={tcy} textAnchor="middle" dominantBaseline="central" fontSize={12} fill="#374151">
                        {n.node.collapsed ? n.node.children.length : "−"}
                      </text>
                    </g>
                  );
                })() : null}

                {/* 単一選択（クリックで編集状態）に「子を追加」する青い + ボタン。編集中も表示する。 */}
                {selected && selectedIds.length === 1 ? (() => {
                  // 折りたたみトグルが右にある場合はその外側に置く
                  const hasRightToggle = n.node.children.length > 0 && n.togglePos.dy === 0 && n.togglePos.dx > 0;
                  const ax = n.x + n.width / 2 + (hasRightToggle ? 30 : 14);
                  const ay = n.y;
                  return (
                    <g onPointerDown={(e) => { e.stopPropagation(); addChild(n.id); }} style={{ cursor: "pointer" }}>
                      <title>子トピックを追加</title>
                      <circle cx={ax} cy={ay} r={9} fill="#3b82f6" />
                      <path d={`M${ax - 4},${ay} h8 M${ax},${ay - 4} v8`} stroke="#ffffff" strokeWidth={1.8} strokeLinecap="round" />
                    </g>
                  );
                })() : null}
              </g>
            );
          })}

          {/* 枠線(boundary)を前面に: 塗りは背面のまま、破線の枠とラベルをノードの上へ重ねる */}
          {boundaryRects.map((b) => (
            <g key={`bf-${b.id}`} style={{ pointerEvents: "none" }}>
              <rect
                x={b.x} y={b.y} width={b.width} height={b.height} rx={14}
                fill="none" stroke={b.color} strokeWidth={b.id === boundarySelectedId ? 2.5 : 1.5} strokeDasharray="6 4"
              />
              {b.label ? (
                <text x={b.x + 10} y={b.y + 14} fontSize={13} fontWeight={600} fill={b.color} fontFamily={fontFamily}>
                  {b.label}
                </text>
              ) : null}
            </g>
          ))}

          {/* remote collaborators' live focus: colored ring + name pill on the object each is
              editing (node / callout / boundary / relation / summary). Geometry is resolved from
              the already-computed layout, so this adds no extra layout cost. */}
          {remoteFoci.map((f) => {
            let box: { x: number; y: number; w: number; h: number } | null = null;
            if (f.kind === "node") {
              const n = nodes.find((nn) => nn.id === f.objectId);
              if (n) box = { x: n.x - n.width / 2, y: n.y - n.height / 2, w: n.width, h: n.height };
            } else if (f.kind === "callout") {
              const c = (doc.callouts ?? []).find((cc) => cc.id === f.objectId);
              if (c) box = { x: c.x, y: c.y, w: c.w, h: c.h };
            } else if (f.kind === "boundary") {
              const b = boundaryRects.find((bb) => bb.id === f.objectId);
              if (b) box = { x: b.x, y: b.y, w: b.width, h: b.height };
            } else if (f.kind === "summary") {
              const s = summaryBraces.find((ss) => ss.id === f.objectId);
              if (s) box = { x: s.bbox.x, y: s.bbox.y, w: s.bbox.w, h: s.bbox.h };
            } else if (f.kind === "relation") {
              const r = relationPaths.find((rr) => rr.id === f.objectId);
              if (r) box = { x: r.labelX - 30, y: r.labelY - 14, w: 60, h: 28 };
            }
            if (!box) return null;
            const label = (f.editing ? "🔒 " : "") + f.name; // 編集中はロック表示
            const pillW = label.length * 9 + 14;
            return (
              <g key={f.id} style={{ pointerEvents: "none" }}>
                <rect x={box.x - 3} y={box.y - 3} width={box.w + 6} height={box.h + 6} rx={10} fill="none" stroke={f.color} strokeWidth={2} strokeDasharray={f.editing ? undefined : "5 4"} />
                <g transform={`translate(${box.x + box.w / 2},${box.y - 16})`}>
                  <rect x={-pillW / 2} y={-10} width={pillW} height={18} rx={9} fill={f.color} />
                  <text x={0} y={0} textAnchor="middle" dominantBaseline="central" fontSize={11} fontWeight={600} fill="#ffffff" fontFamily={fontFamily}>
                    {label}
                  </text>
                </g>
              </g>
            );
          })}

          {/* sibling reorder insertion indicator (green dashed line)。
              兄弟挿入の親(対象ノードの親)を緑破線で囲み、挿入線と親を線でつないで紐づき先を明示。 */}
          {dropInfo?.line && (() => {
            const L = dropInfo.line;
            const midX = (L.x1 + L.x2) / 2;
            const midY = (L.y1 + L.y2) / 2;
            const parentId = parentMap.get(dropInfo.targetId);
            const parent = parentId ? nodes.find((n) => n.id === parentId) : null;
            return (
              <g style={{ pointerEvents: "none" }}>
                <line x1={L.x1} y1={L.y1} x2={L.x2} y2={L.y2} stroke="#22c55e" strokeWidth={3} strokeDasharray="6 4" strokeLinecap="round" />
                {parent && (
                  <>
                    <rect
                      x={parent.x - parent.width / 2 - 5}
                      y={parent.y - parent.height / 2 - 5}
                      width={parent.width + 10}
                      height={parent.height + 10}
                      rx={10}
                      fill="none"
                      stroke="#22c55e"
                      strokeWidth={2}
                      strokeDasharray="6 4"
                    />
                    {/* 親のレイアウトに沿ったコネクタ形状で挿入位置へ伸ばす */}
                    <path d={previewConnectorPath(doc, parent, { x: midX, y: midY, width: 80, height: 28 })} fill="none" stroke="#22c55e" strokeWidth={2} strokeDasharray="4 4" strokeLinecap="round" />
                  </>
                )}
              </g>
            );
          })()}


          {/* summaries (braces) */}
          {summaryBraces.map((b) => {
            const sel = b.id === summarySelectedId;
            return (
              <g key={b.id} onPointerDown={(e) => { e.stopPropagation(); if (useMapStore.getState().linkingFrom !== null) { useMapStore.getState().nodeClickedForLink(b.id); return; } selectSummary(b.id); }} style={{ cursor: linkingFrom !== null ? "crosshair" : "pointer" }}>
                {sel && (
                  <rect x={b.bbox.x - 6} y={b.bbox.y - 6} width={b.bbox.w + 12} height={b.bbox.h + 12} rx={8} fill="none" stroke="#7dd3fc" strokeWidth={1.5} />
                )}
                <path
                  d={b.path}
                  fill="none"
                  stroke={b.color}
                  strokeWidth={sel ? 3 : 2}
                  onDoubleClick={(e) => { e.stopPropagation(); setLabelEdit({ kind: "summary", id: b.id, x: b.labelX, y: b.labelY, value: b.label }); }}
                />
                {/* label shown only when set (default has no text); double-click brace/label to edit */}
                {b.label && labelEdit?.id !== b.id && (
                  <text x={b.labelX} y={b.labelY} dominantBaseline="central" fontSize={14} fontWeight={600} fill={b.color} fontFamily={fontFamily}
                    style={{ cursor: "text" }}
                    onDoubleClick={(e) => { e.stopPropagation(); setLabelEdit({ kind: "summary", id: b.id, x: b.labelX, y: b.labelY, value: b.label }); }}>
                    {b.label}
                  </text>
                )}
              </g>
            );
          })}

          {/* relations (association arrows) */}
          {relationPaths.map((r) => {
            const sel = r.id === relationSelectedId;
            return (
              <g key={r.id} onPointerDown={(e) => { e.stopPropagation(); selectRelation(r.id); }} style={{ cursor: "pointer" }}>
                {/* fat invisible hit area; double-click to edit the label */}
                <path
                  d={r.path}
                  fill="none"
                  stroke="transparent"
                  strokeWidth={14}
                  onDoubleClick={(e) => { e.stopPropagation(); setLabelEdit({ kind: "relation", id: r.id, x: r.labelX, y: r.labelY, value: r.label }); }}
                />
                <path
                  d={r.path}
                  fill="none"
                  stroke={r.color}
                  strokeWidth={sel ? 3 : 2}
                  strokeDasharray={r.dashed ? "6 4" : undefined}
                  markerEnd="url(#rel-arrow)"
                  style={{ pointerEvents: "none" }}
                />
                {/* draggable handles (only when selected): curve angle + both endpoints */}
                {sel && (
                  <>
                    <circle cx={r.ctrlX} cy={r.ctrlY} r={6} fill="#ffffff" stroke={r.color} strokeWidth={2} style={{ cursor: "move" }}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        const rel = doc.relations?.find((x) => x.id === r.id);
                        const a = findRelEndpoint(rel?.from);
                        const b = findRelEndpoint(rel?.to);
                        if (a && b) relDrag.current = { id: r.id, kind: "bend", midX: (a.x + b.x) / 2, midY: (a.y + b.y) / 2, active: false };
                      }} />
                    <circle cx={r.ax} cy={r.ay} r={6} fill={r.color} stroke="#ffffff" strokeWidth={2} style={{ cursor: "crosshair" }}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        const rel = doc.relations?.find((x) => x.id === r.id);
                        const node = findRelEndpoint(rel?.from);
                        if (node) relDrag.current = { id: r.id, kind: "from", cx: node.x, cy: node.y, w: node.width, h: node.height, active: false };
                      }} />
                    <circle cx={r.bx} cy={r.by} r={6} fill={r.color} stroke="#ffffff" strokeWidth={2} style={{ cursor: "crosshair" }}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        const rel = doc.relations?.find((x) => x.id === r.id);
                        const node = findRelEndpoint(rel?.to);
                        if (node) relDrag.current = { id: r.id, kind: "to", cx: node.x, cy: node.y, w: node.width, h: node.height, active: false };
                      }} />
                  </>
                )}
                {/* label: shown only when set (default has no text); double-click to edit */}
                {r.label && labelEdit?.id !== r.id && (
                  <text x={r.labelX} y={r.labelY} textAnchor="middle" dominantBaseline="central" fontSize={12} fill={r.color} fontFamily={fontFamily}
                    stroke="#ffffff" strokeWidth={4} paintOrder="stroke" strokeLinejoin="round"
                    style={{ cursor: "text" }}
                    onDoubleClick={(e) => { e.stopPropagation(); setLabelEdit({ kind: "relation", id: r.id, x: r.labelX, y: r.labelY, value: r.label }); }}>
                    {r.label}
                  </text>
                )}
              </g>
            );
          })}

          {/* 吹き出し: PowerPoint-style free annotation. Drag body to move, corners to resize,
              tip handle to redirect the tail. Lives outside the node tree entirely. */}
          {(doc.callouts ?? []).map((c) => {
            const sel = c.id === calloutSelectedId || selectedCalloutIds.includes(c.id);
            const hasTail = c.tail ?? true;
            const shape = calloutShape(c.x, c.y, c.w, c.h, c.tipX, c.tipY, c.shape ?? "round");
            const fill = c.background ?? "#fef9c3";
            const stroke = c.color ?? "#a16207";
            const fs = c.fontSize ?? 14;
            // 画像の表示矩形（contain×倍率）。IIFE とリサイズハンドルで共有。
            const imgGeom = (() => {
              if (!c.image || c.image.w <= 0) return null;
              const pad = 10;
              const innerW = Math.max(4, c.w - pad * 2);
              const innerTop = c.y + pad, innerBottom = c.y + c.h - pad;
              const hasTxt = !!(c.text || c.icon);
              const maxH = hasTxt ? (innerBottom - innerTop) * 0.6 : innerBottom - innerTop;
              const r = Math.max(0, Math.min(innerW / c.image.w, maxH / c.image.h)) * (c.image.scale ?? 1);
              const iw = c.image.w * r, ih = c.image.h * r;
              return { x: c.x + c.w / 2 - iw / 2, y: innerTop, w: iw, h: ih };
            })();
            const startDrag = (e: React.PointerEvent, kind: CalloutDragKind) => {
              e.stopPropagation();
              calloutDrag.current = {
                id: c.id, kind, sx: e.clientX, sy: e.clientY,
                ox: c.x, oy: c.y, ow: c.w, oh: c.h, otipX: c.tipX, otipY: c.tipY,
                active: false,
              };
            };
            return (
              <g key={c.id} onPointerDown={(e) => {
                e.stopPropagation();
                if (useMapStore.getState().linkingFrom !== null) { useMapStore.getState().nodeClickedForLink(c.id); return; }
                selectCallout(c.id);
              }}>
                {imgGeom && <clipPath id={`co-clip-${c.id}`}><path d={shape.body} /></clipPath>}
                {hasTail && <path d={shape.tail} fill={fill} stroke={stroke} strokeWidth={1.5} />}
                <path
                  d={shape.body}
                  fill={fill}
                  stroke={sel ? "#3b82f6" : stroke}
                  strokeWidth={sel ? 2.5 : 1.5}
                  style={{ cursor: linkingFrom !== null ? "crosshair" : "move" }}
                  onPointerDown={(e) => {
                    if (useMapStore.getState().linkingFrom !== null) { e.stopPropagation(); useMapStore.getState().nodeClickedForLink(c.id); return; }
                    selectCallout(c.id); startDrag(e, "move");
                  }}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    startEditingCallout(c.id);
                  }}
                />
                {(() => {
                  const pad = 10;
                  const cxC = c.x + c.w / 2;
                  const innerTop = c.y + pad, innerBottom = c.y + c.h - pad;
                  const hasText = !!(c.text || c.icon);
                  const els: React.ReactNode[] = [];
                  let textCenterY = c.y + c.h / 2;
                  if (imgGeom && c.image) {
                    els.push(<image key="img" href={c.image.src} x={imgGeom.x} y={imgGeom.y} width={imgGeom.w} height={imgGeom.h} preserveAspectRatio="xMidYMid meet" clipPath={`url(#co-clip-${c.id})`} />);
                    // テキストは枠内に収める（画像が大きくクリップされても押し出されないよう高さを上限）
                    if (hasText) { const ihCap = Math.min(imgGeom.h, innerBottom - innerTop); textCenterY = (imgGeom.y + ihCap + innerBottom) / 2; }
                  }
                  if (hasText && editingId !== c.id) {
                    // runs を行ごと・装飾セグメントごとに描画（文字単位リッチテキスト）。
                    // 下線/取消線は SVG text-decoration が central baseline でずれるため明示 line で描く。
                    const runs = getRuns(c);
                    const lines: { text: string; r: TextRun }[][] = [[]];
                    for (const rn of runs) {
                      const parts = rn.text.split("\n");
                      parts.forEach((p, i) => { if (i > 0) lines.push([]); if (p) lines[lines.length - 1].push({ text: p, r: rn }); });
                    }
                    const clh = fs * 1.3;
                    lines.forEach((segs, i) => {
                      const lineY = textCenterY + (i - (lines.length - 1) / 2) * clh;
                      const iconStr = i === 0 && c.icon ? c.icon + " " : "";
                      const iconW = iconStr ? measureLine(iconStr, fs, 400) : 0;
                      const segW = segs.map((s) => measureLine(s.text, fs, s.r.bold ? 700 : 400));
                      const total = iconW + segW.reduce((a, b) => a + b, 0);
                      let x = cxC - total / 2;
                      if (iconStr) {
                        els.push(<text key={`ic-${i}`} x={x} y={lineY} dominantBaseline="central" fontSize={fs} fill="#1f2937" fontFamily={fontFamily} style={{ pointerEvents: "none", userSelect: "none" }}>{iconStr}</text>);
                        x += iconW;
                      }
                      segs.forEach((s, j) => {
                        const w = segW[j];
                        const col = s.r.color ?? "#1f2937";
                        const hl = s.r.highlight;
                        if (hl && hl !== "transparent") els.push(<rect key={`hl-${i}-${j}`} x={x} y={lineY - fs * 0.62} width={w} height={fs * 1.24} fill={hl} />);
                        els.push(
                          <text key={`t-${i}-${j}`} x={x} y={lineY} dominantBaseline="central" fontSize={fs} fill={col} fontFamily={fontFamily}
                            fontWeight={s.r.bold ? 700 : undefined} fontStyle={s.r.italic ? "italic" : undefined}
                            style={{ pointerEvents: "none", userSelect: "none" }}>{s.text}</text>
                        );
                        const sw = Math.max(1, fs / 14);
                        if (s.r.underline) els.push(<line key={`u-${i}-${j}`} x1={x} y1={lineY + fs * 0.42} x2={x + w} y2={lineY + fs * 0.42} stroke={col} strokeWidth={sw} />);
                        if (s.r.strike) els.push(<line key={`s-${i}-${j}`} x1={x} y1={lineY} x2={x + w} y2={lineY} stroke={col} strokeWidth={sw} />);
                        x += w;
                      });
                    });
                  }
                  return <>{els}</>;
                })()}
                {c.checkbox !== undefined && (
                  <g onPointerDown={(e) => { e.stopPropagation(); updateCallout(c.id, { checkbox: !c.checkbox }); }} style={{ cursor: "pointer" }}>
                    <rect x={c.x + 8} y={c.y + 8} width={fs} height={fs} rx={3} fill={c.checkbox ? "#16a34a" : "#ffffff"} stroke={c.checkbox ? "#16a34a" : "#9ca3af"} strokeWidth={1.5} />
                    {c.checkbox && <path d={`M${c.x + 8 + fs * 0.24},${c.y + 8 + fs * 0.52} l${fs * 0.18},${fs * 0.2} l${fs * 0.36},${-fs * 0.46}`} fill="none" stroke="#ffffff" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />}
                  </g>
                )}
                {c.url && (() => {
                  const ux = c.x + c.w - 10, uy = c.y + 10, url = c.url;
                  return (
                    <g onPointerDown={(e) => { e.stopPropagation(); const safe = /^https?:\/\//i.test(url) ? url : `https://${url}`; window.open(safe, "_blank", "noopener,noreferrer"); }} style={{ cursor: "pointer" }}>
                      <title>{url}</title>
                      <circle cx={ux} cy={uy} r={7} fill="#ffffff" stroke="#3b82f6" strokeWidth={1.5} />
                      <path d={`M${ux - 2.5},${uy + 1} l-1.5,-1.5 a2,2 0 0 1 0,-2.8 l1.5,-1.5 M${ux + 2.5},${uy - 1} l1.5,1.5 a2,2 0 0 1 0,2.8 l-1.5,1.5 M${ux - 2},${uy + 0.5} l4,-1`} fill="none" stroke="#3b82f6" strokeWidth={1.2} strokeLinecap="round" />
                    </g>
                  );
                })()}
                {sel && imgGeom && imgGeom.w > 1 && (
                  <rect x={imgGeom.x + imgGeom.w - 5} y={imgGeom.y + imgGeom.h - 5} width={10} height={10}
                    fill="#ffffff" stroke="#3b82f6" strokeWidth={1.5} style={{ cursor: "nwse-resize" }}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      const scale0 = c.image!.scale ?? 1;
                      imgResize.current = { kind: "callout", id: c.id, sx: e.clientX, scale0, baseW: imgGeom.w / scale0, active: false };
                    }} />
                )}
                {sel && (
                  <>
                    {/* 4 corner resize handles */}
                    {([["nw", c.x, c.y], ["ne", c.x + c.w, c.y], ["sw", c.x, c.y + c.h], ["se", c.x + c.w, c.y + c.h]] as const).map(([k, hx, hy]) => (
                      <rect key={k} x={hx - 4} y={hy - 4} width={8} height={8} fill="#ffffff" stroke="#3b82f6" strokeWidth={1.5}
                        style={{ cursor: k === "nw" || k === "se" ? "nwse-resize" : "nesw-resize" }}
                        onPointerDown={(e) => startDrag(e, k)} />
                    ))}
                    {/* tail tip handle (吹き出し元を変更)。しっぽ無しのときは出さない。 */}
                    {hasTail && (
                      <circle cx={c.tipX} cy={c.tipY} r={6} fill="#ffffff" stroke="#3b82f6" strokeWidth={2}
                        style={{ cursor: "crosshair" }}
                        onPointerDown={(e) => startDrag(e, "tip")} />
                    )}
                  </>
                )}
              </g>
            );
          })}
          </>}
        </g>
      </svg>

      {linkingFrom !== null && (
        <div className="pointer-events-none absolute left-1/2 top-3 -translate-x-1/2 rounded-full bg-green-600 px-4 py-1.5 text-sm text-white shadow">
          {linkingFrom ? "関連線: 接続先のノードをクリック" : "関連線: 始点のノードをクリック（Escでキャンセル）"}
        </div>
      )}

      {marqueeRect && (
        <div
          className="pointer-events-none absolute border border-blue-400 bg-blue-400/10"
          style={{
            left: Math.min(marqueeRect.x, marqueeRect.x + marqueeRect.w),
            top: Math.min(marqueeRect.y, marqueeRect.y + marqueeRect.h),
            width: Math.abs(marqueeRect.w),
            height: Math.abs(marqueeRect.h),
          }}
        />
      )}

      {/* inline label editor: 吹き出し is multi-line (textarea, Enter=改行); summary/relation are single-line */}
      {labelEdit && (() => {
        const commit = () => {
          if (labelEdit.kind === "summary") updateSummary(labelEdit.id, { label: labelEdit.value });
          else updateRelation(labelEdit.id, { label: labelEdit.value });
          setLabelEdit(null);
        };
        const common = {
          autoFocus: true as const,
          value: labelEdit.value,
          onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setLabelEdit({ ...labelEdit, value: e.target.value }),
          onBlur: commit,
          style: { left: vp.tx + labelEdit.x * vp.scale, top: vp.ty + labelEdit.y * vp.scale, width: 140 },
        };
        return (
          <input
            {...common}
            onKeyDown={(e) => {
              if (e.key === "Enter") (e.target as HTMLInputElement).blur();
              else if (e.key === "Escape") setLabelEdit(null);
              e.stopPropagation();
            }}
            className="absolute z-20 -translate-x-1/2 -translate-y-1/2 rounded border-2 border-blue-500 bg-white px-1 text-center text-sm outline-none"
          />
        );
      })()}

      {editingNode ? (
        <RichEditor
          key={editingNode.id}
          target={editingNode.node}
          onTransient={(text, runs) => setRichTransient(editingNode.id, text, runs)}
          onCommit={(text, runs) => commitRich(editingNode.id, text, runs)}
          onSelectionChange={setEditingSel}
          onEnter={() => useMapStore.getState().stopEditing()}
          onTab={() => addChild(editingNode.id)}
          onShiftTab={() => useMapStore.getState().navigateBack(editingNode.id)}
          onExit={() => useMapStore.getState().stopEditing()}
          onDeleteEmpty={() => deleteNode(editingNode.id)}
          className="absolute z-10 overflow-hidden rounded-lg border-2 border-blue-500 px-2 py-1 text-left leading-tight outline-none"
          style={{
            left: vp.tx + (editingNode.x - editingNode.width / 2) * vp.scale,
            top: vp.ty + (editingNode.y - editingNode.height / 2) * vp.scale,
            minWidth: editingNode.width * vp.scale,
            minHeight: editingNode.height * vp.scale,
            fontSize: resolvedStyle(editingNode, theme).fontSize * vp.scale,
            fontWeight: resolvedStyle(editingNode, theme).fontWeight,
            fontFamily: editingNode.node.style?.fontFamily ?? fontFamily,
            background: editNodeImgPad > 0 ? "transparent" : resolvedStyle(editingNode, theme).background,
            paddingTop: editNodeImgPad > 0 ? editNodeImgPad * vp.scale : undefined,
            color: resolvedStyle(editingNode, theme).color,
            caretColor: resolvedStyle(editingNode, theme).color,
            whiteSpace: "pre-wrap",
            overflowWrap: "break-word",
            boxSizing: "border-box",
          }}
        />
      ) : null}

      {editingCallout ? (
        <RichEditor
          key={editingCallout.id}
          target={editingCallout}
          onTransient={(text, runs) => setRichTransient(editingCallout.id, text, runs)}
          onCommit={(text, runs) => commitRich(editingCallout.id, text, runs)}
          onSelectionChange={setEditingSel}
          onExit={() => startEditing(null)}
          className="absolute z-10 flex items-center justify-center overflow-hidden rounded-lg border-2 border-blue-500 text-center leading-tight outline-none"
          style={{
            left: vp.tx + editingCallout.x * vp.scale,
            top: vp.ty + editingCallout.y * vp.scale,
            width: editingCallout.w * vp.scale,
            height: editingCallout.h * vp.scale,
            fontSize: (editingCallout.fontSize ?? 14) * vp.scale,
            fontFamily,
            background: editCalloutImgPad > 0 ? "transparent" : (editingCallout.background ?? "#ffffff"),
            paddingTop: editCalloutImgPad > 0 ? editCalloutImgPad * vp.scale : undefined,
            color: "#1f2937",
            caretColor: "#1f2937",
            whiteSpace: "pre-wrap",
            overflowWrap: "break-word",
            boxSizing: "border-box",
          }}
        />
      ) : null}

      {/* gray scrollbars (track + draggable thumb) — bottom horizontal, right vertical */}
      <Scrollbars bounds={bounds} vp={vp} setVp={setVp} viewSize={viewSize} />


      <div className="absolute bottom-4 right-4 flex gap-1 rounded-lg bg-white/90 p-1 shadow">
        <button className="h-8 w-8 rounded text-lg hover:bg-gray-100" onClick={() => setVp((v) => ({ ...v, scale: Math.min(3, v.scale * 1.1) }))} title="Zoom in">
          +
        </button>
        <button className="h-8 w-8 rounded text-lg hover:bg-gray-100" onClick={() => setVp((v) => ({ ...v, scale: Math.max(0.2, v.scale / 1.1) }))} title="Zoom out">
          −
        </button>
        <button className="h-8 rounded px-2 text-sm hover:bg-gray-100" onClick={fit} title="Fit">
          Fit
        </button>
      </div>
    </div>
  );
}
