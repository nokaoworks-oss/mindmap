import type { TextRun } from "./types";

// すべて UTF-16 コードユニット（string.length / textarea selection と同一基準）で扱う。

// リッチテキストを持つ任意のエンティティ（ノード/吹き出し/ラベル等）の最小形状。
export type RichLike = { text: string; runs?: TextRun[] };

type Patch = Partial<Omit<TextRun, "text">>;

function sameStyle(a: TextRun, b: TextRun): boolean {
  return (
    !!a.bold === !!b.bold &&
    !!a.italic === !!b.italic &&
    !!a.underline === !!b.underline &&
    !!a.strike === !!b.strike &&
    (a.color ?? "") === (b.color ?? "") &&
    (a.highlight ?? "") === (b.highlight ?? "")
  );
}

// 隣接する同スタイル run を結合し、空 run を除去
function normalize(runs: TextRun[]): TextRun[] {
  const out: TextRun[] = [];
  for (const r of runs) {
    if (!r.text) continue;
    const last = out[out.length - 1];
    if (last && sameStyle(last, r)) last.text += r.text;
    else out.push({ ...r });
  }
  return out;
}

// text 全体を1つのプレーン run として返す（runs 未設定時の基準）
function runsFromText(text: string): TextRun[] {
  return text ? [{ text }] : [];
}

// node の runs（無ければ text から生成）。常に join === text を満たすよう検証・修復。
export function getRuns(node: RichLike): TextRun[] {
  const runs = node.runs;
  if (!runs || !runs.length) return runsFromText(node.text);
  const joined = runs.map((r) => r.text).join("");
  if (joined !== node.text) return runsFromText(node.text); // 壊れていたら text 優先で破棄
  return runs;
}

// [start,end) の文字範囲にスタイル patch を適用した runs を返す（normalize 済み）
export function applyStyle(node: RichLike, start: number, end: number, patch: Patch): TextRun[] {
  const runs = getRuns(node);
  if (start >= end) return runs;
  const out: TextRun[] = [];
  let pos = 0;
  for (const r of runs) {
    const rStart = pos;
    const rEnd = pos + r.text.length;
    pos = rEnd;
    // 重なり無し
    if (rEnd <= start || rStart >= end) {
      out.push(r);
      continue;
    }
    // 範囲前の非対象部分
    if (rStart < start) out.push({ ...r, text: r.text.slice(0, start - rStart) });
    // 対象部分（patch 適用）
    const a = Math.max(rStart, start) - rStart;
    const b = Math.min(rEnd, end) - rStart;
    out.push({ ...r, ...patch, text: r.text.slice(a, b) });
    // 範囲後の非対象部分
    if (rEnd > end) out.push({ ...r, text: r.text.slice(end - rStart) });
  }
  return normalize(out);
}

// text が oldText から newText に変わったとき、共通の prefix/suffix を保って runs を再マッピング。
// 置換された中間領域は隣接 run のスタイル（無ければプレーン）を引き継ぐ。
export function remapRuns(oldRuns: TextRun[], oldText: string, newText: string): TextRun[] | undefined {
  if (oldText === newText) return oldRuns.length ? oldRuns : undefined;
  // 全 run がプレーンならスタイル情報は無い → runs 不要
  const hasStyle = oldRuns.some((r) => r.bold || r.italic || r.underline || r.strike || r.color || r.highlight);
  if (!hasStyle) return undefined;

  let p = 0;
  const minLen = Math.min(oldText.length, newText.length);
  while (p < minLen && oldText[p] === newText[p]) p++;
  let s = 0;
  while (s < minLen - p && oldText[oldText.length - 1 - s] === newText[newText.length - 1 - s]) s++;

  const sliceRuns = (from: number, to: number): TextRun[] => {
    const out: TextRun[] = [];
    let pos = 0;
    for (const r of oldRuns) {
      const rStart = pos, rEnd = pos + r.text.length;
      pos = rEnd;
      const a = Math.max(rStart, from), b = Math.min(rEnd, to);
      if (a < b) out.push({ ...r, text: r.text.slice(a - rStart, b - rStart) });
    }
    return out;
  };

  const head = sliceRuns(0, p);
  const tail = sliceRuns(oldText.length - s, oldText.length);
  const midText = newText.slice(p, newText.length - s);
  const mid: TextRun[] = midText ? [{ text: midText }] : []; // 挿入/置換領域はプレーン
  const result = normalize([...head, ...mid, ...tail]);
  // 全部プレーンに戻ったら runs 不要
  return result.some((r) => r.bold || r.italic || r.underline || r.strike || r.color || r.highlight) ? result : undefined;
}
