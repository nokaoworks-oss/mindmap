// PowerPoint (.pptx) からスライド本文テキストを取り出す。
//
// Workers AI の toMarkdown は PDF / Word / Excel には対応しているが .pptx は非対応。
// PPTX は実体が ZIP で、スライド本文は ppt/slides/slideN.xml の <a:t> 要素に入っている。
// 依存を増やさずに済むよう、ZIP の読み取りは最小限を自前で行い、
// 展開は Workers / Node どちらにもある DecompressionStream("deflate-raw") を使う。

const SIG_EOCD = 0x06054b50; // End of central directory
const SIG_CENTRAL = 0x02014b50; // Central directory file header
const SIG_LOCAL = 0x04034b50; // Local file header

type Entry = {
  name: string;
  method: number; // 0=stored, 8=deflate
  compressedSize: number;
  localOffset: number;
};

// 中央ディレクトリを読んでエントリ一覧を作る。
function readCentralDirectory(view: DataView, bytes: Uint8Array): Entry[] {
  // EOCD は可変長コメントが付きうるので末尾から探す（コメント最大 65535 バイト）。
  const maxBack = Math.min(bytes.length, 65535 + 22);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= bytes.length - maxBack && i >= 0; i--) {
    if (view.getUint32(i, true) === SIG_EOCD) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("not a zip file (EOCD not found)");

  const count = view.getUint16(eocd + 10, true);
  let ptr = view.getUint32(eocd + 16, true); // 中央ディレクトリの開始位置

  const entries: Entry[] = [];
  for (let i = 0; i < count; i++) {
    if (ptr + 46 > bytes.length || view.getUint32(ptr, true) !== SIG_CENTRAL) break;
    const method = view.getUint16(ptr + 10, true);
    const compressedSize = view.getUint32(ptr + 20, true);
    const nameLen = view.getUint16(ptr + 28, true);
    const extraLen = view.getUint16(ptr + 30, true);
    const commentLen = view.getUint16(ptr + 32, true);
    const localOffset = view.getUint32(ptr + 42, true);
    // ZIP 仕様の区切りは "/" だが、一部のツールは "\" で書き出す。両方受け付ける。
    const name = new TextDecoder()
      .decode(bytes.subarray(ptr + 46, ptr + 46 + nameLen))
      .replace(/\\/g, "/");
    entries.push({ name, method, compressedSize, localOffset });
    ptr += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

// 1 エントリの中身を取り出す。
async function readEntry(view: DataView, bytes: Uint8Array, e: Entry): Promise<string> {
  const off = e.localOffset;
  if (view.getUint32(off, true) !== SIG_LOCAL) throw new Error("bad local header");
  // ローカルヘッダのファイル名長・拡張領域長は中央ディレクトリと異なることがあるので必ず読み直す。
  const nameLen = view.getUint16(off + 26, true);
  const extraLen = view.getUint16(off + 28, true);
  const start = off + 30 + nameLen + extraLen;
  const data = bytes.subarray(start, start + e.compressedSize);

  if (e.method === 0) return new TextDecoder().decode(data);
  if (e.method !== 8) throw new Error(`unsupported compression method: ${e.method}`);

  const ds = new DecompressionStream("deflate-raw");
  const stream = new Blob([data as unknown as BlobPart]).stream().pipeThrough(ds);
  return new Response(stream).text();
}

// slide1, slide2, ... の順に並べる（文字列比較だと slide10 が slide2 より前に来てしまう）。
function slideNumber(name: string): number {
  const m = /slide(\d+)\.xml$/.exec(name);
  return m ? Number(m[1]) : Number.MAX_SAFE_INTEGER;
}

const XML_ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&apos;": "'",
};

// <a:t> の中身がスライド上の文字列。
// 段落 </a:p> は改行にする。1つの段落が複数の <a:r>（書式の切れ目）に分かれることが
// あるので、段落内の <a:t> は連結し、段落どうしだけを改行で区切る。
function extractSlideText(xml: string): string {
  const paragraphs = xml.split(/<\/a:p>/).map((p) =>
    [...p.matchAll(/<a:t[^>]*>([\s\S]*?)<\/a:t>/g)]
      .map((m) => m[1])
      .join("")
      .replace(/&(amp|lt|gt|quot|apos);/g, (s) => XML_ENTITIES[s] ?? s)
      .trim()
  );
  return paragraphs
    .filter(Boolean)
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// PPTX のバイト列からスライド本文を取り出す。スライドごとに空行で区切る。
export async function extractPptxText(buf: ArrayBuffer): Promise<string> {
  const bytes = new Uint8Array(buf);
  const view = new DataView(buf);
  const entries = readCentralDirectory(view, bytes)
    .filter((e) => /^ppt\/slides\/slide\d+\.xml$/.test(e.name))
    .sort((a, b) => slideNumber(a.name) - slideNumber(b.name));

  if (!entries.length) throw new Error("no slides found");

  const out: string[] = [];
  for (const e of entries) {
    const text = extractSlideText(await readEntry(view, bytes, e));
    if (text) out.push(text);
  }
  return out.join("\n\n");
}
