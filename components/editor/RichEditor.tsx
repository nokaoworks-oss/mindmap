"use client";

import { useEffect, useRef } from "react";
import { useMapStore } from "@/lib/store/mapStore";
import { getRuns } from "@/lib/editor/runs";
import type { MindNode, TextRun } from "@/lib/editor/types";

function escapeHtml(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function runsToHtml(runs: TextRun[]): string {
  if (!runs.length) return "";
  return runs
    .map((r) => {
      const st: string[] = [];
      if (r.bold) st.push("font-weight:700");
      if (r.italic) st.push("font-style:italic");
      const deco = [r.underline ? "underline" : "", r.strike ? "line-through" : ""].filter(Boolean).join(" ");
      if (deco) st.push(`text-decoration:${deco}`);
      if (r.color) st.push(`color:${r.color}`);
      return `<span style="${st.join(";")}">${escapeHtml(r.text)}</span>`;
    })
    .join("");
}

// contentEditable の DOM を {text, runs} に変換（自前生成の span + プレーンテキスト + 改行を想定）
function domToRuns(root: HTMLElement): { text: string; runs: TextRun[] } {
  const runs: TextRun[] = [];
  const pushText = (text: string, base?: Partial<TextRun>) => {
    if (text) runs.push({ text, ...base });
  };
  const walk = (el: Node, inherited: Partial<TextRun>) => {
    el.childNodes.forEach((ch) => {
      if (ch.nodeType === Node.TEXT_NODE) {
        pushText(ch.textContent ?? "", inherited);
      } else if (ch.nodeName === "BR") {
        pushText("\n", inherited);
      } else if (ch.nodeType === Node.ELEMENT_NODE) {
        const e = ch as HTMLElement;
        const cs = e.style;
        const tag = e.tagName;
        const style: Partial<TextRun> = {
          bold: inherited.bold || cs.fontWeight === "700" || cs.fontWeight === "bold" || tag === "B" || tag === "STRONG" || undefined,
          italic: inherited.italic || cs.fontStyle === "italic" || tag === "I" || tag === "EM" || undefined,
          underline: inherited.underline || cs.textDecorationLine?.includes("underline") || cs.textDecoration?.includes("underline") || tag === "U" || undefined,
          strike: inherited.strike || cs.textDecorationLine?.includes("line-through") || cs.textDecoration?.includes("line-through") || undefined,
          color: cs.color || inherited.color || undefined,
        };
        // div など block 要素は改行扱い
        const isBlock = tag === "DIV" || tag === "P";
        if (isBlock && runs.length && !runs[runs.length - 1].text.endsWith("\n")) pushText("\n", inherited);
        walk(e, style);
      }
    });
  };
  walk(root, {});
  const text = runs.map((r) => r.text).join("");
  return { text, runs };
}

// 文字オフセット（UTF-16）→ Range / Range → オフセット
function getOffsets(root: HTMLElement): { start: number; end: number } | null {
  const sel = window.getSelection();
  if (!sel || !sel.rangeCount) return null;
  const range = sel.getRangeAt(0);
  if (!root.contains(range.commonAncestorContainer)) return null;
  const pre = range.cloneRange();
  pre.selectNodeContents(root);
  pre.setEnd(range.startContainer, range.startOffset);
  const start = pre.toString().length;
  return { start, end: start + range.toString().length };
}

function setOffsets(root: HTMLElement, start: number, end: number) {
  let pos = 0;
  let sNode: Node | null = null, sOff = 0, eNode: Node | null = null, eOff = 0;
  const walk = (el: Node) => {
    for (const ch of Array.from(el.childNodes)) {
      if (ch.nodeType === Node.TEXT_NODE) {
        const len = (ch.textContent ?? "").length;
        if (sNode === null && start <= pos + len) { sNode = ch; sOff = start - pos; }
        if (eNode === null && end <= pos + len) { eNode = ch; eOff = end - pos; }
        pos += len;
      } else if (ch.nodeName === "BR") {
        if (sNode === null && start <= pos + 1) { sNode = ch; sOff = 0; }
        if (eNode === null && end <= pos + 1) { eNode = ch; eOff = 0; }
        pos += 1;
      } else {
        walk(ch);
      }
      if (sNode && eNode) return;
    }
  };
  walk(root);
  const sel = window.getSelection();
  if (!sel) return;
  const range = document.createRange();
  try {
    range.setStart(sNode ?? root, sNode ? sOff : 0);
    range.setEnd(eNode ?? sNode ?? root, eNode ? eOff : sNode ? sOff : 0);
    sel.removeAllRanges();
    sel.addRange(range);
  } catch { /* offsets out of range — ignore */ }
}

interface Props {
  node: MindNode;
  style: React.CSSProperties;
  className?: string;
}

export default function RichEditor({ node, style, className }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const composing = useRef(false);
  const ignoreSync = useRef(false); // 自分の入力由来の store 更新は再描画しない
  const skipBlur = useRef(false);
  const id = node.id;

  const setRichTransient = useMapStore((s) => s.setRichTransient);
  const commitRich = useMapStore((s) => s.commitRich);
  const addChild = useMapStore((s) => s.addChild);
  const addSibling = useMapStore((s) => s.addSibling);
  const startEditing = useMapStore((s) => s.startEditing);
  const setEditingSel = useMapStore((s) => s.setEditingSel);

  // 初期内容を一度だけ流し込む（uncontrolled）
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.innerHTML = runsToHtml(getRuns(node));
    el.focus();
    // 末尾にキャレット
    const sel = window.getSelection();
    const r = document.createRange();
    r.selectNodeContents(el);
    r.collapse(false);
    sel?.removeAllRanges();
    sel?.addRange(r);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // 外部(StylePanel の applyRunStyle 等)で runs が変わったら再描画＋選択復元
  useEffect(() => {
    if (ignoreSync.current) { ignoreSync.current = false; return; }
    const el = ref.current;
    if (!el) return;
    const html = runsToHtml(getRuns(node));
    if (el.innerHTML === html) return;
    const savedSel = useMapStore.getState().editingSel;
    el.innerHTML = html;
    if (savedSel) setOffsets(el, savedSel.start, savedSel.end);
  }, [node.text, node.runs]);

  const serialize = () => {
    const el = ref.current;
    if (!el) return { text: "", runs: [] as TextRun[] };
    return domToRuns(el);
  };

  const reportSelection = () => {
    const el = ref.current;
    if (!el) return;
    const off = getOffsets(el);
    setEditingSel(off && off.start !== off.end ? off : null);
  };

  return (
    <div
      ref={ref}
      contentEditable
      suppressContentEditableWarning
      className={className}
      style={style}
      onInput={() => {
        if (composing.current) return;
        ignoreSync.current = true;
        const { text, runs } = serialize();
        setRichTransient(id, text, runs);
      }}
      onCompositionStart={() => { composing.current = true; }}
      onCompositionEnd={() => {
        composing.current = false;
        ignoreSync.current = true;
        const { text, runs } = serialize();
        setRichTransient(id, text, runs);
      }}
      onKeyUp={reportSelection}
      onMouseUp={reportSelection}
      onBlur={() => {
        if (skipBlur.current) { skipBlur.current = false; return; }
        const { text, runs } = serialize();
        commitRich(id, text, runs);
        startEditing(null);
      }}
      onKeyDown={(e) => {
        if ((e.key === "Enter" && !e.shiftKey) || e.key === "Tab") {
          e.preventDefault();
          const { text, runs } = serialize();
          commitRich(id, text, runs);
          skipBlur.current = true;
          if (e.key === "Tab") addChild(id);
          else addSibling(id);
        } else if (e.key === "Escape") {
          e.preventDefault();
          const { text, runs } = serialize();
          commitRich(id, text, runs);
          startEditing(null);
        } else if (e.key === "Enter" && e.shiftKey) {
          // Shift+Enter: 改行を \n テキストで挿入（<br> を避けてオフセット計算を単純化）
          e.preventDefault();
          const sel = window.getSelection();
          if (sel && sel.rangeCount) {
            const r = sel.getRangeAt(0);
            r.deleteContents();
            const tn = document.createTextNode("\n");
            r.insertNode(tn);
            r.setStartAfter(tn); r.collapse(true);
            sel.removeAllRanges(); sel.addRange(r);
            ignoreSync.current = true;
            const { text, runs } = serialize();
            setRichTransient(id, text, runs);
          }
        }
        e.stopPropagation();
      }}
    />
  );
}
