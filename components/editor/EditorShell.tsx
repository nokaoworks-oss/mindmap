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
const LIVE_BROADCAST_DEBOUNCE_MS = 400; // co-editing 差分ブロードキャストのスロットル間隔
// Supabase Realtime broadcast のペイロード上限(~256KB)に対する安全圏。差分パッチは通常これより
// 遥かに小さいが、巨大画像を1ノードに貼った等で単一パッチが超える場合は DB ポーリングで救済する。
const BROADCAST_SAFE_BYTES = 200_000;
// 全体スナップショットの定期リコンサイル間隔（leader のみ送信）。差分の取りこぼしを idle 側で回復。
const RECONCILE_INTERVAL_MS = 25_000;
// doc が大きすぎて broadcast できない場合の DB ポーリング間隔（idle 時のみ・全ユーザー共通の保険）。
const LARGE_DOC_POLL_MS = 15_000;
// 1マップの同時編集人数の上限（超過分はリアルタイム同期なしで編集継続）。今後調整可。
const MAX_LIVE_EDITORS = 100;
// 同一ブラウザで同時に開けるエディタタブ数の上限。
const MAX_EDITOR_TABS = 3;
// この閾値を超える doc を読み込んだら、埋め込み画像を自動圧縮して軽量化する。
// 画像で 1MB 級に膨れた doc は Cloudflare Worker(無料)の CPU 上限を超えて保存/読込が 503 になるため、
// ユーザー操作なしで自動的に縮小する。圧縮はブラウザ側で実行（サーバ負荷ゼロ）。
const AUTO_COMPRESS_DOC_BYTES = 400_000;

interface Saved {
  title: string;
  doc: unknown;
}

// 保存 API の失敗ステータスをユーザー向けメッセージに変換する。
function saveErrorMessage(status: number): string {
  if (status === 413) return "画像などでマップが大きすぎて保存できませんでした。画像を減らすか、小さいものに差し替えてください。";
  return "保存に失敗しました。しばらくしてからもう一度お試しください。";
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
// 未ログイン（共有リンク）参加者の表示名。アカウント名が無いので「ゲスト」＋短い識別子。
function focusName(id: string) {
  return "ゲスト " + id.replace(/-/g, "").slice(0, 4);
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
  // 同時編集が MAX_LIVE_EDITORS を超えていた場合 true（このセッション中は同期なしで編集）
  const [liveFull, setLiveFull] = useState(false);
  // 同一ブラウザのエディタタブ数が MAX_EDITOR_TABS を超えた場合 true（編集ブロック）
  const [tabBlocked, setTabBlocked] = useState(false);
  // 現在の他編集者数（presence 由来）。リコンサイル/ポーリングの作動判定に使う。
  const othersCount = useRef(0);
  // collapsible style sidebar
  const [panelOpen, setPanelOpen] = useState(true);
  // Ctrl+S での明示保存後に一瞬表示する「保存しました」トースト
  const [savedFlash, setSavedFlash] = useState(false);
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // 保存に失敗したときの通知（成功するまで表示し続け、無言のデータ損失を防ぐ）
  const [saveError, setSaveError] = useState<string | null>(null);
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
      // 名前が後から解決したら presence を再送して相手側の表示名を更新する。
      channelRef.current?.track(buildPresenceRef.current?.() ?? {}).catch(() => {});
    })();
    return () => { cancelled = true; };
  }, []);

  // load once on mount: public-edit > cloud (?id=) > localStorage
  useEffect(() => {
    // senderId はタブ単位で安定させる（sessionStorage はタブ毎・リロードで保持）。
    // リロードのたびに新 id を作ると古い presence が幽霊として残り「人数が減らない」原因になる。
    if (!senderId.current) {
      let id: string | null = null;
      try { id = sessionStorage.getItem("mindmap:senderId"); } catch {}
      if (!id) {
        id = makeSenderId();
        try { sessionStorage.setItem("mindmap:senderId", id); } catch {}
      }
      senderId.current = id;
    }
    // ドキュメント確定後に canvas を出す（初期マップが一瞬見える現象を防ぐ）
    const markReady = () => setReady(true);
    // 巨大 doc（主に未圧縮の埋め込み画像）を読み込んだら、ユーザー操作なしで自動圧縮する。
    // 圧縮は commit → dirty になり、後続のオートセーブが軽くなった doc を保存する。
    const autoCompressIfHeavy = () => {
      let size = 0;
      try { size = JSON.stringify(useMapStore.getState().doc).length; } catch { return; }
      if (size < AUTO_COMPRESS_DOC_BYTES) return;
      void useMapStore.getState().compressImages().catch(() => {});
    };
    if (publicEdit) {
      useMapStore.setState({ cloudMapId: publicEdit.mapId });
      useMapStore.getState().setDoc(publicEdit.initialDoc, true);
      useMapStore.setState({ title: publicEdit.initialTitle });
      useMapStore.getState().markClean();
      markReady();
      autoCompressIfHeavy();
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
            autoCompressIfHeavy();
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
        const res = await fetch(`/api/public/${publicEdit.token}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title: state.title, doc: state.doc, thumbnail_url }),
        });
        if (!res.ok) { setSaveError(saveErrorMessage(res.status)); return false; }
      } else if (mapId) {
        let thumbnail_url = "";
        try { thumbnail_url = generateThumbnailDataUri(state.doc as MindDoc); } catch {}
        lastSelfWriteAt.current = Date.now();
        const res = await fetch(`/api/maps/${mapId}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title: state.title, doc: state.doc, thumbnail_url }),
        });
        if (!res.ok) { setSaveError(saveErrorMessage(res.status)); return false; }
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
      setSaveError(null);
      useMapStore.getState().markClean();
      return true;
    } catch {
      /* network/storage error — stay dirty, retry on next change */
      setSaveError("保存に失敗しました。通信状況を確認してください。");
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

  // 共同編集 (Supabase Realtime broadcast + presence) — 差分同期 + オブジェクトロック。
  //
  //  - 各タブが `map:<id>:live` に join。送信可否は購読状態(subscribed)だけで判定し presence に依存しない。
  //  - doc 変更時は変更されたノード/オブジェクトだけを差分(event "patch")で送信。受信側は applyRemotePatch
  //    で部分適用（編集中対象の text/runs はローカル保持）。別箇所の同時編集は互いを上書きしない。
  //  - 整合保険: 全体スナップショット(event "doc")を join 時と定期(leader のみ)に送信。受信側は idle
  //    (!dirty && !editingId)時のみ適用するので作業中を壊さない。doc が broadcast 上限超の場合のみ DB poll。
  //  - presence: 参加者数・選択中ユーザー名・編集ロックを共有。退出は pagehide で untrack＋自動 leave。
  //  - 同一オブジェクトの同時編集はロックで発生しない（＝差分の LWW で安全。CRDT は不要）。
  useEffect(() => {
    if (!mapId || tabBlocked || liveFull) return;
    const supabase = createClient();
    const channel = supabase.channel(`map:${mapId}:live`, {
      config: { broadcast: { self: false }, presence: { key: senderId.current } },
    });
    channelRef.current = channel;

    // チャンネルが SUBSCRIBED 済みか。送信可否はこれだけで判定し、presence の状態に依存させない
    // （presence が遅延/不安定でも編集が必ずブロードキャストされるようにする）。
    let subscribed = false;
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

    // postgres_changes は使わない（匿名ユーザーは mindmaps の SELECT RLS を持たず binding が
    // 認可エラーになりチャンネル全体を不安定化させていた）。整合は「差分＋スナップショット＋
    // 大容量時の DB ポーリング」で全ユーザー共通に取る。

    channel.subscribe(async (status) => {
      subscribed = status === "SUBSCRIBED";
      if (subscribed) await channel.track(buildPresence());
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
      if (!subscribed || othersCount.current === 0) return; // 他に誰もいなければ送らない（無料枠節約）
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
        // 'ok' 以外（上限超過等）は未達。idle 時の全体リコンサイル/大容量ポーリングが相手側を救済する。
        if (res !== "ok") console.warn("[live] patch not delivered:", res);
      }).catch((e) => console.warn("[live] patch send error", e));
    };
    const unsub = useMapStore.subscribe(() => {
      // re-publish presence when our focus OR editing(lock) state changes.
      // editing 状態を署名に含めないと「選択→編集」遷移(同一オブジェクト)でロックが相手へ伝わらない。
      const ft = focusTarget();
      const editingNow = useMapStore.getState().editingId;
      const f = ft ? `${ft.kind}:${ft.id}:${editingNow === ft.id ? "E" : "S"}` : null;
      if (f !== lastFocus) {
        lastFocus = f;
        if (subscribed) channel.track(buildPresence()).catch(() => {});
      }
      if (applyingRemote.current) return; // don't echo a remote-applied change back to peers
      if (!subscribed || othersCount.current === 0) return;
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

    // 大容量フォールバック: doc が broadcast 上限を超えて差分/スナップショットを送れない場合のみ、
    // idle 時に DB をポーリングして整合を回復する（全ユーザー共通・巨大画像ノード等の保険）。
    const pollTimer = setInterval(() => {
      if (othersCount.current === 0) return;
      const st = useMapStore.getState();
      if (st.dirty || st.editingId) return; // 編集中/未保存は触らない（消さない）
      let size = 0;
      try { size = JSON.stringify(st.doc).length; } catch { size = Infinity; }
      if (size < BROADCAST_SAFE_BYTES) return; // 小さい doc は broadcast に任せる
      const url = publicEdit ? `/api/public/${publicEdit.token}` : `/api/maps/${mapId}`;
      fetch(url)
        .then((r) => (r.ok ? r.json() : Promise.reject(r)))
        .then(({ map }) => {
          if (!map?.doc?.root) return;
          if (Date.now() - lastSelfWriteAt.current < 3000) return;
          applyFullDoc(map.doc, map.title);
        })
        .catch(() => {});
    }, LARGE_DOC_POLL_MS);

    // 退出処理: タブを閉じる/遷移する直前に presence を解除して、相手側で即座に人数を減らす。
    const onLeave = () => { try { channel.untrack(); } catch {} };
    window.addEventListener("pagehide", onLeave);

    return () => {
      window.removeEventListener("pagehide", onLeave);
      if (bt) clearTimeout(bt);
      clearInterval(reconcileTimer);
      clearInterval(pollTimer);
      unsub();
      channelRef.current = null;
      othersCount.current = 0;
      setPresence(0);
      setRemoteFoci([]);
      useMapStore.getState().setLockedIds([]);
      supabase.removeChannel(channel);
    };
  }, [mapId, tabBlocked, liveFull]);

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

      {/* 保存失敗: 成功するまで表示し続ける（自動保存はこの間も次の変更で再試行される） */}
      {saveError && (
        <div className="fixed bottom-3 left-1/2 z-50 max-w-[90vw] -translate-x-1/2 rounded-lg bg-red-50 px-4 py-2 text-xs font-medium text-red-700 shadow ring-1 ring-red-200">
          {saveError}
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
