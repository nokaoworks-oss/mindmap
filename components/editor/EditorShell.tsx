"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Toolbar from "./Toolbar";
import MindMapCanvas from "./MindMapCanvas";
import StylePanel from "./StylePanel";
import { useMapStore } from "@/lib/store/mapStore";
import { getTheme } from "@/lib/editor/themes";
import { generateThumbnailDataUri } from "@/lib/editor/thumbnail";
import type { MindDoc } from "@/lib/editor/types";
import { diffDoc, applyDocPatch, type DocPatch } from "@/lib/editor/docPatch";
import { createClient } from "@/lib/supabase/client";
import type { RealtimeChannel } from "@supabase/supabase-js";

const STORAGE_KEY = "mindmap:autosave";

// Save / Realtime tuning. Supabase Realtime / Cloudflare の無料枠を守るための抑制値。
const LOCAL_DEBOUNCE_MS = 700;
const CLOUD_DEBOUNCE_MS = 5000; // DB 永続化（Cloudflare 経由）。5秒デバウンス
const VERSION_SNAPSHOT_INTERVAL_MS = 20 * 60 * 1000;
const LIVE_BROADCAST_DEBOUNCE_MS = 600; // co-editing live broadcast
// Supabase Realtime broadcast のペイロード上限(~256KB)に対する安全圏。doc がこれを超えたら
// 全体リコンサイル(whole-doc)は未達になり得るため、postgres_changes を機に DB から再取得する。
// （差分パッチは通常これより遥かに小さいので影響を受けない。）
const BROADCAST_SAFE_BYTES = 200_000;
// 全体リコンサイルの送信間隔。差分が漏れても idle 受信側がこれで整合を回復する保険。
const RECONCILE_INTERVAL_MS = 25_000;
// 匿名（公開リンク）編集者は RLS により postgres_changes を受け取れないため、idle 時に
// この間隔で DB をポーリングして整合を回復する。
const PUBLIC_POLL_MS = 20_000;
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

// 全体リコンサイル用（join 時・定期）。差分が漏れても idle 時にこれで整合を回復する。
interface LivePayload {
  senderId: string;
  doc: MindDoc;
  title: string;
}
// 通常の差分同期。変更されたノード/オブジェクトだけを送る（別箇所の同時編集を上書きしない）。
interface LivePatchPayload {
  senderId: string;
  patch: DocPatch;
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
  editing: boolean; // true = そのオブジェクトを編集中（他者はロックされ編集不可）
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

  // Live concurrent editing via Supabase Realtime BROADCAST — DIFF (partial) sync.
  //
  // Strategy:
  //  - Each tab joins channel `map:<id>:live`.
  //  - On every doc change, broadcast only the CHANGED nodes/objects as a patch (event "patch"),
  //    diffed against `baseline` (= what peers already know). 別箇所の同時編集は互いを上書きしない。
  //  - Receivers apply the patch to their own doc (applyRemotePatch). The object the local user is
  //    *currently editing* keeps its local text/runs (入力中の文字が消えない).
  //  - Reconciliation safety net (event "doc", full snapshot): sent on peer join and periodically.
  //    Receivers apply it only when idle (!dirty && !editingId) so it never clobbers in-progress work.
  //    Anonymous (public-link) editors poll the DB instead (RLS blocks postgres_changes for them).
  //  - Presence count is shown in the header to indicate "x people editing".
  //
  // Limitations:
  //  - Concurrent edits to the *same* object still resolve last-write-wins (no per-field CRDT merge).
  //    Real CRDT (Yjs) is out of scope for v1; the diff sync removes the cross-object clobbering that
  //    caused edits on different nodes to disappear.
  useEffect(() => {
    if (!mapId || !live || tabBlocked || liveFull) return;
    const supabase = createClient();
    const channel = supabase.channel(`map:${mapId}:live`, {
      config: { broadcast: { self: false }, presence: { key: senderId.current } },
    });
    channelRef.current = channel;

    // baseline = 「相手が既に知っている doc 状態」。差分はこれと現在の doc の diff として送る。
    // 自分の未送信編集は baseline に含めない（＝echo を防ぎ、相手の変更だけ取り込む）。
    let baseline: MindDoc = useMapStore.getState().doc;
    // 定期リコンサイルの送信者は1人だけ（senderId 最小）に限定。両者が送ると分岐時に発振するため。
    let isReconcileLeader = false;

    // 全体スナップショット(join/定期リコンサイル/refetch/poll)を「差分」として適用する。
    // doc 全置換ではなく diff 適用にすることで undo 履歴を壊さず、同期済みなら何もしない。
    // 編集中/未保存(dirty)のときは触らない（入力中の変更を消さない）。
    const applyFullDoc = (incomingDoc: MindDoc, incomingTitle: string) => {
      const st = useMapStore.getState();
      if (st.dirty || st.editingId) return;
      const patch = diffDoc(st.doc, incomingDoc);
      applyingRemote.current = true;
      if (patch) useMapStore.getState().applyRemotePatch(patch, incomingTitle);
      else if (st.title !== incomingTitle) useMapStore.setState({ title: incomingTitle });
      baseline = incomingDoc;
      queueMicrotask(() => { applyingRemote.current = false; });
    };

    channel
      .on("broadcast", { event: "patch" }, ({ payload }) => {
        // 差分同期: 変更されたノード/オブジェクトだけを適用する（別箇所の同時編集を上書きしない）。
        const p = payload as LivePatchPayload;
        if (!p || p.senderId === senderId.current || !p.patch) return;
        console.info("[live] recv patch from", p.senderId.slice(0, 8));
        applyingRemote.current = true;
        useMapStore.getState().applyRemotePatch(p.patch, p.title);
        baseline = applyDocPatch(baseline, p.patch); // baseline にも相手の変更を反映（echo 防止）
        queueMicrotask(() => {
          applyingRemote.current = false;
        });
      })
      .on("broadcast", { event: "doc" }, ({ payload }) => {
        // 全体リコンサイル（join 時・定期）。差分の取りこぼしや適用ズレを idle 時に回復する保険。
        const p = payload as LivePayload;
        if (!p || p.senderId === senderId.current) return;
        applyFullDoc(p.doc, p.title);
      })
      .on("presence", { event: "sync" }, () => {
        const state = channel.presenceState() as Record<
          string,
          Array<{ focusId?: string | null; focusKind?: FocusKind; editing?: boolean; color?: string; name?: string }>
        >;
        const others = Object.entries(state).filter(([k]) => k !== senderId.current);
        console.info(`[live] presence sync: ${others.length} other(s); total keys=${Object.keys(state).length}`);
        // 上限超過: このタブはリアルタイム同期から退出（編集自体は autosave 経由で継続可能）
        if (others.length >= MAX_LIVE_EDITORS) {
          setLiveFull(true);
          return;
        }
        const wasAlone = othersCount.current === 0;
        othersCount.current = others.length;
        setPresence(others.length);
        // リーダー選出（senderId 最小）。定期リコンサイルはリーダーのみ送る。
        isReconcileLeader =
          [senderId.current, ...others.map(([k]) => k)].sort()[0] === senderId.current;
        // 孤立中はフォーカス再送信を止めているので、誰かが入室したら現状を一度送る。
        // あわせて全体スナップショットを1回送り、新規参加者を現在の状態に同期する（差分の基準）。
        if (wasAlone && others.length > 0) {
          channel.track(buildPresence()).catch(() => {});
          const st = useMapStore.getState();
          baseline = st.doc;
          channel.send({
            type: "broadcast",
            event: "doc",
            payload: { senderId: senderId.current, doc: st.doc, title: st.title } satisfies LivePayload,
          }).catch(() => {});
        }
        const foci = others
          .map(([k, metas]) => {
            const m = metas[metas.length - 1] ?? {};
            return {
              id: k,
              objectId: m.focusId ?? null,
              kind: (m.focusKind ?? "node") as FocusKind,
              editing: !!m.editing,
              color: m.color ?? "#888",
              name: m.name ?? "編集者",
            };
          })
          .filter((f): f is RemoteFocus => typeof f.objectId === "string");
        setRemoteFoci(foci);
        // 他ユーザーが編集中のオブジェクト = ロック対象（自分は編集不可）
        useMapStore.getState().setLockedIds(foci.filter((f) => f.editing).map((f) => f.objectId));
      });

    // postgres_changes は認証済みユーザーのみ購読する。匿名(公開リンク)ユーザーは mindmaps の
    // SELECT RLS を持たない(migration 0004)ため、この binding が認可エラーになりチャンネル全体
    // (presence/broadcast)を不安定化させる＝在席が同期されない/編集が相手に届かない原因。匿名側は
    // broadcast + 定期ポーリング(publicPollTimer)で同期するので postgres_changes は不要。
    if (!publicEdit) {
      channel.on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "mindmaps", filter: `id=eq.${mapId}` },
        () => {
          if (Date.now() - lastSelfWriteAt.current < 3000) return; // 自分の保存のエコー
          // 小さい doc は broadcast が確実に届くので再取得不要（無駄な egress を避ける）。
          // 大きい doc（画像インライン保存などで肥大化）は broadcast がペイロード上限 ~256KB を
          // 超えて未達になり得るため、相手の保存を機に最新 doc を再取得して反映する（フォールバック）。
          const cur = useMapStore.getState();
          let approxSize = 0;
          try { approxSize = JSON.stringify(cur.doc).length; } catch { approxSize = Infinity; }
          if (approxSize < BROADCAST_SAFE_BYTES) return; // この範囲は broadcast に任せる
          fetch(`/api/maps/${mapId}`)
            .then((r) => (r.ok ? r.json() : Promise.reject(r)))
            .then(({ map }) => {
              if (!map?.doc?.root) return;
              if (Date.now() - lastSelfWriteAt.current < 3000) return; // 取得中に自分が保存した
              applyFullDoc(map.doc, map.title);
            })
            .catch((e) => console.warn("[live] fallback refetch failed", e));
        },
      );
    }

    channel.subscribe(async (status, err) => {
      console.info(`[live] channel status: ${status}${err ? " err=" + err.message : ""} (publicEdit=${!!publicEdit})`);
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
      const st = useMapStore.getState();
      return {
        at: Date.now(),
        focusId: f?.id ?? null,
        focusKind: f?.kind ?? "node",
        editing: !!st.editingId && st.editingId === f?.id, // 編集中＝そのオブジェクトをロック
        color: focusColor(senderId.current),
        name: myNameRef.current ?? focusName(senderId.current),
      };
    };
    buildPresenceRef.current = buildPresence;

    // broadcast our own changes as a DIFF (changed nodes/objects only) on every store update.
    // throttle (leading + trailing): 直近送信から十分経っていれば即時送信し、連続入力中は最大
    // LIVE_BROADCAST_DEBOUNCE_MS 間隔でまとめ送り（送信回数を抑え無料枠を節約）。
    let bt: ReturnType<typeof setTimeout> | null = null;
    let lastSentAt = 0;
    let lastFocus: string | null | undefined;
    const flush = () => {
      bt = null;
      if (othersCount.current === 0) return;
      const st = useMapStore.getState();
      const patch = diffDoc(baseline, st.doc);
      if (!patch) return; // doc に変化なし（選択変更のみ等）→ 送らない
      lastSentAt = Date.now();
      baseline = st.doc;
      channel.send({
        type: "broadcast",
        event: "patch",
        payload: { senderId: senderId.current, patch, title: st.title } satisfies LivePatchPayload,
      }).then((res) => {
        // 'ok' 以外（上限超過等）は未達。idle 時の全体リコンサイル/refetch が相手側を救済する。
        if (res !== "ok") console.warn("[live] patch not delivered:", res);
      }).catch((e) => console.warn("[live] patch send error", e));
    };
    const unsub = useMapStore.subscribe(() => {
      // re-publish presence when our focus OR editing(lock) state changes — only when someone watches.
      // editing 状態を署名に含めないと「選択→編集」遷移(同一オブジェクト)でロックが相手へ伝わらない。
      const ft = focusTarget();
      const editingNow = useMapStore.getState().editingId;
      const f = ft ? `${ft.kind}:${ft.id}:${editingNow === ft.id ? "E" : "S"}` : null;
      if (f !== lastFocus) {
        lastFocus = f;
        if (othersCount.current > 0) channel.track(buildPresence()).catch(() => {});
      }
      if (applyingRemote.current) return; // don't echo a remote-applied change back to peers
      if (othersCount.current === 0) return; // 誰もいなければ broadcast しない（メッセージ節約）
      const since = Date.now() - lastSentAt;
      if (since >= LIVE_BROADCAST_DEBOUNCE_MS) {
        if (bt) { clearTimeout(bt); bt = null; }
        flush(); // leading edge: 即時送信
      } else if (!bt) {
        bt = setTimeout(flush, LIVE_BROADCAST_DEBOUNCE_MS - since); // trailing: 次の送信枠でまとめ送り
      }
    });

    // 定期リコンサイル: 全体スナップショットを流し、差分の取りこぼし/適用ズレを idle 受信側で回復。
    // doc が大きすぎる場合は broadcast 上限を超えるので送らない（差分＋refetch に任せる）。
    const reconcileTimer = setInterval(() => {
      if (othersCount.current === 0 || !isReconcileLeader) return;
      const st = useMapStore.getState();
      let size = 0;
      try { size = JSON.stringify(st.doc).length; } catch { size = Infinity; }
      if (size >= BROADCAST_SAFE_BYTES) return;
      baseline = st.doc;
      channel.send({
        type: "broadcast",
        event: "doc",
        payload: { senderId: senderId.current, doc: st.doc, title: st.title } satisfies LivePayload,
      }).catch(() => {});
    }, RECONCILE_INTERVAL_MS);

    // 匿名（公開リンク）編集者は RLS で postgres_changes を受け取れないため、idle 時に DB を
    // ポーリングして整合を回復する（差分の取りこぼし／大容量時の保険）。共同編集中のみ作動。
    let publicPollTimer: ReturnType<typeof setInterval> | null = null;
    if (publicEdit) {
      publicPollTimer = setInterval(() => {
        if (othersCount.current === 0) return;
        const st = useMapStore.getState();
        if (st.dirty || st.editingId) return; // 編集中/未保存は触らない（消さない）
        fetch(`/api/public/${publicEdit.token}`)
          .then((r) => (r.ok ? r.json() : Promise.reject(r)))
          .then(({ map }) => {
            if (!map?.doc?.root) return;
            if (Date.now() - lastSelfWriteAt.current < 3000) return;
            applyFullDoc(map.doc, map.title);
          })
          .catch(() => {});
      }, PUBLIC_POLL_MS);
    }

    return () => {
      if (bt) clearTimeout(bt);
      clearInterval(reconcileTimer);
      if (publicPollTimer) clearInterval(publicPollTimer);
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
