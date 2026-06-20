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

// Save / Realtime tuning. Supabase Realtime / Cloudflare の無料枠を守るための抑制値。
const LOCAL_DEBOUNCE_MS = 700;
const CLOUD_DEBOUNCE_MS = 5000; // DB 永続化（Cloudflare 経由）。5秒デバウンス
const VERSION_SNAPSHOT_INTERVAL_MS = 20 * 60 * 1000;
const LIVE_BROADCAST_DEBOUNCE_MS = 600; // co-editing live broadcast
// アイドル時は Realtime 接続を切断して同時接続枠/メッセージを消費しない。
// 操作（ポインタ/キー/編集）があれば即時に再接続する。
const IDLE_DISCONNECT_MS = 10 * 60 * 1000; // 前面タブ: 10分無操作で切断
const HIDDEN_DISCONNECT_MS = 2 * 60 * 1000; // 非表示タブ: 2分で切断
const IDLE_CHECK_INTERVAL_MS = 30 * 1000;
// 1マップの同時編集人数の上限（超過分はリアルタイム同期なしで編集継続）。今後調整可。
const MAX_LIVE_EDITORS = 100;
// 同一ブラウザで同時に開けるエディタタブ数の上限。
const MAX_EDITOR_TABS = 3;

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

// 共同編集者がフォーカス中のオブジェクト種別。
// マウスカーソル座標の常時送信(~20回/秒)は Realtime メッセージを大量消費するため廃止し、
// 「どのオブジェクトを操作しているか」だけを presence（フォーカス変更時のみ送信）で共有する。
export type FocusKind = "node" | "callout" | "boundary" | "relation" | "summary";

// Other editors' live focus (which object each is selecting/editing). Driven by presence.
export interface RemoteFocus {
  id: string;
  objectId: string;
  kind: FocusKind;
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
  // other editors' live focus (which object each is on), rendered on the canvas
  const [remoteFoci, setRemoteFoci] = useState<RemoteFocus[]>([]);
  const channelRef = useRef<RealtimeChannel | null>(null);
  // Realtime 接続の稼働状態。アイドルで false（切断）、操作で true（再接続）。
  const [live, setLive] = useState(true);
  const liveRef = useRef(true);
  const lastActivityAt = useRef(0); // 初期化はアイドル検知 effect 内で行う
  // 同時編集が MAX_LIVE_EDITORS を超えていた場合 true（このセッション中は同期なしで編集）
  const [liveFull, setLiveFull] = useState(false);
  // 同一ブラウザのエディタタブ数が MAX_EDITOR_TABS を超えた場合 true（編集ブロック）
  const [tabBlocked, setTabBlocked] = useState(false);
  // 現在の他編集者数。0 のときは broadcast / presence 再送信を止めて無駄な送信を抑える。
  const othersCount = useRef(0);
  // collapsible style sidebar
  const [panelOpen, setPanelOpen] = useState(true);
  // Ctrl+S での明示保存後に一瞬表示する「保存しました」トースト
  const [savedFlash, setSavedFlash] = useState(false);
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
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
  // ログイン済みユーザーの共同編集ラベル。未ログインなら null のままで focusName(senderId) に
  // フォールバックする（＝現状の「👤 ランダム4桁」表示）。
  const myNameRef = useRef<string | null>(null);
  // presence ペイロード生成関数への参照（名前が後から解決したとき再 track するため）。
  const buildPresenceRef = useRef<(() => unknown) | null>(null);
  // true while we're applying a remote update — gates our broadcast subscriber so we don't
  // echo a peer's change back to them (which, with debounce, could ship a stale doc and
  // clobber their newer local edits). Cleared on a microtask after the store update flushes.
  const applyingRemote = useRef(false);

  // ログイン済みの閲覧者なら、共同編集ラベルを「👤 表示名」にする（未ログインは現状維持）。
  // 名前の解決後に既に他編集者がいれば presence を再送して相手側の表示を更新する。
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (cancelled || !user) return;
      const { data: profile } = await supabase
        .from("profiles").select("display_name").eq("id", user.id).maybeSingle();
      if (cancelled) return;
      const name = profile?.display_name?.trim() || (user.email ? user.email.split("@")[0] : "");
      if (!name) return;
      myNameRef.current = "👤 " + name;
      if (othersCount.current > 0) channelRef.current?.track(buildPresenceRef.current?.() ?? {}).catch(() => {});
    })();
    return () => { cancelled = true; };
  }, []);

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

  // 現在のドキュメントを保存先（公開リンク / クラウド / localStorage）へ永続化する。
  // 自動保存（デバウンス後）と Ctrl+S の明示保存の両方から呼ぶ共通処理。
  // saving.current ガードを共有して二重書き込みを防ぐ。成否を返す。
  const saveNow = useCallback(async (): Promise<boolean> => {
    if (saving.current) return false;
    saving.current = true;
    const state = useMapStore.getState();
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
      return true;
    } catch {
      /* network/storage error — stay dirty, retry on next change */
      return false;
    } finally {
      saving.current = false;
    }
  }, [mapId, publicEdit]);

  // debounced autosave + version snapshot
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | null = null;
    const debounce = mapId ? CLOUD_DEBOUNCE_MS : LOCAL_DEBOUNCE_MS;
    const unsub = useMapStore.subscribe((state) => {
      if (!state.dirty) return;
      if (t) clearTimeout(t);
      t = setTimeout(() => { void saveNow(); }, debounce);
    });
    return () => {
      if (t) clearTimeout(t);
      unsub();
    };
  }, [mapId, saveNow]);

  // Ctrl+S / Cmd+S での明示保存。
  // RichEditor が keydown を stopPropagation するため capture フェーズで拾う
  // （テキスト編集中でも効く＋ブラウザの「ページを保存」ダイアログを抑止）。
  // 変更がない場合はネットワーク書き込みをスキップし、トーストだけ出す（無料枠配慮）。
  useEffect(() => {
    const showSaved = () => {
      setSavedFlash(true);
      if (flashTimer.current) clearTimeout(flashTimer.current);
      flashTimer.current = setTimeout(() => setSavedFlash(false), 1500);
    };
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== "s") return;
      e.preventDefault();
      if (!useMapStore.getState().dirty) { showSaved(); return; }
      void saveNow().then((ok) => { if (ok) showSaved(); });
    };
    window.addEventListener("keydown", onKey, { capture: true });
    return () => {
      window.removeEventListener("keydown", onKey, { capture: true });
      if (flashTimer.current) clearTimeout(flashTimer.current);
    };
  }, [saveNow]);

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
    if (!mapId || !live || tabBlocked || liveFull) return;
    const supabase = createClient();
    const channel = supabase.channel(`map:${mapId}:live`, {
      config: { broadcast: { self: false }, presence: { key: senderId.current } },
    });
    channelRef.current = channel;

    channel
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
          Array<{ focusId?: string | null; focusKind?: FocusKind; color?: string; name?: string }>
        >;
        const others = Object.entries(state).filter(([k]) => k !== senderId.current);
        // 上限超過: このタブはリアルタイム同期から退出（編集自体は autosave 経由で継続可能）
        if (others.length >= MAX_LIVE_EDITORS) {
          setLiveFull(true);
          return;
        }
        const wasAlone = othersCount.current === 0;
        othersCount.current = others.length;
        setPresence(others.length);
        // 孤立中はフォーカス再送信を止めているので、誰かが入室したら現状を一度送る
        if (wasAlone && others.length > 0) {
          channel.track(buildPresence()).catch(() => {});
        }
        setRemoteFoci(
          others
            .map(([k, metas]) => {
              const m = metas[metas.length - 1] ?? {};
              return {
                id: k,
                objectId: m.focusId ?? null,
                kind: (m.focusKind ?? "node") as FocusKind,
                color: m.color ?? "#888",
                name: m.name ?? "編集者",
              };
            })
            .filter((f): f is RemoteFocus => typeof f.objectId === "string")
        );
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

    // current focus = the object being edited/selected (node / callout / boundary / relation / summary)
    const focusTarget = (): { id: string; kind: FocusKind } | null => {
      const st = useMapStore.getState();
      if (st.editingId) {
        return { id: st.editingId, kind: st.calloutSelectedId === st.editingId ? "callout" : "node" };
      }
      const nodeId = st.selectedIds[st.selectedIds.length - 1];
      if (nodeId) return { id: nodeId, kind: "node" };
      if (st.calloutSelectedId) return { id: st.calloutSelectedId, kind: "callout" };
      if (st.boundarySelectedId) return { id: st.boundarySelectedId, kind: "boundary" };
      if (st.relationSelectedId) return { id: st.relationSelectedId, kind: "relation" };
      if (st.summarySelectedId) return { id: st.summarySelectedId, kind: "summary" };
      return null;
    };
    const buildPresence = () => {
      const f = focusTarget();
      return {
        at: Date.now(),
        focusId: f?.id ?? null,
        focusKind: f?.kind ?? "node",
        color: focusColor(senderId.current),
        name: myNameRef.current ?? focusName(senderId.current),
      };
    };
    buildPresenceRef.current = buildPresence;

    // broadcast our own changes on every store update (debounced)
    let bt: ReturnType<typeof setTimeout> | null = null;
    let lastFocus: string | null | undefined;
    const unsub = useMapStore.subscribe((state) => {
      // re-publish presence when our focus changes — but only when someone is watching
      const ft = focusTarget();
      const f = ft ? `${ft.kind}:${ft.id}` : null;
      if (f !== lastFocus) {
        lastFocus = f;
        if (othersCount.current > 0) channel.track(buildPresence()).catch(() => {});
      }
      if (applyingRemote.current) return; // don't echo a remote-applied change back to peers
      if (othersCount.current === 0) return; // 誰もいなければ broadcast しない（メッセージ節約）
      if (bt) clearTimeout(bt);
      bt = setTimeout(() => {
        if (othersCount.current === 0) return;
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
      othersCount.current = 0;
      setPresence(0);
      setRemoteFoci([]);
      supabase.removeChannel(channel);
    };
  }, [mapId, live, tabBlocked, liveFull]);

  // アイドル検知: 一定時間操作がなければ Realtime を切断し、次の操作で再接続する。
  // 非表示タブは短いしきい値で切断（開きっぱなしのタブが接続枠を占有し続けないように）。
  useEffect(() => {
    if (!mapId) return;
    lastActivityAt.current = Date.now();
    const touch = () => {
      lastActivityAt.current = Date.now();
      if (!liveRef.current) {
        liveRef.current = true;
        setLive(true);
      }
    };
    window.addEventListener("pointerdown", touch);
    window.addEventListener("pointermove", touch);
    window.addEventListener("keydown", touch);
    window.addEventListener("wheel", touch, { passive: true });
    document.addEventListener("visibilitychange", touch);
    const timer = setInterval(() => {
      const limit = document.hidden ? HIDDEN_DISCONNECT_MS : IDLE_DISCONNECT_MS;
      if (liveRef.current && Date.now() - lastActivityAt.current > limit) {
        liveRef.current = false;
        setLive(false);
      }
    }, IDLE_CHECK_INTERVAL_MS);
    return () => {
      window.removeEventListener("pointerdown", touch);
      window.removeEventListener("pointermove", touch);
      window.removeEventListener("keydown", touch);
      window.removeEventListener("wheel", touch);
      document.removeEventListener("visibilitychange", touch);
      clearInterval(timer);
    };
  }, [mapId]);

  // 同一ブラウザのエディタタブ数制限（BroadcastChannel でタブ間に問い合わせ）。
  // 同一アカウントの別デバイスまでは検知しない（コスト暴走の主因である多タブを抑止する目的）。
  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const bc = new BroadcastChannel("mindmap:editor-tabs");
    const peers = new Set<string>();
    const myId = senderId.current || makeSenderId();
    bc.onmessage = (e: MessageEvent<{ type: string; id: string }>) => {
      const m = e.data;
      if (!m || m.id === myId) return;
      if (m.type === "hello") bc.postMessage({ type: "alive", id: myId });
      if (m.type === "alive" || m.type === "hello") peers.add(m.id);
    };
    bc.postMessage({ type: "hello", id: myId });
    const t = setTimeout(() => {
      if (peers.size >= MAX_EDITOR_TABS) setTabBlocked(true);
    }, 400);
    return () => {
      clearTimeout(t);
      bc.close();
    };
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
            <MindMapCanvas remoteFoci={remoteFoci} />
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

      {/* Ctrl+S 明示保存のフィードバック */}
      {savedFlash && (
        <div className="pointer-events-none fixed bottom-3 left-1/2 z-50 -translate-x-1/2 rounded-full bg-gray-900/90 px-4 py-1.5 text-xs font-medium text-white shadow">
          保存しました
        </div>
      )}

      {/* 同時編集の上限超過: リアルタイム同期なしで編集継続中であることを通知 */}
      {liveFull && (
        <div className="pointer-events-none fixed bottom-3 left-1/2 z-50 -translate-x-1/2 rounded-full bg-amber-50 px-4 py-1.5 text-xs font-medium text-amber-700 shadow ring-1 ring-amber-200">
          同時編集が満員（{MAX_LIVE_EDITORS}人）のため、リアルタイム同期なしで編集しています。保存は通常どおり行われます。
        </div>
      )}

      {/* 同一ブラウザのタブ数上限: 編集をブロック */}
      {tabBlocked && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="w-[420px] rounded-xl bg-white p-6 text-center shadow-xl">
            <h2 className="mb-2 text-lg font-bold">タブを開きすぎています</h2>
            <p className="mb-4 text-sm text-gray-600">
              エディタを同時に開けるのは {MAX_EDITOR_TABS} タブまでです。<br />
              他のタブを閉じてから、このページを再読み込みしてください。
            </p>
            <button
              onClick={() => window.location.reload()}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
            >
              再読み込み
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
