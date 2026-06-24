// 画像取り込みの共通処理。ノード/吹き出しへ画像を添付する全箇所（貼り付け・ファイル選択）から呼ぶ。
//
// 画像は doc(マップ本体) に base64 data URI としてインライン埋め込みされるため、無加工だと
// 写真数枚で doc が肥大化し、保存上限(MAX_DOC_BYTES=2MB)に達して保存できなくなる。
// ここで取り込み時に長辺を縮小＋再エンコードして 1 枚あたりのサイズを抑える。
//
// デグレ防止のための方針:
//  - 表示はアスペクト比でフィットさせるだけなので、縮小しても見た目は変わらない。
//  - GIF/SVG はアニメ/ベクタを壊さないよう再エンコードせず原本のまま使う。
//  - 十分小さい原本(アイコン等)は再エンコードしない（無駄な肥大・劣化を避ける）。
//  - 再エンコード結果が原本より大きい場合は原本を採用する。
//  - 失敗時は従来どおり原本の data URI を返す（機能を落とさない）。

export type AttachedImage = { src: string; w: number; h: number };

// canvas で安全に再エンコードできるラスタ形式。
const RECOMPRESSABLE = new Set(["image/png", "image/jpeg", "image/jpg", "image/webp", "image/bmp"]);
// 縮小後の長辺の最大ピクセル数。
const MAX_DIM = 1400;
// この閾値より小さく、かつ縮小も不要な原本は再エンコードしない。
const SKIP_RECOMPRESS_BYTES = 256_000;
// WebP の品質。透過を保持しつつ写真も十分小さくなる。
const WEBP_QUALITY = 0.82;
const JPEG_QUALITY = 0.85;

function readAsDataUrl(file: File): Promise<string | null> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : null);
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = () => resolve(null);
    im.src = src;
  });
}

// canvas を data URI へエンコード。WebP を優先し、非対応環境では透過の有無に応じて JPEG/PNG へ退避。
function encode(canvas: HTMLCanvasElement, sourceType: string): string | null {
  try {
    const webp = canvas.toDataURL("image/webp", WEBP_QUALITY);
    if (webp.startsWith("data:image/webp")) return webp;
    // WebP 非対応（古い Safari 等）。JPEG は透過を黒/白で潰すため、透過のない JPEG 原本のみ JPEG 化。
    if (sourceType === "image/jpeg" || sourceType === "image/jpg") return canvas.toDataURL("image/jpeg", JPEG_QUALITY);
    return canvas.toDataURL("image/png");
  } catch {
    return null;
  }
}

// ファイルを添付用画像（縮小・圧縮済み）に変換する。変換不能なら null。
export async function loadImageForAttach(file: File): Promise<AttachedImage | null> {
  const dataUrl = await readAsDataUrl(file);
  if (!dataUrl) return null;
  const img = await loadImage(dataUrl);
  if (!img) return null;

  const w = img.naturalWidth;
  const h = img.naturalHeight;
  const longEdge = Math.max(w, h);

  // 再エンコード対象外、または十分小さい原本はそのまま使う。
  if (!RECOMPRESSABLE.has(file.type) || (longEdge <= MAX_DIM && file.size <= SKIP_RECOMPRESS_BYTES)) {
    return { src: dataUrl, w, h };
  }

  const scale = Math.min(1, MAX_DIM / longEdge);
  const tw = Math.max(1, Math.round(w * scale));
  const th = Math.max(1, Math.round(h * scale));
  try {
    const canvas = document.createElement("canvas");
    canvas.width = tw;
    canvas.height = th;
    const ctx = canvas.getContext("2d");
    if (!ctx) return { src: dataUrl, w, h };
    ctx.drawImage(img, 0, 0, tw, th);
    const encoded = encode(canvas, file.type);
    if (encoded && encoded.length < dataUrl.length) return { src: encoded, w: tw, h: th };
    return { src: dataUrl, w, h };
  } catch {
    return { src: dataUrl, w, h };
  }
}

// 既に doc に埋め込まれている base64 画像を縮小・再エンコードする（肥大マップの復旧用）。
// 縮小も再エンコードも不要（既に十分小さい/非ラスタ/結果が大きくなる）なら null を返す。
export async function recompressDataUrl(src: string): Promise<AttachedImage | null> {
  const m = /^data:(image\/[a-z0-9.+-]+)[;,]/i.exec(src);
  const type = (m?.[1] ?? "").toLowerCase();
  if (!RECOMPRESSABLE.has(type)) return null; // gif/svg や data URI 以外は触らない
  // 既に十分小さく、縮小も不要なら何もしない。
  const img = await loadImage(src);
  if (!img) return null;
  const w = img.naturalWidth, h = img.naturalHeight;
  const longEdge = Math.max(w, h);
  if (src.length <= SKIP_RECOMPRESS_BYTES && longEdge <= MAX_DIM) return null;
  const scale = Math.min(1, MAX_DIM / longEdge);
  const tw = Math.max(1, Math.round(w * scale));
  const th = Math.max(1, Math.round(h * scale));
  try {
    const canvas = document.createElement("canvas");
    canvas.width = tw;
    canvas.height = th;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, tw, th);
    const encoded = encode(canvas, type);
    if (encoded && encoded.length < src.length) return { src: encoded, w: tw, h: th };
    return null;
  } catch {
    return null;
  }
}
