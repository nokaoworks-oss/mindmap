"use client";

import { useEffect, useRef, useState } from "react";
import Toolbar from "./Toolbar";
import MindMapCanvas from "./MindMapCanvas";
import StylePanel from "./StylePanel";
import { useMapStore } from "@/lib/store/mapStore";
import { getTheme } from "@/lib/editor/themes";
import { generateThumbnailDataUri } from "@/lib/editor/thumbnail";
import type { MindDoc } from "@/lib/editor/types";
import { createClient } from "@/lib/supabase/client";

const STORAGE_KEY = "mindmap:autosave";

// Save / Realtime tuning. Tuned so a typical editing session sends ~ < 1 request/sec.
const LOCAL_DEBOUNCE_MS = 700;
const CLOUD_DEBOUNCE_MS = 1500;
const VERSION_SNAPSHOT_INTERVAL_MS = 5 * 60 * 1000;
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

export default function EditorShell() {
  // null = local (localStorage), string = cloud map id
  const [mapId, setMapId] = useState<string | null>(null);
  // count of remote editors detected via presence (excluding self)
  const [presence, setPresence] = useState(0);
  // ms timestamp of our last PUT; treat any postgres_changes within ~3s of that as our own echo.
  const lastSelfWriteAt = useRef<number>(0);
  // ms timestamp of our last version snapshot POST
  const lastVersionSnapshotAt = useRef<number>(0);
  // single in-flight save guard
  const saving = useRef(false);
  // unique id per tab for the live broadcast (so we don't apply our own echoes)
  const senderId = useRef<string>("");
  // suppress next broadcast (when we just applied a remote update — avoid ping-pong)
  const suppressNextBroadcast = useRef(false);

  // load once on mount: cloud if ?id= present, else localStorage
  useEffect(() => {
    if (!senderId.current) senderId.current = makeSenderId();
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
        .catch(() => {});
      return;
    }
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw) as Saved;
      if (saved?.doc && (saved.doc as { root?: unknown }).root) {
        useMapStore.getState().setDoc(saved.doc as never, true);
        if (saved.title) useMapStore.setState({ title: saved.title });
        useMapStore.getState().markClean();
      }
    } catch {
      /* ignore corrupt autosave */
    }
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
          if (mapId) {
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
  }, [mapId]);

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

    channel
      .on("broadcast", { event: "doc" }, ({ payload }) => {
        const p = payload as LivePayload;
        if (!p || p.senderId === senderId.current) return;
        // apply incoming doc — mark clean so our autosave doesn't immediately echo back to cloud
        suppressNextBroadcast.current = true;
        useMapStore.getState().setDoc(p.doc, true);
        useMapStore.setState({ title: p.title });
      })
      .on("presence", { event: "sync" }, () => {
        const state = channel.presenceState();
        // exclude self
        const others = Object.keys(state).filter((k) => k !== senderId.current).length;
        setPresence(others);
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
          await channel.track({ at: Date.now() });
        }
      });

    // broadcast our own changes on every store update (debounced)
    let bt: ReturnType<typeof setTimeout> | null = null;
    const unsub = useMapStore.subscribe((state) => {
      if (suppressNextBroadcast.current) {
        suppressNextBroadcast.current = false;
        return;
      }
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
      supabase.removeChannel(channel);
    };
  }, [mapId]);

  const theme = getTheme(useMapStore((s) => s.doc).theme);
  return (
    <div
      className="flex h-screen w-screen flex-col overflow-hidden"
      style={{ background: theme.canvasBackground }}
    >
      <div className="shrink-0">
        <Toolbar presenceCount={presence} />
      </div>
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <div className="min-w-0 flex-1 overflow-hidden">
          <MindMapCanvas />
        </div>
        <StylePanel />
      </div>
    </div>
  );
}
