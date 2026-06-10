import type { MindDoc, MindNode } from "./types";
import { docRoots, createNode } from "./types";
import { layoutMindMap } from "./layout";
import { getTheme } from "./themes";

const PAD = 40;

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function safeName(title: string): string {
  return (title || "mindmap").replace(/[\\/:*?"<>|]/g, "_").slice(0, 60);
}

export function exportJSON(doc: MindDoc, title: string) {
  const blob = new Blob([JSON.stringify(doc, null, 2)], { type: "application/json" });
  download(blob, `${safeName(title)}.json`);
}

// マインドマップ → Markdown。ルートを # 見出し、子孫をネストした箇条書きにする。
// チェックボックスは - [ ]/- [x]、URL はリンク、改行は半角スペースに正規化。
export function exportMarkdown(doc: MindDoc, title: string) {
  const lines: string[] = [];
  const fmt = (n: MindNode): string => {
    let t = (n.text || "").replace(/\s*\n\s*/g, " ").trim();
    if (n.icon) t = `${n.icon} ${t}`;
    if (n.url) t = `[${t || n.url}](${n.url})`;
    return t;
  };
  const box = (n: MindNode) => (n.checkbox === undefined ? "" : n.checkbox ? "[x] " : "[ ] ");
  const walk = (n: MindNode, depth: number) => {
    if (depth === 0) {
      lines.push(`# ${box(n)}${fmt(n)}`, "");
    } else {
      lines.push(`${"  ".repeat(depth - 1)}- ${box(n)}${fmt(n)}`);
    }
    if (!n.collapsed) n.children.forEach((c) => walk(c, depth + 1));
  };
  const roots = docRoots(doc);
  roots.forEach((root, i) => {
    if (i > 0) lines.push("", "---", "");
    walk(root, 0);
  });
  const blob = new Blob([lines.join("\n").trimEnd() + "\n"], { type: "text/markdown" });
  download(blob, `${safeName(title)}.md`);
}

export function importJSON(file: File): Promise<MindDoc> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (!parsed || typeof parsed !== "object" || !parsed.root || !parsed.root.id) {
          throw new Error("マインドマップ形式ではありません");
        }
        resolve(parsed as MindDoc);
      } catch (e) {
        reject(e instanceof Error ? e : new Error("読み込みに失敗しました"));
      }
    };
    reader.onerror = () => reject(new Error("ファイルを読めませんでした"));
    reader.readAsText(file);
  });
}

// Markdown 文字列 → MindDoc。見出し(#..)と箇条書き(-/*)を深さに応じてツリー化する。
// 見出しレベル=#の数-1、箇条書き=直近の見出し深さ+1+インデント段。最初のノードを root に。
export function parseMarkdown(md: string): MindDoc {
  type Item = { depth: number; node: MindNode };
  const items: Item[] = [];
  let headingDepth = 0;
  const stripFmt = (s: string) => {
    let t = s.trim();
    const link = t.match(/^\[(.*?)\]\((.*?)\)$/); // [text](url)
    let url: string | undefined;
    if (link) { t = link[1]; url = link[2]; }
    let checkbox: boolean | undefined;
    const cb = t.match(/^\[( |x|X)\]\s+(.*)$/);
    if (cb) { checkbox = cb[1].toLowerCase() === "x"; t = cb[2]; }
    t = t.replace(/(\*\*|__|\*|_|`)/g, ""); // 装飾記号を除去
    return { text: t.trim(), url, checkbox };
  };
  for (const raw of md.split(/\r?\n/)) {
    const line = raw.replace(/\s+$/, "");
    if (!line.trim() || /^---+$/.test(line.trim())) continue;
    const h = line.match(/^(#{1,6})\s+(.*)$/);
    const b = line.match(/^(\s*)[-*+]\s+(.*)$/);
    let depth: number, content: string;
    if (h) { depth = h[1].length - 1; headingDepth = depth; content = h[2]; }
    else if (b) { depth = headingDepth + 1 + Math.floor(b[1].length / 2); content = b[2]; }
    else continue;
    const { text, url, checkbox } = stripFmt(content);
    const node = createNode(text);
    if (url) node.url = url;
    if (checkbox !== undefined) node.checkbox = checkbox;
    items.push({ depth, node });
  }
  if (!items.length) throw new Error("Markdown から見出し/箇条書きが見つかりません");
  // 親子を depth で結ぶ。最小 depth のものを root にし、複数あれば最初を root・残りは floating。
  const minDepth = Math.min(...items.map((i) => i.depth));
  const roots: MindNode[] = [];
  const stack: Item[] = [];
  for (const it of items) {
    while (stack.length && stack[stack.length - 1].depth >= it.depth) stack.pop();
    const parent = stack[stack.length - 1];
    if (parent) parent.node.children.push(it.node);
    else roots.push(it.node);
    stack.push(it);
  }
  void minDepth;
  const [root, ...rest] = roots.length ? roots : [createNode("Central Topic")];
  return { version: 1, root, floating: rest.length ? rest : undefined } as MindDoc;
}

// ファイル拡張子に応じて .json / .md を読み込む
export function importMapFile(file: File): Promise<MindDoc> {
  if (/\.md$|\.markdown$/i.test(file.name)) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        try { resolve(parseMarkdown(String(reader.result))); }
        catch (e) { reject(e instanceof Error ? e : new Error("読み込みに失敗しました")); }
      };
      reader.onerror = () => reject(new Error("ファイルを読めませんでした"));
      reader.readAsText(file);
    });
  }
  return importJSON(file);
}

// Build a standalone, self-contained SVG string sized to full content.
function buildStandaloneSvg(svgEl: SVGSVGElement, doc: MindDoc): { svg: string; width: number; height: number } {
  const theme = getTheme(doc.theme);
  const { bounds } = layoutMindMap(doc);
  const width = Math.ceil(bounds.maxX - bounds.minX + PAD * 2);
  const height = Math.ceil(bounds.maxY - bounds.minY + PAD * 2);

  const clone = svgEl.cloneNode(true) as SVGSVGElement;
  const g = clone.querySelector("g");
  if (g) g.setAttribute("transform", `translate(${PAD - bounds.minX},${PAD - bounds.minY})`);
  clone.setAttribute("width", String(width));
  clone.setAttribute("height", String(height));
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");

  // Resolve CSS-variable fonts to a concrete stack so rasterization keeps text.
  clone.querySelectorAll("text").forEach((t) =>
    t.setAttribute("font-family", "system-ui, -apple-system, 'Segoe UI', sans-serif")
  );

  // Background rect.
  const bg = document.createElementNS("http://www.w3.org/2000/svg", "rect");
  bg.setAttribute("x", "0");
  bg.setAttribute("y", "0");
  bg.setAttribute("width", String(width));
  bg.setAttribute("height", String(height));
  bg.setAttribute("fill", theme.canvasBackground);
  clone.insertBefore(bg, clone.firstChild);

  return { svg: new XMLSerializer().serializeToString(clone), width, height };
}

function svgToImage(svg: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("画像化に失敗しました"));
    };
    img.src = url;
  });
}

// 出力の進捗(0..1)を呼び出し側へ通知するコールバック。各段階の境目で呼ぶ。
export type ProgressFn = (ratio: number) => void;

async function rasterize(svgEl: SVGSVGElement, doc: MindDoc, scale = 2, onProgress?: ProgressFn) {
  onProgress?.(0.1);
  const { svg, width, height } = buildStandaloneSvg(svgEl, doc); // レイアウト計算＋SVG構築
  onProgress?.(0.3);
  const img = await svgToImage(svg); // 画像デコード（大きいマップではここが重い）
  onProgress?.(0.6);
  const canvas = document.createElement("canvas");
  canvas.width = width * scale;
  canvas.height = height * scale;
  // alpha 無し（不透明）で描画する。背景は不透明の塗りつぶし済みなので見た目は変わらず、
  // PNG からアルファ層が消えて軽くなり、PDF 側でも透明マスク(SMask)の二重格納を防げる。
  const ctx = canvas.getContext("2d", { alpha: false })!;
  ctx.scale(scale, scale);
  ctx.drawImage(img, 0, 0, width, height);
  onProgress?.(0.8);
  return { canvas, width, height };
}

export async function exportPNG(svgEl: SVGSVGElement, doc: MindDoc, title: string, onProgress?: ProgressFn) {
  const { canvas } = await rasterize(svgEl, doc, 2, onProgress);
  await new Promise<void>((resolve) =>
    canvas.toBlob((blob) => {
      if (blob) download(blob, `${safeName(title)}.png`);
      onProgress?.(1);
      resolve();
    }, "image/png")
  );
}

export async function exportPDF(svgEl: SVGSVGElement, doc: MindDoc, title: string, onProgress?: ProgressFn) {
  const { jsPDF } = await import("jspdf");
  const { canvas, width, height } = await rasterize(svgEl, doc, 2, onProgress);
  const pdf = new jsPDF({
    orientation: width >= height ? "landscape" : "portrait",
    unit: "pt",
    format: [width, height],
    compress: true, // PDF ストリームを zlib 圧縮してファイルサイズを削減
  });
  onProgress?.(0.9);
  // 第8引数 "FAST" = 画像を可逆圧縮(deflate)で埋め込む（画質劣化なし）。
  pdf.addImage(canvas.toDataURL("image/png"), "PNG", 0, 0, width, height, undefined, "FAST");
  pdf.save(`${safeName(title)}.pdf`);
  onProgress?.(1);
}
