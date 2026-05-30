"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useMapStore } from "@/lib/store/mapStore";
import { layoutMindMap, computeBoundaryRects, computeRelationPaths, computeSummaryBraces, type LaidOutNode } from "@/lib/editor/layout";
import { getTheme } from "@/lib/editor/themes";
import type { NodeStyle } from "@/lib/editor/types";

interface Viewport {
  tx: number;
  ty: number;
  scale: number;
}

function collectSubtreeIds(node: { id: string; children?: { id: string; children?: unknown[] }[] }): Set<string> {
  const out = new Set<string>();
  const walk = (n: { id: string; children?: unknown[] }) => {
    out.add(n.id);
    (n.children as { id: string; children?: unknown[] }[] | undefined)?.forEach(walk);
  };
  walk(node);
  return out;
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


export default function MindMapCanvas() {
  const doc = useMapStore((s) => s.doc);
  const selectedIds = useMapStore((s) => s.selectedIds);
  const boundarySelectedId = useMapStore((s) => s.boundarySelectedId);
  const relationSelectedId = useMapStore((s) => s.relationSelectedId);
  const summarySelectedId = useMapStore((s) => s.summarySelectedId);
  const linkingFrom = useMapStore((s) => s.linkingFrom);
  const selectRelation = useMapStore((s) => s.selectRelation);
  const selectSummary = useMapStore((s) => s.selectSummary);
  const editingId = useMapStore((s) => s.editingId);
  const select = useMapStore((s) => s.select);
  const setSelection = useMapStore((s) => s.setSelection);
  const selectBoundary = useMapStore((s) => s.selectBoundary);
  const startEditing = useMapStore((s) => s.startEditing);
  const setText = useMapStore((s) => s.setText);
  const addChild = useMapStore((s) => s.addChild);
  const addSibling = useMapStore((s) => s.addSibling);
  const pasteLines = useMapStore((s) => s.pasteLines);
  const deleteNode = useMapStore((s) => s.deleteNode);
  const beginInteraction = useMapStore((s) => s.beginInteraction);
  const setNodeOffset = useMapStore((s) => s.setNodeOffset);
  const setRelationBendTransient = useMapStore((s) => s.setRelationBendTransient);
  const updateRelation = useMapStore((s) => s.updateRelation);
  const updateSummary = useMapStore((s) => s.updateSummary);
  const removeBoundary = useMapStore((s) => s.removeBoundary);
  const toggleCollapse = useMapStore((s) => s.toggleCollapse);
  const undo = useMapStore((s) => s.undo);
  const redo = useMapStore((s) => s.redo);

  const theme = getTheme(doc.theme);
  const { nodes, edges, bounds } = useMemo(() => layoutMindMap(doc), [doc]);
  const boundaryRects = useMemo(() => computeBoundaryRects(nodes, doc.boundaries), [nodes, doc.boundaries]);
  const relationPaths = useMemo(() => computeRelationPaths(nodes, doc.relations), [nodes, doc.relations]);
  const summaryBraces = useMemo(() => computeSummaryBraces(nodes, doc.summaries), [nodes, doc.summaries]);

  const containerRef = useRef<HTMLDivElement>(null);
  const [vp, setVp] = useState<Viewport>({ tx: 0, ty: 0, scale: 1 });
  const vpRef = useRef(vp);
  const nodesRef = useRef(nodes);

  const pan = useRef({ active: false, moved: false, sx: 0, sy: 0, ox: 0, oy: 0 });
  const marquee = useRef({ active: false });
  const [marqueeRect, setMarqueeRect] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  // free-move drag of a node (and its subtree) via manual offset; dropping onto another node merges
  const nodeDrag = useRef<{ id: string; sx: number; sy: number; active: boolean; baseDx: number; baseDy: number; wasSelected: boolean; exclude: Set<string> } | null>(null);
  const [mergeTargetId, setMergeTargetId] = useState<string | null>(null);
  const mergeTargetRef = useRef<string | null>(null);
  // dragging a relation's curve control handle to adjust its angle
  const relDrag = useRef<{ id: string; midX: number; midY: number; active: boolean } | null>(null);
  // inline editing of a summary / relation label
  const [labelEdit, setLabelEdit] = useState<{ kind: "summary" | "relation"; id: string; x: number; y: number; value: string } | null>(null);
  // when true, the editing textarea's blur should NOT close edit mode (we're hopping to a new node)
  const skipBlur = useRef(false);

  // mirrored refs so the mount-only global listeners read fresh values
  const marqueeRectRef = useRef(marqueeRect);
  useEffect(() => {
    vpRef.current = vp;
    nodesRef.current = nodes;
    marqueeRectRef.current = marqueeRect;
    mergeTargetRef.current = mergeTargetId;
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

  // global pointer move/up so drags keep working outside elements
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (relDrag.current) {
        const rd = relDrag.current;
        if (!rd.active) {
          rd.active = true;
          beginInteraction(); // one undo step for the whole handle drag
        }
        const { x, y } = screenToContent(e.clientX, e.clientY);
        setRelationBendTransient(rd.id, x - rd.midX, y - rd.midY);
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
          // detect a node under the cursor (excluding own subtree) as a merge target
          const { x, y } = screenToContent(e.clientX, e.clientY);
          let hit: string | null = null;
          for (const n of nodesRef.current) {
            if (nd.exclude.has(n.id)) continue;
            if (x >= n.x - n.width / 2 && x <= n.x + n.width / 2 && y >= n.y - n.height / 2 && y <= n.y + n.height / 2) {
              hit = n.id;
              break;
            }
          }
          if (hit !== mergeTargetRef.current) setMergeTargetId(hit);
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
      if (relDrag.current) {
        relDrag.current = null;
        return;
      }
      if (nodeDrag.current) {
        const nd = nodeDrag.current;
        nodeDrag.current = null;
        const target = mergeTargetRef.current;
        setMergeTargetId(null);
        if (nd.active && target) {
          // dropped onto another node => merge (reparent) as its child
          useMapStore.getState().reparentTransient(nd.id, target);
        } else if (!nd.active && nd.wasSelected) {
          // a click (no drag) on an already-selected node enters text editing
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
          if (ids.length) setSelection(ids);
          else {
            select(null);
            selectBoundary(null);
          }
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
      const typing = target.tagName === "TEXTAREA" || target.tagName === "INPUT";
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
      if (typing) return;
      const st = useMapStore.getState();
      if (e.key === "Escape" && st.linkingFrom !== null) {
        e.preventDefault();
        st.cancelLinking();
        return;
      }
      if (e.key === "Delete" || e.key === "Backspace") {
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
        if (st.selectedIds.length) {
          e.preventDefault();
          [...st.selectedIds].forEach((id) => deleteNode(id));
          return;
        }
      }
      const id = st.selectedIds[st.selectedIds.length - 1];
      if (!id) return;
      if (e.key === "Tab") {
        e.preventDefault();
        addChild(id);
      } else if (e.key === "Enter") {
        e.preventDefault();
        addSibling(id);
      } else if (e.key === "F2") {
        e.preventDefault();
        startEditing(id);
      } else if (e.key === " ") {
        e.preventDefault();
        toggleCollapse(id);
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
    const wasSelected = selectedIds.length === 1 && selectedIds[0] === node.id;
    if (!selectedIds.includes(node.id)) select(node.id);
    // start a free-move drag (moves this node + its subtree by a manual offset)
    const base = node.node.offset ?? { dx: 0, dy: 0 };
    nodeDrag.current = {
      id: node.id,
      sx: e.clientX,
      sy: e.clientY,
      active: false,
      baseDx: base.dx,
      baseDy: base.dy,
      wasSelected,
      exclude: collectSubtreeIds(node.node),
    };
  };

  const editingNode = editingId ? nodes.find((n) => n.id === editingId) : null;

  // Paste: multi-line clipboard text becomes multiple nodes (one per line).
  const onPaste = (e: React.ClipboardEvent) => {
    const st = useMapStore.getState();
    const targetId = st.editingId ?? st.selectedIds[st.selectedIds.length - 1] ?? null;
    if (!targetId) return;
    const text = e.clipboardData?.getData("text") ?? "";
    const lines = text.split(/\r?\n/);
    // single line while editing: let the textarea handle it normally
    if (lines.length <= 1 && st.editingId) return;
    if (!text.trim()) return;
    e.preventDefault();
    pasteLines(targetId, lines);
  };

  return (
    <div
      ref={containerRef}
      className="relative h-full w-full cursor-default overflow-hidden select-none"
      style={{ background: theme.canvasBackground }}
      onPaste={onPaste}
    >
      <svg className="h-full w-full" id="mindmap-svg" onPointerDown={onBgPointerDown}>
        <defs>
          <marker id="rel-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0,0 L10,5 L0,10 z" fill="context-stroke" />
          </marker>
        </defs>
        <g transform={`translate(${vp.tx},${vp.ty}) scale(${vp.scale})`}>
          {/* boundaries (behind everything) */}
          {boundaryRects.map((b) => {
            const sel = b.id === boundarySelectedId;
            return (
              <g
                key={b.id}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  selectBoundary(b.id);
                }}
                style={{ cursor: "pointer" }}
              >
                <rect
                  x={b.x}
                  y={b.y}
                  width={b.width}
                  height={b.height}
                  rx={14}
                  fill={b.color}
                  fillOpacity={0.07}
                  stroke={b.color}
                  strokeWidth={sel ? 2.5 : 1.5}
                  strokeDasharray="6 4"
                />
                {b.label ? (
                  <text x={b.x + 10} y={b.y + 14} fontSize={13} fontWeight={600} fill={b.color} fontFamily={theme.fontFamily}>
                    {b.label}
                  </text>
                ) : null}
              </g>
            );
          })}

          {edges.map((edge) => (
            <path
              key={edge.id}
              d={edge.path}
              fill="none"
              stroke={edge.color ?? theme.branchColors[edge.branchIndex % theme.branchColors.length] ?? theme.linkColor}
              strokeWidth={2}
              strokeOpacity={0.75}
            />
          ))}

          {nodes.map((n) => {
            const st = resolvedStyle(n, theme);
            const x = n.x - n.width / 2;
            const y = n.y - n.height / 2;
            const selected = selectedIds.includes(n.id);
            const isLinkSource = linkingFrom === n.id;
            const isMergeTarget = mergeTargetId === n.id;
            const linkStroke = isMergeTarget ? "#22c55e" : isLinkSource ? "#16a34a" : selected ? "#3b82f6" : st.border;
            const lines = (n.node.text || " ").split("\n");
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
                {st.shape === "underline" ? (
                  <line x1={x} y1={n.y + n.height / 2} x2={x + n.width} y2={n.y + n.height / 2} stroke={st.border} strokeWidth={3} />
                ) : (
                  <rect
                    x={x}
                    y={y}
                    width={n.width}
                    height={n.height}
                    rx={radiusFor(st.shape, n.height)}
                    fill={st.background}
                    stroke={linkStroke}
                    strokeWidth={selected || isLinkSource || isMergeTarget ? 2.5 : 1.5}
                  />
                )}
                {editingId !== n.id && (
                  <text
                    key={`${n.x},${n.y},${st.fontSize},${n.node.icon ?? ""},${n.node.text}`}
                    x={n.x}
                    y={n.y}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontFamily={theme.fontFamily}
                    fontSize={st.fontSize}
                    fontWeight={st.fontWeight}
                    fill={st.color}
                  >
                    {lines.map((ln, i) => (
                      <tspan key={i} x={n.x} dy={i === 0 ? -(lines.length - 1) * st.fontSize * 0.68 : st.fontSize * 1.35}>
                        {(i === 0 && n.node.icon ? n.node.icon + " " : "") + (ln || " ")}
                      </tspan>
                    ))}
                  </text>
                )}

                {n.node.children.length > 0 ? (() => {
                  const tcx = n.toggleAtBottom ? n.x : n.x + n.width / 2 + 10;
                  const tcy = n.toggleAtBottom ? n.y + n.height / 2 + 10 : n.y;
                  return (
                    <g onPointerDown={(e) => { e.stopPropagation(); toggleCollapse(n.id); }} style={{ cursor: "pointer" }}>
                      <circle cx={tcx} cy={tcy} r={8} fill="#ffffff" stroke={st.border} strokeWidth={1.5} />
                      <text x={tcx} y={tcy} textAnchor="middle" dominantBaseline="central" fontSize={12} fill="#374151">
                        {n.node.collapsed ? "+" : "−"}
                      </text>
                    </g>
                  );
                })() : null}
              </g>
            );
          })}

          {/* summaries (braces) */}
          {summaryBraces.map((b) => {
            const sel = b.id === summarySelectedId;
            return (
              <g key={b.id} onPointerDown={(e) => { e.stopPropagation(); selectSummary(b.id); }} style={{ cursor: "pointer" }}>
                {sel && (
                  <rect x={b.bbox.x - 6} y={b.bbox.y - 6} width={b.bbox.w + 12} height={b.bbox.h + 12} rx={8} fill="none" stroke="#7dd3fc" strokeWidth={1.5} />
                )}
                <path d={b.path} fill="none" stroke={b.color} strokeWidth={sel ? 3 : 2} />
                {labelEdit?.kind === "summary" && labelEdit.id === b.id ? null : (
                  <text
                    x={b.labelX}
                    y={b.labelY}
                    dominantBaseline="central"
                    fontSize={14}
                    fontWeight={600}
                    fill={b.color}
                    fontFamily={theme.fontFamily}
                    style={{ cursor: "text" }}
                    onDoubleClick={(e) => { e.stopPropagation(); setLabelEdit({ kind: "summary", id: b.id, x: b.labelX, y: b.labelY, value: b.label }); }}
                  >
                    {b.label || "（ダブルクリックで編集）"}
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
                {/* fat invisible hit area */}
                <path d={r.path} fill="none" stroke="transparent" strokeWidth={12} />
                <path
                  d={r.path}
                  fill="none"
                  stroke={r.color}
                  strokeWidth={sel ? 3 : 2}
                  strokeDasharray={r.dashed ? "6 4" : undefined}
                  markerEnd="url(#rel-arrow)"
                />
                {/* draggable control handle to adjust the curve angle (only when selected) */}
                {sel && (
                  <circle
                    cx={r.ctrlX}
                    cy={r.ctrlY}
                    r={6}
                    fill="#ffffff"
                    stroke={r.color}
                    strokeWidth={2}
                    style={{ cursor: "move" }}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      const rel = doc.relations?.find((x) => x.id === r.id);
                      const a = nodes.find((n) => n.id === rel?.from);
                      const b = nodes.find((n) => n.id === rel?.to);
                      if (a && b) relDrag.current = { id: r.id, midX: (a.x + b.x) / 2, midY: (a.y + b.y) / 2, active: false };
                    }}
                  />
                )}
                {labelEdit?.kind === "relation" && labelEdit.id === r.id ? null : (
                  <text
                    x={r.labelX}
                    y={r.labelY}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontSize={12}
                    fill={r.color}
                    fontFamily={theme.fontFamily}
                    style={{ cursor: "text" }}
                    onDoubleClick={(e) => { e.stopPropagation(); setLabelEdit({ kind: "relation", id: r.id, x: r.labelX, y: r.labelY, value: r.label }); }}
                  >
                    {r.label || "＋ラベル"}
                  </text>
                )}
              </g>
            );
          })}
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

      {/* inline label editor for summary / relation */}
      {labelEdit && (
        <input
          autoFocus
          value={labelEdit.value}
          onChange={(e) => setLabelEdit({ ...labelEdit, value: e.target.value })}
          onBlur={() => {
            if (labelEdit.kind === "summary") updateSummary(labelEdit.id, { label: labelEdit.value });
            else updateRelation(labelEdit.id, { label: labelEdit.value });
            setLabelEdit(null);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") (e.target as HTMLInputElement).blur();
            else if (e.key === "Escape") setLabelEdit(null);
            e.stopPropagation();
          }}
          className="absolute z-20 -translate-x-1/2 -translate-y-1/2 rounded border-2 border-blue-500 bg-white px-1 text-center text-sm outline-none"
          style={{
            left: vp.tx + labelEdit.x * vp.scale,
            top: vp.ty + labelEdit.y * vp.scale,
            width: 120,
          }}
        />
      )}

      {editingNode ? (
        <textarea
          key={editingNode.id}
          autoFocus
          defaultValue={editingNode.node.text}
          onBlur={(e) => {
            if (skipBlur.current) {
              skipBlur.current = false;
              return;
            }
            setText(editingNode.id, e.target.value);
            startEditing(null);
          }}
          onKeyDown={(e) => {
            // Enter => commit + new sibling; Tab => commit + new child. Both keep editing focus
            // on the freshly created node so you can keep adding nodes by tapping the key.
            if ((e.key === "Enter" && !e.shiftKey) || e.key === "Tab") {
              e.preventDefault();
              setText(editingNode.id, (e.target as HTMLTextAreaElement).value);
              skipBlur.current = true;
              if (e.key === "Tab") addChild(editingNode.id);
              else addSibling(editingNode.id);
            } else if (e.key === "Escape") {
              e.preventDefault();
              setText(editingNode.id, (e.target as HTMLTextAreaElement).value);
              startEditing(null);
            }
            e.stopPropagation();
          }}
          className="absolute z-10 resize-none overflow-hidden rounded-lg border-2 border-blue-500 px-2 py-1 text-center leading-tight outline-none"
          style={{
            left: vp.tx + (editingNode.x - editingNode.width / 2) * vp.scale,
            top: vp.ty + (editingNode.y - editingNode.height / 2) * vp.scale,
            width: editingNode.width * vp.scale,
            height: editingNode.height * vp.scale,
            fontSize: resolvedStyle(editingNode, theme).fontSize * vp.scale,
            fontWeight: resolvedStyle(editingNode, theme).fontWeight,
            fontFamily: theme.fontFamily,
            // edit directly "inside" the node: match its fill + text color so nothing doubles
            background: resolvedStyle(editingNode, theme).background,
            color: resolvedStyle(editingNode, theme).color,
          }}
        />
      ) : null}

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
