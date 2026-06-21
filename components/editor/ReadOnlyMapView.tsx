"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { layoutMindMap, measureNode, computeBoundaryRects, computeRelationPaths, computeSummaryBraces } from "@/lib/editor/layout";
import { getTheme } from "@/lib/editor/themes";
import type { MindDoc } from "@/lib/editor/types";

// Read-only mindmap viewer used by /p/[token] (public share) and the version-history
// preview. Strips all interaction (no drag/edit/select) but keeps the same renderer
// logic so what you see matches the editor.
export default function ReadOnlyMapView({ doc }: { doc: MindDoc }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [mounted, setMounted] = useState(false);
  const [vp, setVp] = useState({ tx: 0, ty: 0, scale: 1 });

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setMounted(true), []);

  const theme = getTheme(doc.theme);
  const fontFamily = doc.fontFamily ?? theme.fontFamily;
  const { nodes, edges, bounds } = useMemo(() => layoutMindMap(doc), [doc]);
  const boundaryRects = useMemo(() => computeBoundaryRects(nodes, doc.boundaries), [nodes, doc.boundaries]);
  const relationPaths = useMemo(() => computeRelationPaths(nodes, doc.relations, doc.callouts, doc.boundaries, doc.summaries), [nodes, doc.relations, doc.callouts, doc.boundaries, doc.summaries]);
  const summaryBraces = useMemo(() => computeSummaryBraces(nodes, doc.summaries), [nodes, doc.summaries]);

  // fit once
  const fittedRef = useRef(false);
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const tryFit = () => {
      if (fittedRef.current || !nodes.length || el.clientWidth === 0 || el.clientHeight === 0) return;
      fittedRef.current = true;
      const bw = bounds.maxX - bounds.minX || 1;
      const bh = bounds.maxY - bounds.minY || 1;
      const scale = Math.min(1.2, Math.min((el.clientWidth - 80) / bw, (el.clientHeight - 80) / bh));
      const s = scale > 0 ? scale : 1;
      setVp({
        scale: s,
        tx: el.clientWidth / 2 - ((bounds.minX + bounds.maxX) / 2) * s,
        ty: el.clientHeight / 2 - ((bounds.minY + bounds.maxY) / 2) * s,
      });
    };
    const ro = new ResizeObserver(tryFit);
    ro.observe(el);
    tryFit();
    return () => ro.disconnect();
  }, [bounds, nodes.length]);

  return (
    <div ref={containerRef} className="relative h-full w-full overflow-hidden" style={{ background: theme.canvasBackground }}>
      <svg className="h-full w-full">
        <g transform={`translate(${vp.tx},${vp.ty}) scale(${vp.scale})`}>
          {mounted && (
            <>
              {boundaryRects.map((b) => (
                <g key={b.id}>
                  <rect x={b.x} y={b.y} width={b.width} height={b.height} rx={14} fill={b.color} fillOpacity={0.07} stroke={b.color} strokeWidth={1.5} strokeDasharray="6 4" />
                  {b.label && <text x={b.x + 10} y={b.y + 14} fontSize={13} fontWeight={600} fill={b.color} fontFamily={fontFamily}>{b.label}</text>}
                </g>
              ))}
              {edges.map((e) => (
                <path key={e.id} d={e.path} fill="none" stroke={e.color ?? theme.linkColor} strokeWidth={2} strokeOpacity={0.85} />
              ))}
              {nodes.map((n) => {
                const isRoot = n.depth === 0;
                const base = isRoot ? theme.rootStyle : theme.nodeStyle;
                const branchColor = n.branchIndex >= 0 ? theme.branchColors[n.branchIndex % theme.branchColors.length] : undefined;
                const s = n.node.style ?? {};
                const fill = s.background ?? base.background ?? "#fff";
                const stroke = s.border ?? (isRoot ? base.background : branchColor) ?? base.border ?? "#d1d5db";
                const fontSize = s.fontSize ?? base.fontSize ?? 15;
                const fontWeight = s.fontWeight ?? base.fontWeight ?? 400;
                const color = s.color ?? base.color ?? "#1f2937";
                const mc = measureNode(n.node);
                return (
                  <g key={n.id}>
                    <rect x={n.x - n.width / 2} y={n.y - n.height / 2} width={n.width} height={n.height} rx={8} fill={fill} stroke={stroke} strokeWidth={1.5} />
                    {mc.hasText && (() => {
                      // 中央左揃え (vertically centered, left-aligned) — matches the editor canvas.
                      const textStartX = n.x - n.width / 2 + 16 + mc.cbW;
                      return (
                        <text x={textStartX} y={n.y} textAnchor="start" dominantBaseline="central" fontFamily={fontFamily} fontSize={fontSize} fontWeight={fontWeight} fill={color}>
                          {mc.lines.map((ln, i) => (
                            <tspan key={i} x={textStartX} dy={i === 0 ? -(mc.lines.length - 1) * fontSize * 0.7 : fontSize * 1.4}>
                              {(i === 0 && n.node.icon ? n.node.icon + " " : "") + (ln || " ")}
                            </tspan>
                          ))}
                        </text>
                      );
                    })()}
                  </g>
                );
              })}
              {summaryBraces.map((b) => (
                <g key={b.id}>
                  <path d={b.path} fill="none" stroke={b.color} strokeWidth={2} />
                  {b.label && <text x={b.labelX} y={b.labelY} dominantBaseline="central" fontSize={14} fontWeight={600} fill={b.color} fontFamily={fontFamily}>{b.label}</text>}
                </g>
              ))}
              {relationPaths.map((r) => (
                <g key={r.id}>
                  <path d={r.path} fill="none" stroke={r.color} strokeWidth={2} strokeDasharray={r.dashed ? "6 4" : undefined} />
                  {r.label && <text x={r.labelX} y={r.labelY} textAnchor="middle" dominantBaseline="central" fontSize={12} fill={r.color} fontFamily={fontFamily}>{r.label}</text>}
                </g>
              ))}
            </>
          )}
        </g>
      </svg>
    </div>
  );
}
