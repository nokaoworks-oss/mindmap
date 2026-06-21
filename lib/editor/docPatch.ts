// 共同編集の「差分（部分）同期」。doc 全体ではなく変更されたノード/オブジェクトだけを送受信し、
// 別箇所の同時編集が互いを上書きして消える問題を防ぐ。完全マージ(CRDT)ではないため、定期的な
// 全体リコンサイル（idle 時の whole-doc 適用）を保険として併用する前提。
import type {
  MindDoc,
  MindNode,
  Callout,
  Boundary,
  Summary,
  Relation,
  LayoutType,
  MindTheme,
} from "./types";

const MAIN_ROOT = "__root__"; // メインルートの親センチネル
const FLOATING = "__floating__"; // フローティングトピックの親センチネル

type NodeFields = Omit<MindNode, "children">;
interface NodeRef {
  id: string;
  fields: NodeFields;
  parent: string; // 親ノード id / MAIN_ROOT / FLOATING
  index: number; // 兄弟内での位置
}

export interface DocPatch {
  nodes?: NodeRef[]; // 追加/更新（フィールド＋配置）
  delNodes?: string[];
  callouts?: Callout[];
  delCallouts?: string[];
  boundaries?: Boundary[];
  delBoundaries?: string[];
  summaries?: Summary[];
  delSummaries?: string[];
  relations?: Relation[];
  delRelations?: string[];
  meta?: { theme?: MindTheme; layout?: LayoutType; fontFamily?: string };
}

function flatten(doc: MindDoc): Map<string, NodeRef> {
  const m = new Map<string, NodeRef>();
  const walk = (node: MindNode, parent: string, index: number) => {
    const { children, ...fields } = node;
    m.set(node.id, { id: node.id, fields, parent, index });
    children.forEach((c, i) => walk(c, node.id, i));
  };
  walk(doc.root, MAIN_ROOT, 0);
  (doc.floating ?? []).forEach((r, i) => walk(r, FLOATING, i));
  return m;
}

const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function diffArr<T extends { id: string }>(
  prev: T[] | undefined,
  cur: T[] | undefined,
): { ups: T[]; dels: string[] } {
  const p = new Map((prev ?? []).map((x) => [x.id, x]));
  const ups: T[] = [];
  for (const obj of cur ?? []) {
    const old = p.get(obj.id);
    if (!old || !eq(old, obj)) ups.push(obj);
  }
  const c = new Set((cur ?? []).map((x) => x.id));
  const dels: string[] = [];
  for (const id of p.keys()) if (!c.has(id)) dels.push(id);
  return { ups, dels };
}

// prev → cur の差分。変更が無ければ null。
export function diffDoc(prev: MindDoc, cur: MindDoc): DocPatch | null {
  const patch: DocPatch = {};

  const pa = flatten(prev);
  const cb = flatten(cur);
  const nodes: NodeRef[] = [];
  for (const [id, ref] of cb) {
    const old = pa.get(id);
    if (!old || old.parent !== ref.parent || old.index !== ref.index || !eq(old.fields, ref.fields)) {
      nodes.push(ref);
    }
  }
  const delNodes: string[] = [];
  for (const id of pa.keys()) if (!cb.has(id)) delNodes.push(id);
  if (nodes.length) patch.nodes = nodes;
  if (delNodes.length) patch.delNodes = delNodes;

  const c = diffArr(prev.callouts, cur.callouts);
  if (c.ups.length) patch.callouts = c.ups;
  if (c.dels.length) patch.delCallouts = c.dels;
  const b = diffArr(prev.boundaries, cur.boundaries);
  if (b.ups.length) patch.boundaries = b.ups;
  if (b.dels.length) patch.delBoundaries = b.dels;
  const s = diffArr(prev.summaries, cur.summaries);
  if (s.ups.length) patch.summaries = s.ups;
  if (s.dels.length) patch.delSummaries = s.dels;
  const r = diffArr(prev.relations, cur.relations);
  if (r.ups.length) patch.relations = r.ups;
  if (r.dels.length) patch.delRelations = r.dels;

  const meta: NonNullable<DocPatch["meta"]> = {};
  if (!eq(prev.theme, cur.theme)) meta.theme = cur.theme;
  if (prev.layout !== cur.layout) meta.layout = cur.layout;
  if (prev.fontFamily !== cur.fontFamily) meta.fontFamily = cur.fontFamily;
  if (Object.keys(meta).length) patch.meta = meta;

  return Object.keys(patch).length ? patch : null;
}

function applyArr<T extends { id: string }>(
  arr: T[] | undefined,
  ups: T[] | undefined,
  dels: string[] | undefined,
): T[] | undefined {
  let out = arr ? [...arr] : [];
  for (const o of ups ?? []) {
    const i = out.findIndex((x) => x.id === o.id);
    if (i >= 0) out[i] = o;
    else out.push(o);
  }
  if (dels?.length) out = out.filter((x) => !dels.includes(x.id));
  return out.length ? out : arr === undefined ? undefined : out;
}

// patch を doc に適用した新しい doc を返す。preserveEditId が指定された場合、そのノードの
// text/runs はローカル値を保持（入力中の文字が上書きで消えない）。
export function applyDocPatch(doc: MindDoc, patch: DocPatch, preserveEditId?: string): MindDoc {
  const d = structuredClone(doc);

  const index = new Map<string, MindNode>();
  const reg = (n: MindNode) => {
    index.set(n.id, n);
    n.children.forEach(reg);
  };
  reg(d.root);
  (d.floating ?? []).forEach(reg);

  // 1) フィールドの追加/更新（無ければ children 空で生成）
  for (const ref of patch.nodes ?? []) {
    const exist = index.get(ref.id);
    if (!exist) {
      index.set(ref.id, { ...ref.fields, children: [] });
    } else {
      const children = exist.children;
      const keepText = preserveEditId === ref.id;
      const prevText = exist.text;
      const prevRuns = exist.runs;
      // children 以外を置換（古いフィールドを消してから上書き）
      const rec = exist as unknown as Record<string, unknown>;
      for (const k of Object.keys(rec)) {
        if (k !== "children") delete rec[k];
      }
      Object.assign(exist, ref.fields);
      exist.children = children;
      if (keepText) {
        exist.text = prevText;
        if (prevRuns) exist.runs = prevRuns;
        else delete exist.runs;
      }
    }
  }

  const detach = (id: string) => {
    for (const n of index.values()) {
      const i = n.children.findIndex((c) => c.id === id);
      if (i >= 0) {
        n.children.splice(i, 1);
        return;
      }
    }
    const fi = (d.floating ?? []).findIndex((r) => r.id === id);
    if (fi >= 0) d.floating!.splice(fi, 1);
  };

  // 2) 配置（patch.nodes は親→子の順なので、親が先に存在する）
  for (const ref of patch.nodes ?? []) {
    if (ref.parent === MAIN_ROOT) continue; // メインルートは移動しない
    const n = index.get(ref.id)!;
    detach(ref.id);
    if (ref.parent === FLOATING) {
      d.floating = d.floating ?? [];
      d.floating.splice(Math.min(ref.index, d.floating.length), 0, n);
    } else {
      const parent = index.get(ref.parent);
      if (parent) parent.children.splice(Math.min(ref.index, parent.children.length), 0, n);
      else {
        // 親未受信などで見つからない場合は欠落させずフローティングへ退避
        d.floating = d.floating ?? [];
        d.floating.push(n);
      }
    }
  }

  // 3) 削除
  for (const id of patch.delNodes ?? []) {
    if (id === d.root.id) continue; // ルートは消さない
    detach(id);
    index.delete(id);
  }

  d.callouts = applyArr(d.callouts, patch.callouts, patch.delCallouts);
  d.boundaries = applyArr(d.boundaries, patch.boundaries, patch.delBoundaries);
  d.summaries = applyArr(d.summaries, patch.summaries, patch.delSummaries);
  d.relations = applyArr(d.relations, patch.relations, patch.delRelations);

  if (patch.meta) {
    if ("theme" in patch.meta) d.theme = patch.meta.theme;
    if ("layout" in patch.meta) d.layout = patch.meta.layout;
    if ("fontFamily" in patch.meta) d.fontFamily = patch.meta.fontFamily;
  }

  return d;
}
