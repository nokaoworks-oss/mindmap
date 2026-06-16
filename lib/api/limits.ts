import { NextResponse } from "next/server";

// 書き込みAPI共通の入力上限。攻撃による重課金（Denial of Wallet）と
// サーバ側 JSON 処理クラッシュ（循環参照グラフ）を防ぐためのガード。
// いずれの上限も実在のマインドマップが収まる十分なヘッドルームを取っているため、
// 正常な保存・共有・履歴の動作には影響しない。

// DB/内部エラーをクライアントに返す際の共通ハンドラ。
// 生の error.message（テーブル名・制約名・型など内部構造）を返すと情報漏洩になるため、
// 詳細はサーバーログにのみ出し、クライアントには汎用メッセージを返す。
export function serverError(err: unknown): NextResponse {
  console.error("[api]", err instanceof Error ? err.message : err);
  return NextResponse.json({ error: "サーバーエラーが発生しました。" }, { status: 500 });
}

// マップ本体(doc)の直列化サイズ上限。実マップは数百KB未満。2MB あれば数千ノード規模でも収まる。
export const MAX_DOC_BYTES = 2_000_000;

// サムネイル(data URI)の上限。アプリが生成する 240x140 SVG は数十KB程度。256KB で十分。
export const MAX_THUMB_CHARS = 256_000;

// タイトルの上限文字数。
export const MAX_TITLE_CHARS = 300;

// doc の直列化サイズが上限内かを判定する。循環参照など直列化不能なものは false（=拒否）。
export function docSizeOk(doc: unknown): boolean {
  if (doc === undefined) return true;
  try {
    return JSON.stringify(doc).length <= MAX_DOC_BYTES;
  } catch {
    return false; // 循環参照等。RLS や size 以前に保存させない。
  }
}

// タイトルを上限長に丸める（拒否ではなくクランプ。正常系を壊さない）。
export function clampTitle(title: string): string {
  return title.slice(0, MAX_TITLE_CHARS);
}

// クライアントから渡された thumbnail_url を検証する。
//  - "" は許可（サムネイルのクリア）
//  - アプリが生成する data:image/svg+xml;base64,... 形式かつ上限長のみ許可
//  - それ以外（外部URL・追跡URL・巨大 data URI 等）は null を返し、呼び出し側で無視させる
// これにより共有編集リンク経由の匿名者が所有者ダッシュボードへ任意 <img src> を仕込む
// 追跡/SSRF・ストレージ膨張を防ぐ。
export function sanitizeThumbnail(value: string): string | null {
  if (value === "") return "";
  if (value.length > MAX_THUMB_CHARS) return null;
  if (!value.startsWith("data:image/svg+xml;base64,")) return null;
  return value;
}
