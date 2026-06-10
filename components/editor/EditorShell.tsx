"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Toolbar from "./Toolbar";
import MindMapCanvas from "./MindMapCanvas";
import StylePanel from "./StylePanel";
import { useMapStore } from "@/lib/store/mapStore";
import { getTheme } from "@/lib/editor/themes";
import { generateThumbnailDataUri } from "@/lib/editor/thumbnail";
import type { MindDoc } from "@/lib/editor/types";
import { createClient } from "@/lib/supabase/client";
import type { RealtimeChannel } from "@supabase/supabase-js";

const STORAGE_KEY = "mindmap:autosave";

// Save / Realtime tuning. Tuned so a typical editing session sends ~ < 1 request/sec.
const LOCAL_DEBOUNCE_MS = 700;
const CLOUD_DEBOUNCE_MS = 1500;
const VERSION_SNAPSHOT_INTERVAL_MS = 20 * 60 * 1000;
const LIVE_BROADCAST_DEBOUNCE_MS = 600; // co-editing live broadcast

interface Saved {
  title: string;
  doc: unknown;
}

interface LivePayload {
  senderId: string;
  doc: MindDoc;
  title: string;
}

// One per browser tab. Used to ignore echoes of our own broadcasts.
function makeSenderId() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

// Stable per-tab color/label derived from the senderId, so each collaborator gets a
// distinct, consistent focus indicator without any identity plumbing.
const FOCUS_COLORS = ["#ef4444", "#f59e0b", "#10b981", "#3b82f6", "#8b5cf6", "#ec4899", "#14b8a6", "#f97316"];
function focusColor(id: string) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return FOCUS_COLORS[h % FOCUS_COLORS.length];
}
function focusName(id: string) {
  return "👤 " + id.replace(/-/g, "").slice(0, 4);
}

// Other editors' live focus (which node each is selecting/editing). Driven by presence.
export interface RemoteFocus {
  id: string;
  nodeId: string;
  color: string;
  name: string;
}

// Other editors' live mouse cursor (content-space coords). Driven by broadcast.
export interface RemoteCursor {
  id: string;
  x: number;
  y: number;
  color: string;
  name: string;
}

interface EditorShellProps {
  // 公開リンク経由の編集モード。指定された場合は cloud map id をこの id 固定で扱い、
  // 保存先は /api/public/[token] (匿名 PUT) になる。
  publicEdit?: { token: string; mapId: string; initialTitle: string; initialDoc: MindDoc };
}

export default function EditorShell({ publicEdit }: EditorShellProps = {}) {
  // null = local (localStorage), string = cloud map id
  const [mapId, setMapId] = useState<string | null>(publicEdit?.mapId ?? null);
  // count of remote editors detected via presence (excluding self)
  const [presence, setPresence] = useState(0);
  // other editors' live focus (which node each is on), rendered on the canvas
  const [remoteFoci, setRemoteFoci] = useState<RemoteFocus[]>([]);
  // other editors' live mouse cursors (content coords), rendered on the canvas
  const [remoteCursors, setRemoteCursors] = useState<RemoteCursor[]>([]);
  // the live channel, exposed so the canvas can broadcast our cursor position
  const channelRef = useRef<RealtimeChannel | null>(null);
  // collapsible style sidebar
  const [panelOpen, setPanelOpen] = useState(true);
  // 初期ドキュメントの読み込みが完了するまで canvas を描画しない（初期マップのちらつき防止）
  const [ready, setReady] = useState(false);
  // ms timestamp of our last PUT; treat any postgres_changes within ~3s of that as our own echo.
  const lastSelfWriteAt = useRef<number>(0);
  // ms timestamp of our last version snapshot POST
  const lastVersionSnapshotAt = useRef<number>(0);
  // single in-flight save guard
  const saving = useRef(false);
  // unique id per tab for the live broadcast (so we don't apply our own echoes)
  const senderId = useRef<string>("");
  // true while we're applying a remote update — gates our broadcast subscriber so we don't
  // echo a peer's change back to them (which, with debounce, could ship a stale doc and
  // clobber their newer local edits). Cleared on a microtask after the store update flushes.
  const applyingRemote = useRef(false);

  // load once on mount: public-edit > cloud (?id=) > localStorage
  useEffect(() => {
    if (!senderId.current) senderId.current = makeSenderId();
    // ドキュメント確定後に canvas を出す（初期マップが一瞬見える現象を防ぐ）
    const markReady = () => setReady(true);
    if (publicEdit) {
      useMapStore.setState({ cloudMapId: publicEdit.mapId });
      useMapStore.getState().setDoc(publicEdit.initialDoc, true);
      useMapStore.setState({ title: publicEdit.initialTitle });
      useMapStore.getState().markClean();
      markReady();
      return;
    }
    const id = new URLSearchParams(window.location.search).get("id");
    if (id) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time init from URL
      setMapId(id);
      useMapStore.setState({ cloudMapId: id });
      fetch(`/api/maps/${id}`)
        .then((r) => (r.ok ? r.json() : Promise.reject(r)))
        .then(({ map }) => {
          if (map?.doc?.root) {
            useMapStore.getState().setDoc(map.doc, true);
            useMapStore.setState({ title: map.title });
            useMapStore.getState().markClean();
          }
        })
        .catch(() => {})
        .finally(markReady); // 取得成否に関わらず canvas を表示
      return;
    }
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const saved = raw ? (JSON.parse(raw) as Saved) : null;
      if (saved?.doc && (saved.doc as { root?: unknown }).root) {
        useMapStore.getState().setDoc(saved.doc as never, true);
        if (saved.title) useMapStore.setState({ title: saved.title });
        useMapStore.getState().markClean();
      }
    } catch {
      /* ignore corrupt autosave */
    }
    markReady();
  }, []);

  // debounced autosave + version snapshot
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | null = null;
    const debounce = mapId ? CLOUD_DEBOUNCE_MS : LOCAL_DEBOUNCE_MS;
    const unsub = useMapStore.subscribe((state) => {
      if (!state.dirty) return;
      if (t) clearTimeout(t);
      t = setTimeout(async () => {
        if (saving.current) return;
        saving.current = true;
        try {
          if (publicEdit) {
            let thumbnail_url = "";
            try { thumbnail_url = generateThumbnailDataUri(state.doc as MindDoc); } catch {}
            lastSelfWriteAt.current = Date.now();
            await fetch(`/api/public/${publicEdit.token}`, {
              method: "PUT",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ title: state.title, doc: state.doc, thumbnail_url }),
            });
          } else if (mapId) {
            let thumbnail_url = "";
            try { thumbnail_url = generateThumbnailDataUri(state.doc as MindDoc); } catch {}
            lastSelfWriteAt.current = Date.now();
            await fetch(`/api/maps/${mapId}`, {
              method: "PUT",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ title: state.title, doc: state.doc, thumbnail_url }),
            });
            if (Date.now() - lastVersionSnapshotAt.current >= VERSION_SNAPSHOT_INTERVAL_MS) {
              lastVersionSnapshotAt.current = Date.now();
              fetch(`/api/maps/${mapId}/versions`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ title: state.title, doc: state.doc }),
              }).catch(() => {});
            }
          } else {
            localStorage.setItem(STORAGE_KEY, JSON.stringify({ title: state.title, doc: state.doc }));
          }
          useMapStore.getState().markClean();
        } catch {
          /* network/storage error — stay dirty, retry on next change */
        } finally {
          saving.current = false;
        }
      }, debounce);
    });
    return () => {
      if (t) clearTimeout(t);
      unsub();
    };
  }, [mapId, publicEdit]);

  // Live concurrent editing via Supabase Realtime BROADCAST.
  //
  // Strategy:
  //  - Each tab joins channel `map:<id>:live`
  //  - On every doc change (debounced 600ms), broadcast { senderId, doc, title }
  //  - When we receive a broadcast with a different senderId, apply it to the store
  //    (last-write-wins on the whole doc — no CRDT merging)
  //  - Suppress the immediate next outbound broadcast so we don't echo back forever
  //  - Presence count is shown in the header to indicate "x people editing"
  //
  // Limitations:
  //  - Last-write-wins: if Alice and Bob edit at the same time, the later broadcast wins.
  //    For non-overlapping edits (different nodes) this is fine; for overlapping edits the
  //    earlier writer loses. Real CRDT (Yjs) is the proper fix and is intentionally out of
  //    scope here for v1 of the feature.
  //  - Supabase Realtime broadcast payload limit is ~256KB; a big map will fall back to the
  //    "saved → postgres_changes echo → reload banner" path automatically.
  useEffect(() => {
    if (!mapId) return;
    const supabase = createClient();
    const channel = supabase.channel(`map:${mapId}:live`, {
      config: { broadcast: { self: false }, presence: { key: senderId.current } },
    });
    channelRef.current = channel;

    channel
      .on("broadcast", { event: "cursor" }, ({ payload }) => {
        const p = payload as { senderId?: string; x?: number; y?: number; color?: string; name?: string; gone?: boolean };
        if (!p || p.senderId === senderId.current) return;
        setRemoteCursors((prev) => {
          const rest = prev.filter((c) => c.id !== p.senderId);
          if (p.gone || typeof p.x !== "number" || typeof p.y !== "number") return rest;
          return [...rest, { id: p.senderId!, x: p.x, y: p.y, color: p.color ?? "#888", name: p.name ?? "編集者" }];
        });
      })
      .on("broadcast", { event: "doc" }, ({ payload }) => {
        const p = payload as LivePayload;
        if (!p || p.senderId === senderId.current) return;
        // Apply the peer's doc+title in a SINGLE store update so our broadcast subscriber
        // fires at most once while applyingRemote is set — no echo back. Mark clean so our
        // autosave doesn't re-persist it (the originator already saved via their own path).
        // Preserve selectedIds/editingId so a remote update doesn't yank us out of an
        // in-progress text edit.
        applyingRemote.current = true;
        useMapStore.setState({ doc: p.doc, title: p.title, past: [], future: [], dirty: false });
        queueMicrotask(() => {
          applyingRemote.current = false;
        });
      })
      .on("presence", { event: "sync" }, () => {
        const state = channel.presenceState() as Record<
          string,
          Array<{ focusNodeId?: string | null; color?: string; name?: string }>
        >;
        const others = Object.entries(state).filter(([k]) => k !== senderId.current);
        setPresence(others.length);
        setRemoteFoci(
          others
            .map(([k, metas]) => {
              const m = metas[metas.length - 1] ?? {};
              return { id: k, nodeId: m.focusNodeId ?? null, color: m.color ?? "#888", name: m.name ?? "編集者" };
            })
            .filter((f): f is RemoteFocus => typeof f.nodeId === "string")
        );
        // drop cursors of peers who have left
        const present = new Set(others.map(([k]) => k));
        setRemoteCursors((prev) => prev.filter((c) => present.has(c.id)));
      })
      // postgres_changes still used as a *fallback* notification when broadcast was missed
      // (page just opened, payload too large, etc.). Shows nothing if broadcast already
      // delivered the change.
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "mindmaps", filter: `id=eq.${mapId}` },
        () => {
          if (Date.now() - lastSelfWriteAt.current < 3000) return;
          // we don't show a banner anymore — broadcast handles the live sync.
        }
      )
      .subscribe(async (status) => {
        if (status === "SUBSCRIBED") {
          await channel.track(buildPresence());
        }
      });

    // current focus = the node we're editing, else the last-selected node
    const focusNodeId = () => {
      const st = useMapStore.getState();
      return st.editingId ?? st.selectedIds[st.selectedIds.length - 1] ?? null;
    };
    const buildPresence = () => ({
      at: Date.now(),
      focusNodeId: focusNodeId(),
      color: focusColor(senderId.current),
      name: focusName(senderId.current),
    });

    // broadcast our own changes on every store update (debounced)
    let bt: ReturnType<typeof setTimeout> | null = null;
    let lastFocus: string | null | undefined;
    const unsub = useMapStore.subscribe((state) => {
      // re-publish presence when our focus (selected/editing node) changes — cheap, immediate
      const f = state.editingId ?? state.selectedIds[state.selectedIds.length - 1] ?? null;
      if (f !== lastFocus) {
        lastFocus = f;
        channel.track(buildPresence()).catch(() => {});
      }
      if (applyingRemote.current) return; // don't echo a remote-applied change back to peers
      if (bt) clearTimeout(bt);
      bt = setTimeout(() => {
        channel.send({
          type: "broadcast",
          event: "doc",
          payload: { senderId: senderId.current, doc: state.doc, title: state.title } satisfies LivePayload,
        }).catch(() => {});
      }, LIVE_BROADCAST_DEBOUNCE_MS);
    });

    return () => {
      if (bt) clearTimeout(bt);
      unsub();
      channelRef.current = null;
      supabase.removeChannel(channel);
    };
  }, [mapId]);

  // broadcast our mouse cursor (content coords) to peers; pass null to hide it (pointer left)
  const sendCursor = useCallback((pt: { x: number; y: number } | null) => {
    const ch = channelRef.current;
    if (!ch) return;
    ch.send({
      type: "broadcast",
      event: "cursor",
      payload: pt
        ? { senderId: senderId.current, x: pt.x, y: pt.y, color: focusColor(senderId.current), name: focusName(senderId.current) }
        : { senderId: senderId.current, gone: true },
    }).catch(() => {});
  }, []);

  const theme = getTheme(useMapStore((s) => s.doc).theme);
  return (
    <div
      className="flex h-screen w-screen flex-col overflow-hidden"
      style={{ background: theme.canvasBackground }}
    >
      <div className="shrink-0 bg-white">
        <Toolbar presenceCount={presence} />
      </div>
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <div className="min-w-0 flex-1 overflow-hidden">
          {ready ? (
            <MindMapCanvas remoteFoci={remoteFoci} remoteCursors={remoteCursors} onCursorMove={sendCursor} />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-gray-400">
              <div className="flex flex-col items-center gap-3">
                <svg className="h-6 w-6 animate-spin" viewBox="0 0 24 24" fill="none">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                </svg>
                <span className="text-sm">読み込み中…</span>
              </div>
            </div>
          )}
        </div>
        {/* collapsible style sidebar: a toggle tab stays pinned to the panel's left edge */}
        <div className="relative flex shrink-0 bg-white">
          <button
            onClick={() => setPanelOpen((v) => !v)}
            className="absolute left-0 top-3 z-40 -translate-x-full rounded-l-md border border-r-0 border-black/10 bg-white px-1 py-3 text-gray-500 shadow-sm hover:bg-gray-50"
            title={panelOpen ? "サイドバーを閉じる" : "サイドバーを開く"}
            aria-label={panelOpen ? "サイドバーを閉じる" : "サイドバーを開く"}
          >
            {panelOpen ? "›" : "‹"}
          </button>
          {panelOpen && <StylePanel />}
        </div>
      </div>
    </div>
  );
}
