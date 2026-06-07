import { create } from "zustand";
import type { MindDoc, MindNode, NodeStyle, MindTheme, LayoutType, Callout, TextRun } from "@/lib/editor/types";
import { createNode, createEmptyDoc, createId, docRoots } from "@/lib/editor/types";
import { getRuns, remapRuns, applyStyle } from "@/lib/editor/runs";

// runs を node に反映（プレーンに戻ったら runs を削除して後方互換に保つ）
function setRuns(node: MindNode, runs: TextRun[] | undefined) {
  if (runs && runs.some((r) => r.bold || r.italic || r.underline || r.strike || r.color)) node.runs = runs;
  else delete node.runs;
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

// true if `id` is `node` itself or somewhere in its subtree
function contains(node: MindNode, id: string): boolean {
  if (node.id === id) return true;
  return node.children.some((c) => contains(c, id));
}

function clone(doc: MindDoc): MindDoc {
  return structuredClone(doc);
}

const BOUNDARY_COLORS = ["#6366f1", "#16a34a", "#ea580c", "#db2777", "#0891b2", "#9333ea"];

interface MapState {
  doc: MindDoc;
  title: string;
  cloudMapId: string | null; // when set, this map is backed by /api/maps/[id]; null = local
  selectedIds: string[];
  boundarySelectedId: string | null;
  relationSelectedId: string | null;
  summarySelectedId: string | null;
  calloutSelectedId: string | null;
  linkingFrom: string | null; // active 関連線 source while drawing a relation; "" = waiting for source
  editingId: string | null;
  editingSel: { start: number; end: number } | null; // 編集中 textarea の選択範囲（部分スタイル用）
  past: MindDoc[];
  future: MindDoc[];
  dirty: boolean;

  setEditingSel: (sel: { start: number; end: number } | null) => void;
  setTitle: (title: string) => void;
  setDoc: (doc: MindDoc, markClean?: boolean) => void;
  select: (id: string | null, additive?: boolean) => void;
  setSelection: (ids: string[]) => void;
  selectBoundary: (id: string | null) => void;
  startEditing: (id: string | null) => void;
  setText: (id: string, text: string) => void;
  setTextTransient: (id: string, text: string) => void;
  applyRunStyle: (id: string, start: number, end: number, patch: Partial<Omit<TextRun, "text">>) => void;
  setRichTransient: (id: string, text: string, runs: TextRun[]) => void; // 編集中(履歴なし)
  commitRich: (id: string, text: string, runs: TextRun[]) => void;       // 確定(履歴あり)
  addChild: (parentId: string) => void;
  addSibling: (id: string) => void;
  pasteLines: (id: string, lines: string[]) => void;
  deleteNode: (id: string) => void;
  addFloating: () => void;
  // 吹き出し (独立オブジェクト — ノードツリーには属さない)
  addCallout: (at?: { x: number; y: number }) => void;
  selectCallout: (id: string | null) => void;
  updateCallout: (id: string, patch: Partial<Callout>) => void;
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
  setNodeImage: (id: string, image: { src: string; w: number; h: number } | undefined) => void;
  setNodeUrl: (id: string, url: string | undefined) => void;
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
    title: "無題のマインドマップ",
    cloudMapId: null,
    selectedIds: [],
    boundarySelectedId: null,
    relationSelectedId: null,
    summarySelectedId: null,
    calloutSelectedId: null,
    linkingFrom: null,
    editingId: null,
    editingSel: null,
    past: [],
    future: [],
    dirty: false,

    setEditingSel: (sel) => set({ editingSel: sel }),
    setTitle: (title) => set({ title, dirty: true }),
    setDoc: (doc, markClean = true) =>
      set({ doc, past: [], future: [], selectedIds: [], boundarySelectedId: null, relationSelectedId: null, summarySelectedId: null, calloutSelectedId: null, editingId: null, dirty: !markClean }),

    select: (id, additive = false) => {
      const clear = { boundarySelectedId: null, relationSelectedId: null, summarySelectedId: null, calloutSelectedId: null, editingId: null };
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
    setSelection: (ids) => set({ selectedIds: ids, boundarySelectedId: null, relationSelectedId: null, summarySelectedId: null, calloutSelectedId: null, editingId: null }),
    selectBoundary: (id) => set({ boundarySelectedId: id, selectedIds: [], relationSelectedId: null, summarySelectedId: null, calloutSelectedId: null, editingId: null }),
    selectRelation: (id) => set({ relationSelectedId: id, selectedIds: [], boundarySelectedId: null, summarySelectedId: null, calloutSelectedId: null, editingId: null }),
    selectSummary: (id) => set({ summarySelectedId: id, selectedIds: [], boundarySelectedId: null, relationSelectedId: null, calloutSelectedId: null, editingId: null }),
    startEditing: (id) => set({ editingId: id, editingSel: null, selectedIds: id ? [id] : [], boundarySelectedId: null, relationSelectedId: null, summarySelectedId: null, calloutSelectedId: null }),

    setText: (id, text) =>
      commit((d) => {
        const f = findIn(d, id);
        if (!f) return;
        setRuns(f.node, remapRuns(getRuns(f.node), f.node.text, text));
        f.node.text = text;
      }),

    // 編集中のキー入力ごとに layout / ノードサイズを追従させたい時に使う。
    // history を汚さないため Undo で1キーずつ戻されない。最終確定時に setText を1回呼ぶ。
    setTextTransient: (id: string, text: string) => {
      const next = clone(get().doc);
      const f = findIn(next, id);
      if (!f) return;
      setRuns(f.node, remapRuns(getRuns(f.node), f.node.text, text));
      f.node.text = text;
      set({ doc: next, dirty: true });
    },

    // contentEditable から来た text+runs を履歴なしで反映（入力中）
    setRichTransient: (id, text, runs) => {
      const next = clone(get().doc);
      const f = findIn(next, id);
      if (!f) return;
      f.node.text = text;
      setRuns(f.node, runs);
      set({ doc: next, dirty: true });
    },

    // 確定（履歴あり）
    commitRich: (id, text, runs) =>
      commit((d) => {
        const f = findIn(d, id);
        if (!f) return;
        f.node.text = text;
        setRuns(f.node, runs);
      }),

    // 文字範囲 [start,end) に部分スタイルを適用（リッチテキスト）
    applyRunStyle: (id, start, end, patch) => {
      commit((d) => {
        const f = findIn(d, id);
        if (!f) return;
        setRuns(f.node, applyStyle(f.node, start, end, patch));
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
      if (newId) set({ editingId: null }); // 追加したノードは選択状態にする(編集モードにしない)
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
      if (newId) set({ editingId: null }); // 追加したノードは選択状態にする(編集モードにしない)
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
        if (f.parent) {
          const idx = f.parent.children.findIndex((c) => c.id === id);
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
          d.relations = d.relations.filter((r) => alive(r.from) && alive(r.to));
        }
        return f.parent ? f.parent.id : undefined;
      }),

    addFloating: () => {
      const node = createNode("フローティングトピック");
      const count = get().doc.floating?.length ?? 0;
      // stagger initial position so new floating topics don't stack exactly
      node.offset = { dx: -260, dy: 200 + count * 140 };
      commit((d) => {
        d.floating = [...(d.floating ?? []), node];
      });
      set({ editingId: node.id, selectedIds: [node.id] });
    },

    // 吹き出し: free annotation, NOT part of the node tree. Tail tip is independent so the
    // user can point it anywhere (PowerPoint-style).
    addCallout: (at) => {
      const id = createId();
      const count = get().doc.callouts?.length ?? 0;
      const x = at?.x ?? 220 + count * 30;
      const y = at?.y ?? -200 + count * 40;
      const callout: Callout = {
        id, text: "吹き出し",
        x, y, w: 180, h: 64,
        tipX: x - 60, tipY: y + 110, // default tail points to the lower-left
        background: "#fef9c3", color: "#a16207",
      };
      commit((d) => {
        d.callouts = [...(d.callouts ?? []), callout];
      });
      set({ calloutSelectedId: id, selectedIds: [], boundarySelectedId: null, relationSelectedId: null, summarySelectedId: null, editingId: null });
    },

    selectCallout: (id) => set({ calloutSelectedId: id, selectedIds: [], boundarySelectedId: null, relationSelectedId: null, summarySelectedId: null, editingId: null }),

    updateCallout: (id, patch) =>
      commit((d) => {
        const c = (d.callouts ?? []).find((x) => x.id === id);
        if (c) Object.assign(c, patch);
      }),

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
        if (f) delete f.node.style;
      }),

    setIcon: (id, icon) =>
      commit((d) => {
        const f = findIn(d, id);
        if (f) f.node.icon = icon;
      }),

    // アイコンをテキストの先頭に挿入する（全レイアウト共通: node.text を変更するだけ）。
    prependIcon: (id, icon) =>
      commit((d) => {
        const f = findIn(d, id);
        if (!f) return;
        const cur = f.node.text ?? "";
        const next = cur.startsWith(icon) ? cur : icon + cur;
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

    setNodeUrl: (id, url) =>
      commit((d) => {
        const f = findIn(d, id);
        if (!f) return;
        const trimmed = url?.trim();
        if (trimmed) f.node.url = trimmed;
        else delete f.node.url;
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
        const count = d.boundaries?.length ?? 0;
        const boundary = {
          id,
          nodeIds: [...nodeIds],
          color: BOUNDARY_COLORS[count % BOUNDARY_COLORS.length],
        };
        d.boundaries = [...(d.boundaries ?? []), boundary];
      });
      set({ boundarySelectedId: id, selectedIds: [] });
    },

    removeBoundary: (id) =>
      commit((d) => {
        d.boundaries = (d.boundaries ?? []).filter((b) => b.id !== id);
      }),

    updateBoundary: (id, patch) =>
      commit((d) => {
        const b = (d.boundaries ?? []).find((x) => x.id === id);
        if (b) Object.assign(b, patch);
      }),

    // ----- 関連線 (relations) -----
    startLinking: () => set({ linkingFrom: "", selectedIds: [], boundarySelectedId: null, relationSelectedId: null, summarySelectedId: null, calloutSelectedId: null }),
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
        const count = d.relations?.length ?? 0;
        d.relations = [...(d.relations ?? []), { id: relId, from, to: id, color: BOUNDARY_COLORS[count % BOUNDARY_COLORS.length] }];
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
        d.summaries = [...(d.summaries ?? []), { id, nodeIds: [...nodeIds], color: "#7c3aed" }];
      });
      set({ summarySelectedId: id, selectedIds: [] });
    },
    removeSummary: (id) =>
      commit((d) => {
        d.summaries = (d.summaries ?? []).filter((s) => s.id !== id);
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
