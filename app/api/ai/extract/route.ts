import { NextResponse } from "next/server";
import { requireUser } from "@/lib/api/auth";
import { serverError } from "@/lib/api/limits";
import { rateLimit, tooManyRequests } from "@/lib/api/ratelimit";
import { MAX_REFERENCE_CHARS } from "@/lib/ai/budget";
import { extractPptxText } from "@/lib/ai/pptx";

// アップロードできるファイルサイズ上限。Worker のメモリと CPU 時間を守るための値で、
// 参考資料は最終的に MAX_REFERENCE_CHARS まで切り詰めるので大きくする意味は薄い。
const MAX_FILE_BYTES = 8 * 1024 * 1024;

// Workers AI の toMarkdown が扱える形式のうち、このアプリで受け付けるもの。
// 画像は toMarkdown が物体検出・要約に AI モデルを使い Neuron を消費するため除外する
// （無料枠を生成そのものに使いたい）。
const TO_MARKDOWN_EXT = [
  ".pdf",
  ".docx", ".doc",
  ".xlsx", ".xls",
  ".odt", ".ods",
  ".csv", ".html", ".htm", ".xml", ".numbers",
];
const TEXT_EXT = [".txt", ".md", ".json"];

type ToMarkdownResult = { format?: string; data?: string; error?: string };
type AiBinding = {
  toMarkdown: (doc: { name: string; blob: Blob }) => Promise<ToMarkdownResult | ToMarkdownResult[]>;
};

function extOf(name: string): string {
  const i = name.lastIndexOf(".");
  return i < 0 ? "" : name.slice(i).toLowerCase();
}

// POST: 添付ファイルから参考資料テキストを取り出す。
// 生成そのものは行わないので、AI 生成のクォータ（ai_try_consume）は消費しない。
// toMarkdown は画像以外は Neuron を消費しないため、課金ガードの対象外でよい。
export async function POST(req: Request) {
  const auth = await requireUser();
  if ("error" in auth) return auth.error;
  const { user } = auth;

  if (!rateLimit(`ai-extract:${user.id}`, 20, 60_000)) return tooManyRequests();

  let file: File | null = null;
  try {
    const form = await req.formData();
    const f = form.get("file");
    if (f instanceof File) file = f;
  } catch {
    return NextResponse.json(
      { error: "BAD_REQUEST", message: "ファイルを読み取れませんでした。" },
      { status: 400 }
    );
  }
  if (!file) {
    return NextResponse.json(
      { error: "BAD_REQUEST", message: "ファイルが指定されていません。" },
      { status: 400 }
    );
  }
  if (file.size > MAX_FILE_BYTES) {
    return NextResponse.json(
      {
        error: "FILE_TOO_LARGE",
        message: `ファイルは${Math.floor(MAX_FILE_BYTES / 1024 / 1024)}MB以内にしてください。`,
      },
      { status: 413 }
    );
  }

  const ext = extOf(file.name);

  try {
    let text = "";

    if (ext === ".pptx") {
      // toMarkdown は .pptx 非対応なので自前で取り出す（PPTX は ZIP、本文は <a:t>）。
      text = await extractPptxText(await file.arrayBuffer());
    } else if (TEXT_EXT.includes(ext)) {
      text = await file.text();
    } else if (TO_MARKDOWN_EXT.includes(ext)) {
      const { getCloudflareContext } = await import("@opennextjs/cloudflare");
      const env = getCloudflareContext().env as unknown as { AI?: AiBinding };
      if (!env?.AI?.toMarkdown) {
        return NextResponse.json(
          { error: "AI_UNAVAILABLE", message: "ファイル変換を利用できない環境です。" },
          { status: 503 }
        );
      }
      const res = await env.AI.toMarkdown({ name: file.name, blob: file });
      const first = Array.isArray(res) ? res[0] : res;
      if (!first || first.format === "error") {
        return NextResponse.json(
          {
            error: "EXTRACT_FAILED",
            message: "ファイルからテキストを取り出せませんでした。別の形式でお試しください。",
          },
          { status: 422 }
        );
      }
      text = first.data ?? "";
    } else {
      return NextResponse.json(
        {
          error: "UNSUPPORTED_TYPE",
          message:
            "対応していない形式です。PDF・Word・Excel・PowerPoint・テキストのいずれかを添付してください。",
        },
        { status: 415 }
      );
    }

    text = text.trim();
    if (!text) {
      return NextResponse.json(
        {
          error: "EMPTY",
          message: "テキストが含まれていないようです。（画像だけのファイルは読み取れません）",
        },
        { status: 422 }
      );
    }

    // 上限を超えた分は切り詰めるが、切ったことを必ず呼び出し側へ伝える。
    // 黙って切ると、資料全体が使われたと誤解したまま不正確な生成結果を受け取る。
    const full = text.length;
    const truncated = full > MAX_REFERENCE_CHARS;
    if (truncated) text = text.slice(0, MAX_REFERENCE_CHARS);

    return NextResponse.json({ text, chars: text.length, originalChars: full, truncated });
  } catch (err) {
    // ZIP が壊れている等、抽出自体の失敗は 422 で返す（サーバー障害ではない）。
    if (err instanceof Error && /zip|slide|compression|local header/i.test(err.message)) {
      return NextResponse.json(
        { error: "EXTRACT_FAILED", message: "ファイルを読み取れませんでした。" },
        { status: 422 }
      );
    }
    return serverError(err);
  }
}
