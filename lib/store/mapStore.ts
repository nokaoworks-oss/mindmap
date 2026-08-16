import { create } from "zustand";
import type { MindDoc, MindNode, NodeStyle, MindTheme, LayoutType, Callout, TextRun } from "@/lib/editor/types";
import { createNode, createEmptyDoc, createId, docRoots } from "@/lib/editor/types";
import { getRuns, remapRuns, applyStyle, type RichLike } from "@/lib/editor/runs";
import { recompressDataUrl } from "@/lib/editor/image";
import { getTheme, annotationColors } from "@/lib/editor/themes";
import { applyDocPatch, type DocPatch } from "@/lib/editor/docPatch";

// AI 生成結果を addGeneratedChildren に渡すための、任意深さの素朴なツリー。
export type GeneratedItem = { text: string; children?: GeneratedItem[] };

// runs を反映（プレーンに戻ったら runs を削除して後方互換に保つ）。任意の {runs?} に適用可。
function setRuns(node: { runs?: TextRun[] }, runs: TextRun[] | undefined) {
  if (runs && runs.some((r) => r.bold || r.italic || r.underline || r.strike || r.color || r.highlight)) node.runs = runs;
  else delete node.runs;
}

// id からリッチテキスト対象（ノード/吹き出し/枠線/要約/関連線）を解決する汎用リゾルバ。
// obj は正規化した {text, runs?}。ラベル系は proxy + flush() で label/labelRuns へ書き戻す。
function richTarget(d: MindDoc, id: string): { obj: RichLike; flush: () => void } | null {
  const f = findIn(d, id);
  if (f) return { obj: f.node, flush: () => {} };
  const cal = d.callouts?.find((c) => c.id === id);
  if (cal) return { obj: cal, flush: () => {} };
  const lab =
    d.boundaries?.find((b) => b.id === id) ??
    d.summaries?.find((s) => s.id === id) ??
    d.relations?.find((r) => r.id === id);
  if (lab) {
    const obj: RichLike = { text: lab.label ?? "", runs: lab.labelRuns };
    return {
      obj,
      flush: () => {
        lab.label = obj.text || undefined;
        if (obj.runs && obj.runs.length) lab.labelRuns = obj.runs;
        else delete lab.labelRuns;
      },
    };
  }
  return null;
}

interface FoundNode {
  node: MindNode;
  parent: MindNode | null;
}

function find(node: MindNode, id: string, parent: MindNode | null = null): FoundNode | null {
  if (node.id === id) return { node, parent };
  for (const child of node.children) {
    const r = find(child, id, node);
    if (r) return r;
  }
  return null;
}

// search across the main tree AND every floating tree
function findIn(doc: MindDoc, id: string): FoundNode | null {
  for (const root of docRoots(doc)) {
    const f = find(root, id);
    if (f) return f;
  }
  return null;
}

// サブツリーをディープコピーし、全ノードに新しい id を振り直す（コピペ用）。
// text/style/layout/offset/image/runs など id 以外のフィールドは完全に維持する。
function cloneSubtreeNewIds(n: MindNode): MindNode {
  return {
    ...n,
    id: createId(),
    style: n.style ? { ...n.style } : undefined,
    runs: n.runs ? n.runs.map((r) => ({ ...r })) : undefined,
    image: n.image ? { ...n.image } : undefined,
    offset: n.offset ? { ...n.offset } : undefined,
    children: n.children.map(cloneSubtreeNewIds),
  };
}

// true if `id` is `node` itself or somewhere in its subtree
function contains(node: MindNode, id: string): boolean {
  if (node.id === id) return true;
  return node.children.some((c) => contains(c, id));
}

function clone(doc: MindDoc): MindDoc {
  return structuredClone(doc);
}


interface MapState {
  doc: MindDoc;
  title: string;
  cloudMapId: string | null; // when set, this map is backed by /api/maps/[id]; null = local
  selectedIds: string[];
  boundarySelectedId: string | null;
  relationSelectedId: string | null;
  summarySelectedId: string | null;
  calloutSelectedId: string | null;
  selectedCalloutIds: string[]; // 範囲選択/Ctrl+A で複数選択した吹き出し（単一の calloutSelectedId とは別）
  linkingFrom: string | null; // active 関連線 source while drawing a relation; "" = waiting for source
  viewCenter: { x: number; y: number }; // 現在のキャンバス可視領域の中心（content 座標）。Canvas が更新する。
  setViewCenter: (x: number, y: number) => void;
  editingId: string | null;
  editingSel: { start: number; end: number } | null; // 編集中 textarea の選択範囲（部分スタイル用）
  lockedIds: Set<string>; // 他ユーザーが編集中で操作不可なオブジェクト（共同編集ロック）
  past: MindDoc[];
  future: MindDoc[];
  dirty: boolean;

  setLockedIds: (ids: string[]) => void;
  isLocked: (id: string | null | undefined) => boolean;
  setEditingSel: (sel: { start: number; end: number } | null) => void;
  setTitle: (title: string) => void;
  setDoc: (doc: MindDoc, markClean?: boolean) => void;
  // 共同編集(差分同期): 受信した差分だけを適用する。別箇所の同時編集を上書きしない。
  // 編集中の対象テキストはローカル値を保持。undo 履歴は破棄しない（頻繁な差分で消さない）。
  applyRemotePatch: (patch: DocPatch, title: string) => void;
  select: (id: string | null, additive?: boolean) => void;
  setSelection: (ids: string[]) => void;
  setRegionSelection: (nodeIds: string[], calloutIds: string[]) => void; // 範囲選択/Ctrl+A（ノード＋吹き出し）
  selectBoundary: (id: string | null) => void;
  startEditing: (id: string | null) => void;
  stopEditing: () => void; // 編集だけ終了（選択は維持）
  startEditingCallout: (id: string) => void; // 吹き出しをインライン編集開始
  setText: (id: string, text: string) => void;
  setTextTransient: (id: string, text: string) => void;
  applyRunStyle: (id: string, start: number, end: number, patch: Partial<Omit<TextRun, "text">>) => void;
  setRichTransient: (id: string, text: string, runs: TextRun[]) => void; // 編集中(履歴なし)
  commitRich: (id: string, text: string, runs: TextRun[]) => void;       // 確定(履歴あり)
  addChild: (parentId: string) => void;
  addSibling: (id: string) => void;
  getNode: (id: string) => MindNode | null; // コピー用にサブツリーを取り出す
  pasteNodeSubtree: (targetId: string, subtree: MindNode) => void; // サブツリーを target の子として貼り付け（新id）
  // AI 生成した枝をまとめて target の子として追加する。複数トピックでも履歴は1回で、
  // Ctrl+Z 一発で生成前に戻せる（生成結果が気に入らないときの取り消しを軽くするため）。
  // items は任意の深さの {text, children?} ツリー。
  addGeneratedChildren: (targetId: string, items: GeneratedItem[]) => void;
  compressImages: () => Promise<{ before: number; after: number; changed: number }>; // 既存埋め込み画像を一括圧縮（doc軽量化）
  navigateBack: (id: string) => void; // Shift+Tab: 直前の兄弟（無ければ親）へ選択を移す
  navigateDir: (id: string, dir: "up" | "down" | "left" | "right") => void; // 十字キー移動（該当なしは何もしない）
  pasteLines: (id: string, lines: string[]) => void;
  deleteNode: (id: string) => void;
  deleteSelection: (nodeIds: string[], calloutIds: string[]) => void; // 複数ノード＋吹き出しを1回の履歴で削除
  addFloating: () => void;
  // 吹き出し (独立オブジェクト — ノードツリーには属さない)
  addCallout: (at?: { x: number; y: number }) => void;
  selectCallout: (id: string | null) => void;
  updateCallout: (id: string, patch: Partial<Callout>) => void;
  setCalloutImageScaleTransient: (id: string, scale: number) => void;
  setCalloutTransient: (id: string, patch: Partial<Callout>) => void;
  removeCallout: (id: string) => void;
  setFontFamily: (font: string | undefined) => void;
  moveNode: (dragId: string, targetId: string, mode: "child" | "before" | "after") => void;
  beginInteraction: () => void; // push one undo snapshot before a drag begins
  cancelInteraction: () => void; // revert the drag preview (snap back, no history entry)
  setNodeOffset: (id: string, dx: number, dy: number) => void; // transient (no history) live drag
  reparentTransient: (dragId: string, targetId: string) => void; // drop-to-merge (no extra history)
  moveNodes: (dragIds: string[], targetId: string, mode: "child" | "before" | "after") => void;
  toggleCollapse: (id: string) => void;
  collapseToLevel: (level: number) => void;
  setNodeStyle: (id: string, style: NodeStyle) => void;
  clearNodeStyle: (id: string) => void;
  setIcon: (id: string, icon: string | undefined) => void;
  prependIcon: (id: string, icon: string) => void;
  toggleCheckbox: (id: string) => void; // add/remove the checkbox on a node
  toggleChecked: (id: string) => void;  // flip checked/unchecked state
  setNodeImage: (id: string, image: { src: string; w: number; h: number; scale?: number } | undefined) => void;
  setNodeImageScale: (id: string, scale: number) => void;
  setNodeImageScaleTransient: (id: string, scale: number) => void;
  setNodeUrl: (id: string, url: string | undefined) => void;
  setNodeWidth: (id: string, width: number | undefined) => void;
  setTheme: (theme: MindTheme) => void;
  setLayout: (layout: LayoutType) => void;
  setNodeLayout: (id: string, layout: LayoutType | undefined) => void;
  addBoundary: (nodeIds: string[]) => void;
  removeBoundary: (id: string) => void;
  updateBoundary: (id: string, patch: { label?: string; color?: string }) => void;
  selectRelation: (id: string | null) => void;
  selectSummary: (id: string | null) => void;
  startLinking: () => void; // enter 関連線 drawing mode
  cancelLinking: () => void;
  nodeClickedForLink: (id: string) => void; // feed node clicks while linking
  removeRelation: (id: string) => void;
  updateRelation: (id: string, patch: { label?: string; color?: string; dashed?: boolean; bend?: { dx: number; dy: number } }) => void;
  setRelationBendTransient: (id: string, dx: number, dy: number) => void;
  setRelationAnchorTransient: (id: string, end: "from" | "to", dx: number, dy: number) => void;
  addSummary: (nodeIds: string[]) => void;
  removeSummary: (id: string) => void;
  updateSummary: (id: string, patch: { label?: string; color?: string }) => void;
  undo: () => void;
  redo: () => void;
  markClean: () => void;
}

export const useMapStore = create<MapState>((set, get) => {
  // commit a mutation that produces a new doc, pushing the old one onto history
  const commit = (mutate: (d: MindDoc) => string | void) => {
    const prev = get().doc;
    const next = clone(prev);
    const focusId = mutate(next);
    set({
      doc: next,
      past: [...get().past, prev].slice(-100),
      future: [],
      dirty: true,
      ...(typeof focusId === "string" ? { selectedIds: [focusId], boundarySelectedId: null } : {}),
    });
  };

  return {
    doc: createEmptyDoc(),
    title: "無題のマップ",
    cloudMapId: null,
    selectedIds: [],
    boundarySelectedId: null,
    relationSelectedId: null,
    summarySelectedId: null,
    calloutSelectedId: null,
    selectedCalloutIds: [],
    linkingFrom: null,
    viewCenter: { x: 0, y: 0 },
    setViewCenter: (x, y) => set({ viewCenter: { x, y } }),
    editingId: null,
    editingSel: null,
    lockedIds: new Set(),
    past: [],
    future: [],
    dirty: false,

    setLockedIds: (ids) => set({ lockedIds: new Set(ids) }),
    isLocked: (id) => (id ? get().lockedIds.has(id) : false),

    setEditingSel: (sel) => set({ editingSel: sel }),
    setTitle: (title) => set({ title, dirty: true }),
    setDoc: (doc, markClean = true) =>
      set({ doc, past: [], future: [], selectedIds: [], boundarySelectedId: null, relationSelectedId: null, summarySelectedId: null, calloutSelectedId: null, selectedCalloutIds: [], editingId: null, dirty: !markClean }),

    applyRemotePatch: (patch, title) => {
      const st = get();
      const doc = applyDocPatch(st.doc, patch, st.editingId ?? undefined);
      // dirty は維持（自分の未送信編集は残る）。past/future は触らず undo 履歴を保つ。
      set({ doc, title, dirty: st.dirty });
    },

    select: (id, additive = false) => {
      const clear = { boundarySelectedId: null, relationSelectedId: null, summarySelectedId: null, calloutSelectedId: null, selectedCalloutIds: [], editingId: null };
      if (id === null) {
        set({ selectedIds: [], ...clear });
        return;
      }
      if (additive) {
        const cur = get().selectedIds;
        const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
        set({ selectedIds: next, ...clear });
      } else {
        set({ selectedIds: [id], ...clear });
      }
    },
    setSelection: (ids) => set({ selectedIds: ids, boundarySelectedId: null, relationSelectedId: null, summarySelectedId: null, calloutSelectedId: null, selectedCalloutIds: [], editingId: null }),
    selectBoundary: (id) => set({ boundarySelectedId: id, selectedIds: [], relationSelectedId: null, summarySelectedId: null, calloutSelectedId: null, selectedCalloutIds: [], editingId: null }),
    selectRelation: (id) => set({ relationSelectedId: id, selectedIds: [], boundarySelectedId: null, summarySelectedId: null, calloutSelectedId: null, selectedCalloutIds: [], editingId: null }),
    selectSummary: (id) => set({ summarySelectedId: id, selectedIds: [], boundarySelectedId: null, relationSelectedId: null, calloutSelectedId: null, selectedCalloutIds: [], editingId: null }),
    startEditing: (id) => {
      if (id && get().lockedIds.has(id)) { set({ selectedIds: [id], editingId: null }); return; } // 他ユーザーが編集中→ロック（選択は許可）
      set({ editingId: id, editingSel: null, selectedIds: id ? [id] : [], boundarySelectedId: null, relationSelectedId: null, summarySelectedId: null, calloutSelectedId: null, selectedCalloutIds: [] });
    },
    stopEditing: () => set({ editingId: null, editingSel: null }),
    startEditingCallout: (id) => {
      if (id && get().lockedIds.has(id)) { set({ calloutSelectedId: id, editingId: null }); return; } // ロック中
      set({ editingId: id, editingSel: null, calloutSelectedId: id, selectedIds: [], selectedCalloutIds: [], boundarySelectedId: null, relationSelectedId: null, summarySelectedId: null });
    },
    setRegionSelection: (nodeIds, calloutIds) => set({ selectedIds: nodeIds, selectedCalloutIds: calloutIds, calloutSelectedId: null, boundarySelectedId: null, relationSelectedId: null, summarySelectedId: null, editingId: null }),

    setText: (id, text) =>
      commit((d) => {
        const t = richTarget(d, id);
        if (!t) return;
        setRuns(t.obj, remapRuns(getRuns(t.obj), t.obj.text, text));
        t.obj.text = text;
        t.flush();
      }),

    // 編集中のキー入力ごとに layout / ノードサイズを追従させたい時に使う。
    // history を汚さないため Undo で1キーずつ戻されない。最終確定時に setText を1回呼ぶ。
    setTextTransient: (id: string, text: string) => {
      const next = clone(get().doc);
      const t = richTarget(next, id);
      if (!t) return;
      setRuns(t.obj, remapRuns(getRuns(t.obj), t.obj.text, text));
      t.obj.text = text;
      t.flush();
      set({ doc: next, dirty: true });
    },

    // contentEditable から来た text+runs を履歴なしで反映（入力中）
    setRichTransient: (id, text, runs) => {
      const next = clone(get().doc);
      const t = richTarget(next, id);
      if (!t) return;
      t.obj.text = text;
      setRuns(t.obj, runs);
      t.flush();
      set({ doc: next, dirty: true });
    },

    // 確定（履歴あり）
    commitRich: (id, text, runs) =>
      commit((d) => {
        const t = richTarget(d, id);
        if (!t) return;
        t.obj.text = text;
        setRuns(t.obj, runs);
        t.flush();
      }),

    // 文字範囲 [start,end) に部分スタイルを適用（リッチテキスト）
    applyRunStyle: (id, start, end, patch) => {
      commit((d) => {
        const t = richTarget(d, id);
        if (!t) return;
        setRuns(t.obj, applyStyle(t.obj, start, end, patch));
        t.flush();
      });
    },

    addChild: (parentId) => {
      let newId = "";
      commit((d) => {
        const f = findIn(d, parentId);
        if (!f) return;
        f.node.collapsed = false;
        const child = createNode("");
        newId = child.id;
        f.node.children.push(child);
        return child.id;
      });
      if (newId) set({ editingId: newId }); // 追加ノードを編集モードに（そのまま名前入力＝IME可）
    },

    addSibling: (id) => {
      let newId = "";
      commit((d) => {
        const f = findIn(d, id);
        if (!f) return;
        // root / floating root: 親がいないので兄弟は作れない → 子追加にフォールバック。
        // 結果として Central Topic で Enter を押しても子ノードが追加される。
        if (!f.parent) {
          f.node.collapsed = false;
          const child = createNode("");
          newId = child.id;
          f.node.children.push(child);
          return child.id;
        }
        const idx = f.parent.children.findIndex((c) => c.id === id);
        const sib = createNode("");
        newId = sib.id;
        f.parent.children.splice(idx + 1, 0, sib);
        return sib.id;
      });
      if (newId) set({ editingId: newId }); // 追加ノードを編集モードに（そのまま名前入力＝IME可）
    },

    getNode: (id) => findIn(get().doc, id)?.node ?? null,

    // コピーしたサブツリーを target ノードの子として貼り付ける。全ノードに新 id を振り直し、
    // text/style/layout/offset/image/runs などはすべて維持する。貼り付けたノードを選択状態にする。
    pasteNodeSubtree: (targetId, subtree) => {
      commit((d) => {
        const f = findIn(d, targetId);
        if (!f) return;
        f.node.collapsed = false;
        const fresh = cloneSubtreeNewIds(subtree);
        f.node.children.push(fresh);
        return fresh.id; // commit が selectedIds に設定
      });
    },

    addGeneratedChildren: (targetId, items) => {
      if (!items.length) return;
      // {text, children?} の任意深さツリーを MindNode（新id付き）へ変換する。
      const toNode = (item: GeneratedItem): MindNode => ({
        ...createNode(item.text),
        children: (item.children ?? []).map(toNode),
      });
      commit((d) => {
        const f = findIn(d, targetId);
        if (!f) return;
        f.node.collapsed = false;
        for (const item of items) f.node.children.push(toNode(item));
        return targetId; // 生成先を選択したままにして、続けて操作しやすくする
      });
    },

    // 既存の埋め込み base64 画像を一括で縮小・再エンコードして doc を軽量化する。
    // 画像で 1MB 級に膨れた doc が Cloudflare Worker の CPU 上限超過(503)を起こすのを救済する。
    // 圧縮はブラウザ側で実行（サーバ負荷ゼロ）。変化があった場合のみ1回の履歴として確定する。
    compressImages: async () => {
      const doc0 = get().doc;
      const before = JSON.stringify(doc0).length;
      const items: { id: string; src: string }[] = [];
      const collect = (n: MindNode) => {
        if (n.image?.src) items.push({ id: n.id, src: n.image.src });
        n.children.forEach(collect);
      };
      docRoots(doc0).forEach(collect);
      (doc0.callouts ?? []).forEach((c) => { if (c.image?.src) items.push({ id: c.id, src: c.image.src }); });

      const updates = new Map<string, { src: string; w: number; h: number }>();
      for (const it of items) {
        const r = await recompressDataUrl(it.src);
        if (r) updates.set(it.id, r);
      }
      if (updates.size === 0) return { before, after: before, changed: 0 };

      commit((d) => {
        const applyNode = (n: MindNode) => {
          const u = updates.get(n.id);
          if (u && n.image) n.image = { ...u, scale: n.image.scale };
          n.children.forEach(applyNode);
        };
        docRoots(d).forEach(applyNode);
        (d.callouts ?? []).forEach((c) => {
          const u = updates.get(c.id);
          if (u && c.image) c.image = { ...u, scale: c.image.scale };
        });
      });
      return { before, after: JSON.stringify(get().doc).length, changed: updates.size };
    },

    // Shift+Tab のバック移動: ①直前の兄弟（=同列で親に近い側）へ。②兄弟が無ければ親へ。
    // root（親なし）は移動先が無いので何もしない。
    navigateBack: (id) => {
      const f = findIn(get().doc, id);
      if (!f || !f.parent) return;
      const idx = f.parent.children.findIndex((c) => c.id === id);
      const target = idx > 0 ? f.parent.children[idx - 1].id : f.parent.id;
      get().select(target);
    },

    // 十字キー移動。上=親 / 下=先頭の子 / 左=直前の兄弟 / 右=直後の兄弟。該当が無ければ移動しない。
    navigateDir: (id, dir) => {
      const f = findIn(get().doc, id);
      if (!f) return;
      let target: string | null = null;
      if (dir === "up") {
        target = f.parent ? f.parent.id : null;
      } else if (dir === "down") {
        if (!f.node.collapsed && f.node.children.length) target = f.node.children[0].id;
      } else if (f.parent) {
        const idx = f.parent.children.findIndex((c) => c.id === id);
        if (dir === "left" && idx > 0) target = f.parent.children[idx - 1].id;
        else if (dir === "right" && idx < f.parent.children.length - 1) target = f.parent.children[idx + 1].id;
      }
      if (target) get().select(target);
    },

    // Paste text into a node: the node takes the first line; remaining lines become nodes too.
    // Multiple lines split across siblings (or children if the node has no parent / is a root).
    pasteLines: (id, lines) => {
      const clean = lines.map((l) => l.trim()).filter((l) => l.length > 0);
      if (!clean.length) return;
      commit((d) => {
        const f = findIn(d, id);
        if (!f) return;
        f.node.text = clean[0]; // first line replaces the selected node's text
        delete f.node.runs; // 貼り付けでテキスト置換 → 部分スタイルは破棄
        const rest = clean.slice(1);
        if (!rest.length) return;
        if (f.parent) {
          const idx = f.parent.children.findIndex((c) => c.id === id);
          f.parent.children.splice(idx + 1, 0, ...rest.map((t) => createNode(t)));
        } else {
          f.node.collapsed = false;
          rest.forEach((t) => f.node.children.push(createNode(t)));
        }
      });
      set({ editingId: null });
    },

    deleteNode: (id) =>
      commit((d) => {
        if (d.root.id === id) return;
        const f = findIn(d, id);
        if (!f) return;
        // 削除後の選択先: ①直前の兄弟（同列で親に近い側）。②無ければ親。
        let focusId: string | undefined;
        if (f.parent) {
          const idx = f.parent.children.findIndex((c) => c.id === id);
          focusId = idx > 0 ? f.parent.children[idx - 1].id : f.parent.id;
          f.parent.children.splice(idx, 1);
        } else {
          // a floating root — remove it from the floating list
          d.floating = (d.floating ?? []).filter((r) => r.id !== id);
        }
        // drop deleted ids from boundaries / summaries / relations
        const alive = (nid: string) => !!findIn(d, nid);
        if (d.boundaries) {
          d.boundaries.forEach((b) => (b.nodeIds = b.nodeIds.filter(alive)));
          d.boundaries = d.boundaries.filter((b) => b.nodeIds.length > 0);
        }
        if (d.summaries) {
          d.summaries.forEach((s) => (s.nodeIds = s.nodeIds.filter(alive)));
          d.summaries = d.summaries.filter((s) => s.nodeIds.length > 0);
        }
        if (d.relations) {
          // 端点はノード/吹き出し/枠線(囲み)/要約 のいずれでもよいので、現存する参照は残す。
          const ep = (nid: string) =>
            alive(nid) ||
            (d.callouts ?? []).some((c) => c.id === nid) ||
            (d.boundaries ?? []).some((b) => b.id === nid) ||
            (d.summaries ?? []).some((s) => s.id === nid);
          d.relations = d.relations.filter((r) => ep(r.from) && ep(r.to));
        }
        return focusId;
      }),

    // 複数ノード＋吹き出しを「1回の commit」で削除。Ctrl+A など大量選択でも undo 1回で全復元できる。
    deleteSelection: (nodeIds, calloutIds) => {
      commit((d) => {
        for (const id of nodeIds) {
          if (d.root.id === id) continue; // ルートは削除しない
          const f = findIn(d, id);
          if (!f) continue; // 親ごと削除済みの子孫などは skip
          if (f.parent) {
            const idx = f.parent.children.findIndex((c) => c.id === id);
            if (idx >= 0) f.parent.children.splice(idx, 1);
          } else {
            d.floating = (d.floating ?? []).filter((r) => r.id !== id);
          }
        }
        if (calloutIds.length) d.callouts = (d.callouts ?? []).filter((c) => !calloutIds.includes(c.id));
        // 削除されたノードを参照する 枠線/要約/関連線 を整理
        const alive = (nid: string) => !!findIn(d, nid);
        if (d.boundaries) {
          d.boundaries.forEach((b) => (b.nodeIds = b.nodeIds.filter(alive)));
          d.boundaries = d.boundaries.filter((b) => b.nodeIds.length > 0);
        }
        if (d.summaries) {
          d.summaries.forEach((s) => (s.nodeIds = s.nodeIds.filter(alive)));
          d.summaries = d.summaries.filter((s) => s.nodeIds.length > 0);
        }
        if (d.relations) {
          // calloutIds は上で d.callouts から除去済み。現存ノード/吹き出し/枠線/要約を参照する関連線だけ残す。
          const ep = (nid: string) =>
            alive(nid) ||
            (d.callouts ?? []).some((c) => c.id === nid) ||
            (d.boundaries ?? []).some((b) => b.id === nid) ||
            (d.summaries ?? []).some((s) => s.id === nid);
          d.relations = d.relations.filter((r) => ep(r.from) && ep(r.to));
        }
      });
      set({ selectedIds: [], selectedCalloutIds: [], calloutSelectedId: null });
    },

    addFloating: () => {
      const node = createNode("フローティングトピック");
      // floating ルートの最終位置 = offset。可視領域の中心に配置する。
      const vc = get().viewCenter;
      node.offset = { dx: vc.x, dy: vc.y };
      commit((d) => {
        d.floating = [...(d.floating ?? []), node];
      });
      set({ editingId: node.id, selectedIds: [node.id] });
    },

    // 吹き出し: free annotation, NOT part of the node tree. Tail tip is independent so the
    // user can point it anywhere (PowerPoint-style).
    addCallout: (at) => {
      const id = createId();
      const w = 180, h = 64;
      const vc = get().viewCenter;
      // 本体(w×h)の中心を可視領域の中心に合わせる（x,y は本体左上）。
      const x = at?.x ?? vc.x - w / 2;
      const y = at?.y ?? vc.y - h / 2;
      const ann = annotationColors(getTheme(get().doc.theme));
      const callout: Callout = {
        id, text: "吹き出し",
        x, y, w, h,
        tipX: x + 20, tipY: y + h + 26, // default tail: a short stub pointing to the lower-left
        background: ann.calloutBg, color: ann.callout,
      };
      commit((d) => {
        d.callouts = [...(d.callouts ?? []), callout];
      });
      set({ calloutSelectedId: id, selectedIds: [], boundarySelectedId: null, relationSelectedId: null, summarySelectedId: null, editingId: null });
    },

    selectCallout: (id) => set({ calloutSelectedId: id, selectedCalloutIds: [], selectedIds: [], boundarySelectedId: null, relationSelectedId: null, summarySelectedId: null, editingId: null }),

    updateCallout: (id, patch) =>
      commit((d) => {
        const c = (d.callouts ?? []).find((x) => x.id === id);
        if (c) Object.assign(c, patch);
      }),

    // ドラッグ中の画像倍率更新（履歴なし。beginInteraction で1ステップにまとめる）
    setCalloutImageScaleTransient: (id, scale) => {
      const next = clone(get().doc);
      const c = (next.callouts ?? []).find((x) => x.id === id);
      if (!c?.image) return;
      c.image.scale = scale;
      set({ doc: next, dirty: true });
    },

    // transient: live drag (resize/move/tail) — no extra history entry per move
    setCalloutTransient: (id, patch) => {
      const next = clone(get().doc);
      const c = (next.callouts ?? []).find((x) => x.id === id);
      if (!c) return;
      Object.assign(c, patch);
      set({ doc: next, dirty: true });
    },

    removeCallout: (id) =>
      commit((d) => {
        d.callouts = (d.callouts ?? []).filter((c) => c.id !== id);
        // この吹き出しを端点にしていた関連線も一緒に消す。
        if (d.relations) d.relations = d.relations.filter((r) => r.from !== id && r.to !== id);
      }),

    setFontFamily: (font) =>
      commit((d) => {
        if (font) d.fontFamily = font;
        else delete d.fontFamily;
      }),

    moveNode: (dragId, targetId, mode) =>
      commit((d) => {
        if (dragId === targetId) return;
        if (d.root.id === dragId) return; // can't move the root
        const dragF = find(d.root, dragId);
        if (!dragF || !dragF.parent) return;
        // can't drop a node into its own subtree
        if (contains(dragF.node, targetId)) return;

        // detach
        const fromIdx = dragF.parent.children.findIndex((c) => c.id === dragId);
        const [moved] = dragF.parent.children.splice(fromIdx, 1);

        const targetF = find(d.root, targetId);
        if (!targetF) {
          // target gone — reattach to original spot to stay safe
          dragF.parent.children.splice(fromIdx, 0, moved);
          return;
        }

        if (mode === "child" || !targetF.parent) {
          targetF.node.collapsed = false;
          targetF.node.children.push(moved);
        } else {
          const tIdx = targetF.parent.children.findIndex((c) => c.id === targetId);
          targetF.parent.children.splice(mode === "before" ? tIdx : tIdx + 1, 0, moved);
        }
        return moved.id;
      }),

    beginInteraction: () =>
      set({ past: [...get().past, clone(get().doc)].slice(-100), future: [] }),

    // discard a drag preview: restore the doc to the snapshot pushed by beginInteraction
    cancelInteraction: () => {
      const past = get().past;
      if (!past.length) return;
      set({ doc: past[past.length - 1], past: past.slice(0, -1) });
    },

    setNodeOffset: (id, dx, dy) => {
      // transient: mutate offset and produce a new doc WITHOUT touching history
      const next = clone(get().doc);
      const f = findIn(next, id);
      if (!f) return;
      f.node.offset = { dx, dy };
      set({ doc: next, dirty: true });
    },

    // Move/reorder one or more nodes onto a target (transient; pairs with beginInteraction).
    //  mode "child"  => become children of target
    //  mode "before" => inserted just before target among its siblings (reorder)
    //  mode "after"  => inserted just after target among its siblings
    moveNodes: (dragIds, targetId, mode) => {
      const next = clone(get().doc);
      if (!findIn(next, targetId)) return;
      const ids = dragIds.filter((id) => {
        if (id === targetId || next.root.id === id) return false;
        const f = findIn(next, id);
        if (!f) return false;
        return !contains(f.node, targetId); // can't drop into own subtree
      });
      if (!ids.length) return;
      // detach all moved nodes (preserve selection order)
      const moved: MindNode[] = [];
      for (const id of ids) {
        const f = findIn(next, id);
        if (!f) continue;
        delete f.node.offset;
        if (f.parent) {
          f.parent.children.splice(f.parent.children.findIndex((c) => c.id === id), 1);
        } else {
          next.floating = (next.floating ?? []).filter((r) => r.id !== id);
        }
        moved.push(f.node);
      }
      const tf = findIn(next, targetId);
      if (!tf) return;
      if (mode === "child" || !tf.parent) {
        tf.node.collapsed = false;
        tf.node.children.push(...moved);
      } else {
        const idx = tf.parent.children.findIndex((c) => c.id === targetId);
        tf.parent.children.splice(mode === "before" ? idx : idx + 1, 0, ...moved);
      }
      set({ doc: next, dirty: true, selectedIds: ids });
    },

    // transient reparent on drop (no new history entry — pairs with beginInteraction's snapshot).
    // Clears the dragged node's manual offset so it snaps into the new parent's layout.
    reparentTransient: (dragId, targetId) => {
      if (dragId === targetId) return;
      const next = clone(get().doc);
      if (next.root.id === dragId) return; // main root can't be reparented
      const dragF = findIn(next, dragId);
      if (!dragF) return;
      if (contains(dragF.node, targetId)) return; // can't drop into own subtree
      const targetF = findIn(next, targetId);
      if (!targetF) return;
      let moved: MindNode;
      if (dragF.parent) {
        const idx = dragF.parent.children.findIndex((c) => c.id === dragId);
        [moved] = dragF.parent.children.splice(idx, 1);
      } else {
        // dragging a floating root into a tree — detach from floating list
        moved = dragF.node;
        next.floating = (next.floating ?? []).filter((r) => r.id !== dragId);
      }
      delete moved.offset;
      targetF.node.collapsed = false;
      targetF.node.children.push(moved);
      set({ doc: next, dirty: true, selectedIds: [dragId] });
    },

    toggleCollapse: (id) =>
      commit((d) => {
        const f = findIn(d, id);
        if (f && f.node.children.length) f.node.collapsed = !f.node.collapsed;
      }),

    // 全ノードを深さ level で一括折りたたみ。depth>=level のノードを collapsed にする。
    // level=1 → root(depth0)のみ展開 / level=Infinity → 全展開。
    collapseToLevel: (level) =>
      commit((d) => {
        const walk = (n: MindNode, depth: number) => {
          if (n.children.length) n.collapsed = depth >= level;
          n.children.forEach((c) => walk(c, depth + 1));
        };
        for (const root of docRoots(d)) walk(root, 0);
      }),

    setNodeStyle: (id, style) =>
      commit((d) => {
        const f = findIn(d, id);
        if (f) f.node.style = { ...f.node.style, ...style };
      }),

    clearNodeStyle: (id) =>
      commit((d) => {
        const f = findIn(d, id);
        if (f) {
          delete f.node.style;
          delete f.node.runs; // リッチテキスト(部分スタイル)も解除してプレーンに戻す
          delete f.node.widthOverride;
        }
      }),

    setIcon: (id, icon) =>
      commit((d) => {
        const f = findIn(d, id);
        if (f) f.node.icon = icon;
      }),

    // アイコンをテキストの先頭にトグルで挿入/削除する（既に先頭にあれば外す）。
    prependIcon: (id, icon) =>
      commit((d) => {
        const f = findIn(d, id);
        if (!f) return;
        const cur = f.node.text ?? "";
        const next = cur.startsWith(icon) ? cur.slice(icon.length) : icon + cur;
        setRuns(f.node, remapRuns(getRuns(f.node), cur, next));
        f.node.text = next;
      }),

    // チェックボックスの有無を切り替え（なし→未チェックで追加 / あり→削除）。
    toggleCheckbox: (id) =>
      commit((d) => {
        const f = findIn(d, id);
        if (!f) return;
        f.node.checkbox = f.node.checkbox === undefined ? false : undefined;
      }),

    // チェック状態を反転（ノード上のチェックボックスをクリックしたとき）。
    toggleChecked: (id) =>
      commit((d) => {
        const f = findIn(d, id);
        if (f && f.node.checkbox !== undefined) f.node.checkbox = !f.node.checkbox;
      }),

    setNodeImage: (id, image) =>
      commit((d) => {
        const f = findIn(d, id);
        if (!f) return;
        if (image) f.node.image = image;
        else delete f.node.image;
      }),

    setNodeImageScale: (id, scale) =>
      commit((d) => {
        const f = findIn(d, id);
        if (f?.node.image) f.node.image.scale = scale;
      }),

    // ドラッグ中の倍率更新（履歴に積まない。beginInteraction で1ステップにまとめる）
    setNodeImageScaleTransient: (id, scale) => {
      const next = clone(get().doc);
      const f = findIn(next, id);
      if (!f?.node.image) return;
      f.node.image.scale = scale;
      set({ doc: next, dirty: true });
    },

    setNodeUrl: (id, url) =>
      commit((d) => {
        const f = findIn(d, id);
        if (!f) return;
        const trimmed = url?.trim();
        if (trimmed) f.node.url = trimmed;
        else delete f.node.url;
      }),

    setNodeWidth: (id, width) =>
      commit((d) => {
        const f = findIn(d, id);
        if (!f) return;
        if (width !== undefined && width >= 60) f.node.widthOverride = Math.round(width);
        else delete f.node.widthOverride;
      }),

    setTheme: (theme) =>
      commit((d) => {
        d.theme = theme;
      }),

    setLayout: (layout) =>
      commit((d) => {
        d.layout = layout;
        d.root.layout = layout;
      }),

    setNodeLayout: (id, layout) =>
      commit((d) => {
        if (id === d.root.id) {
          d.layout = layout ?? "map-right";
          d.root.layout = layout ?? "map-right";
          // changing a node's layout cascades: clear direct children's own overrides so they all follow
          d.root.children.forEach((c) => delete c.layout);
          return;
        }
        const f = findIn(d, id);
        if (f) {
          if (layout) f.node.layout = layout;
          else delete f.node.layout;
          // direct children inherit the node's layout (drop their per-node overrides)
          f.node.children.forEach((c) => delete c.layout);
        }
      }),

    addBoundary: (nodeIds) => {
      if (!nodeIds.length) return;
      const id = createId();
      commit((d) => {
        const boundary = {
          id,
          nodeIds: [...nodeIds],
          color: annotationColors(getTheme(d.theme)).boundary,
        };
        d.boundaries = [...(d.boundaries ?? []), boundary];
      });
      set({ boundarySelectedId: id, selectedIds: [] });
    },

    removeBoundary: (id) =>
      commit((d) => {
        d.boundaries = (d.boundaries ?? []).filter((b) => b.id !== id);
        if (d.relations) d.relations = d.relations.filter((r) => r.from !== id && r.to !== id);
      }),

    updateBoundary: (id, patch) =>
      commit((d) => {
        const b = (d.boundaries ?? []).find((x) => x.id === id);
        if (b) Object.assign(b, patch);
      }),

    // ----- 関連線 (relations) -----
    // 選択中ノードがあればそれを起点(linkingFrom)にして開始。なければ "" で1クリック目=起点。
    startLinking: () => {
      const sel = get().selectedIds;
      const from = sel[sel.length - 1] ?? "";
      set({ linkingFrom: from, selectedIds: [], boundarySelectedId: null, relationSelectedId: null, summarySelectedId: null, calloutSelectedId: null, selectedCalloutIds: [] });
    },
    cancelLinking: () => set({ linkingFrom: null }),
    nodeClickedForLink: (id) => {
      const from = get().linkingFrom;
      if (from === null) return;
      if (!from) {
        set({ linkingFrom: id }); // first click = source
        return;
      }
      if (from === id) return; // ignore self
      const relId = createId();
      commit((d) => {
        d.relations = [...(d.relations ?? []), { id: relId, from, to: id, color: annotationColors(getTheme(d.theme)).relation }];
      });
      set({ linkingFrom: null, relationSelectedId: relId, selectedIds: [] });
    },
    removeRelation: (id) =>
      commit((d) => {
        d.relations = (d.relations ?? []).filter((r) => r.id !== id);
      }),
    updateRelation: (id, patch) =>
      commit((d) => {
        const r = (d.relations ?? []).find((x) => x.id === id);
        if (r) Object.assign(r, patch);
      }),

    // transient bend update while dragging the relation's control handle (no history spam)
    setRelationBendTransient: (id, dx, dy) => {
      const next = clone(get().doc);
      const r = (next.relations ?? []).find((x) => x.id === id);
      if (!r) return;
      r.bend = { dx, dy };
      set({ doc: next, dirty: true });
    },

    // transient endpoint move along a node border while dragging a relation endpoint handle
    setRelationAnchorTransient: (id, end, dx, dy) => {
      const next = clone(get().doc);
      const r = (next.relations ?? []).find((x) => x.id === id);
      if (!r) return;
      if (end === "from") r.fromAnchor = { dx, dy };
      else r.toAnchor = { dx, dy };
      set({ doc: next, dirty: true });
    },

    // ----- 要約 (summaries) -----
    addSummary: (nodeIds) => {
      if (!nodeIds.length) return;
      const id = createId();
      commit((d) => {
        d.summaries = [...(d.summaries ?? []), { id, nodeIds: [...nodeIds], color: annotationColors(getTheme(d.theme)).summary }];
      });
      set({ summarySelectedId: id, selectedIds: [] });
    },
    removeSummary: (id) =>
      commit((d) => {
        d.summaries = (d.summaries ?? []).filter((s) => s.id !== id);
        if (d.relations) d.relations = d.relations.filter((r) => r.from !== id && r.to !== id);
      }),
    updateSummary: (id, patch) =>
      commit((d) => {
        const s = (d.summaries ?? []).find((x) => x.id === id);
        if (s) Object.assign(s, patch);
      }),

    undo: () => {
      const { past, doc, future } = get();
      if (!past.length) return;
      const prev = past[past.length - 1];
      set({
        doc: prev,
        past: past.slice(0, -1),
        future: [doc, ...future].slice(0, 100),
        dirty: true,
        editingId: null,
      });
    },

    redo: () => {
      const { past, doc, future } = get();
      if (!future.length) return;
      const next = future[0];
      set({
        doc: next,
        future: future.slice(1),
        past: [...past, doc],
        dirty: true,
        editingId: null,
      });
    },

    markClean: () => set({ dirty: false }),
  };
});
