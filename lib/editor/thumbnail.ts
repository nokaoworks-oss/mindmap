import type { MindDoc } from "./types";
import { layoutMindMap } from "./layout";
import { getTheme } from "./themes";

// Compact SVG snapshot of a mindmap. Designed for the dashboard card preview:
//  - fixed 240x140 viewbox, content auto-fit and centered
//  - no images, no text (would blow up the size for thumbnails) — just node rects + edges
//  - branch colors preserved so the user can recognize a map at a glance
// Encoded as a data URI so we can store it in `mindmaps.thumbnail_url` (text column) and
// drop it straight into <img src>.

const THUMB_W = 240;
const THUMB_H = 140;
const PAD = 8;

function escapeXml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export function generateThumbnailSvg(doc: MindDoc): string {
  const theme = getTheme(doc.theme);
  const { nodes, edges, bounds } = layoutMindMap(doc);
  const bw = Math.max(1, bounds.maxX - bounds.minX);
  const bh = Math.max(1, bounds.maxY - bounds.minY);
  const scale = Math.min((THUMB_W - PAD * 2) / bw, (THUMB_H - PAD * 2) / bh, 1);
  const tx = (THUMB_W - bw * scale) / 2 - bounds.minX * scale;
  const ty = (THUMB_H - bh * scale) / 2 - bounds.minY * scale;

  const edgeSvg = edges
    .map(
      (e) =>
        `<path d="${escapeXml(e.path)}" fill="none" stroke="${escapeXml(e.color ?? theme.linkColor)}" stroke-width="1.5" stroke-opacity="0.7"/>`
    )
    .join("");

  const nodeSvg = nodes
    .map((n) => {
      const isRoot = n.depth === 0;
      const base = isRoot ? theme.rootStyle : theme.nodeStyle;
      const branchColor =
        n.branchIndex >= 0
          ? theme.branchColors[n.branchIndex % theme.branchColors.length]
          : undefined;
      const fill = n.node.style?.background ?? base.background ?? "#fff";
      const stroke =
        n.node.style?.border ??
        (isRoot ? base.background : branchColor) ??
        base.border ??
        "#d1d5db";
      const r = isRoot ? 6 : 4;
      return `<rect x="${n.x - n.width / 2}" y="${n.y - n.height / 2}" width="${n.width}" height="${n.height}" rx="${r}" fill="${escapeXml(fill)}" stroke="${escapeXml(stroke)}" stroke-width="2"/>`;
    })
    .join("");

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${THUMB_W}" height="${THUMB_H}" viewBox="0 0 ${THUMB_W} ${THUMB_H}">` +
    `<rect width="${THUMB_W}" height="${THUMB_H}" fill="${escapeXml(theme.canvasBackground)}"/>` +
    `<g transform="translate(${tx.toFixed(2)},${ty.toFixed(2)}) scale(${scale.toFixed(4)})">${edgeSvg}${nodeSvg}</g>` +
    `</svg>`
  );
}

// base64 data URI is bigger than URL-encoding but works in every <img src> consistently.
export function generateThumbnailDataUri(doc: MindDoc): string {
  try {
    const svg = generateThumbnailSvg(doc);
    // btoa needs latin1 — go through encodeURIComponent first so unicode survives.
    const b64 = typeof window !== "undefined" ? window.btoa(unescape(encodeURIComponent(svg))) : "";
    return b64 ? `data:image/svg+xml;base64,${b64}` : "";
  } catch {
    return "";
  }
}
