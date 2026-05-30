import type { MindDoc } from "./types";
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

async function rasterize(svgEl: SVGSVGElement, doc: MindDoc, scale = 2) {
  const { svg, width, height } = buildStandaloneSvg(svgEl, doc);
  const img = await svgToImage(svg);
  const canvas = document.createElement("canvas");
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(scale, scale);
  ctx.drawImage(img, 0, 0, width, height);
  return { canvas, width, height };
}

export async function exportPNG(svgEl: SVGSVGElement, doc: MindDoc, title: string) {
  const { canvas } = await rasterize(svgEl, doc, 2);
  await new Promise<void>((resolve) =>
    canvas.toBlob((blob) => {
      if (blob) download(blob, `${safeName(title)}.png`);
      resolve();
    }, "image/png")
  );
}

export async function exportPDF(svgEl: SVGSVGElement, doc: MindDoc, title: string) {
  const { jsPDF } = await import("jspdf");
  const { canvas, width, height } = await rasterize(svgEl, doc, 2);
  const pdf = new jsPDF({
    orientation: width >= height ? "landscape" : "portrait",
    unit: "pt",
    format: [width, height],
  });
  pdf.addImage(canvas.toDataURL("image/png"), "PNG", 0, 0, width, height);
  pdf.save(`${safeName(title)}.pdf`);
}
