"use client";

import { useEffect, useRef, useState } from "react";
import Toolbar from "./Toolbar";
import MindMapCanvas from "./MindMapCanvas";
import StylePanel from "./StylePanel";
import { useMapStore } from "@/lib/store/mapStore";
import { generateThumbnailDataUri } from "@/lib/editor/thumbnail";
import type { MindDoc } from "@/lib/editor/types";
import { createClient } from "@/lib/supabase/client";

const STORAGE_KEY = "mindmap:autosave";

// Save / Realtime tuning. The previous values (700ms cloud debounce, version POST on every
// save) flooded the dev server during long editing sessions and caused crashes. The new
// values are tuned so a typical editing session sends < ~1 request/sec.
const LOCAL_DEBOUNCE_MS = 700;
const CLOUD_DEBOUNCE_MS = 1500;
const VERSION_SNAPSHOT_INTERVAL_MS = 5 * 60 * 1000; // match server-side throttle

interface Saved {
  title: string;
  doc: unknown;
}

export default function EditorShell() {
  // null = local (localStorage), string = cloud map id
  const [mapId, setMapId] = useState<string | null>(null);
  const [remoteUpdated, setRemoteUpdated] = useState(false);
  // ms timestamp of our last PUT; treat any realtime UPDATE within ~3s of that as our own echo.
  const lastSelfWriteAt = useRef<number>(0);
  // ms timestamp of our last version snapshot POST; client-side throttle so we don't hit the
  // server every 1.5s when the user is actively editing.
  const lastVersionSnapshotAt = useRef<number>(0);
  // single in-flight save guard — avoid overlapping PUTs if the network is slow.
  const saving = useRef(false);

  // load once on mount: cloud if ?id= present, else localStorage
  useEffect(() => {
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
        .catch(() => {
          /* not found / unauthorized — leave default doc */
        });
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

  // debounced autosave on changes — single in-flight, client-throttled versions
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | null = null;
    const isCloud = !!mapId;
    const debounce = isCloud ? CLOUD_DEBOUNCE_MS : LOCAL_DEBOUNCE_MS;
    const unsub = useMapStore.subscribe((state) => {
      if (!state.dirty) return;
      if (t) clearTimeout(t);
      t = setTimeout(async () => {
        if (saving.current) {
          // another save is already in flight — skip this trigger; the next state change
          // (or markClean → still-dirty cycle) will pick it up.
          return;
        }
        saving.current = true;
        try {
          if (mapId) {
            // Compute thumbnail safely — failures here must not block save.
            let thumbnail_url = "";
            try {
              thumbnail_url = generateThumbnailDataUri(state.doc as MindDoc);
            } catch {
              /* ignore thumbnail errors */
            }
            lastSelfWriteAt.current = Date.now();
            await fetch(`/api/maps/${mapId}`, {
              method: "PUT",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ title: state.title, doc: state.doc, thumbnail_url }),
            });
            // Client-side throttle for the version snapshot — the API also throttles, but
            // sending the doc payload every save was overloading the dev server.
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

  // Realtime: subscribe to row updates on this map so that if another tab / collaborator
  // saves changes, we can offer a "reload to see new changes" banner. Subscribes only when
  // we have a cloud mapId, and re-subscribes if it changes.
  useEffect(() => {
    if (!mapId) return;
    const supabase = createClient();
    const channel = supabase
      .channel(`map:${mapId}`)
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "mindmaps", filter: `id=eq.${mapId}` },
        () => {
          // ignore echoes of our own recent writes
          if (Date.now() - lastSelfWriteAt.current < 3000) return;
          setRemoteUpdated(true);
        }
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [mapId]);

  return (
    // Outer column locked to viewport height. min-h-0 on the inner flex row prevents the
    // flex children from collapsing or overflowing (Safari/Firefox quirk).
    <div className="flex h-screen w-screen flex-col overflow-hidden">
      {remoteUpdated && (
        <div className="flex shrink-0 items-center justify-between border-b border-amber-300 bg-amber-50 px-4 py-1.5 text-sm">
          <span className="text-amber-800">他のユーザーがこのマップを更新しました。最新を取得しますか？</span>
          <div className="flex gap-2">
            <button
              onClick={() => window.location.reload()}
              className="rounded bg-amber-600 px-3 py-1 text-xs font-medium text-white hover:bg-amber-700"
            >
              再読込
            </button>
            <button onClick={() => setRemoteUpdated(false)} className="text-xs text-amber-700 hover:underline">
              閉じる
            </button>
          </div>
        </div>
      )}
      <div className="shrink-0">
        <Toolbar />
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
