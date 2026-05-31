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

interface Saved {
  title: string;
  doc: unknown;
}

export default function EditorShell() {
  // null = local (localStorage), string = cloud map id
  const mapId = useRef<string | null>(null);
  const [remoteUpdated, setRemoteUpdated] = useState(false);
  // ms timestamp of our last PUT; we treat any realtime UPDATE within ~3s of that as our own echo.
  const lastSelfWriteAt = useRef<number>(0);

  // load once on mount: cloud if ?id= present, else localStorage
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("id");
    if (id) {
      mapId.current = id;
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

  // debounced autosave on changes
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | null = null;
    const unsub = useMapStore.subscribe((state) => {
      if (!state.dirty) return;
      if (t) clearTimeout(t);
      t = setTimeout(async () => {
        try {
          if (mapId.current) {
            const thumbnail_url = generateThumbnailDataUri(state.doc as MindDoc);
            lastSelfWriteAt.current = Date.now();
            await fetch(`/api/maps/${mapId.current}`, {
              method: "PUT",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ title: state.title, doc: state.doc, thumbnail_url }),
            });
            // Versioning: the API itself throttles to 5-min intervals so it's safe to call every save.
            fetch(`/api/maps/${mapId.current}/versions`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ title: state.title, doc: state.doc }),
            }).catch(() => {});
          } else {
            localStorage.setItem(STORAGE_KEY, JSON.stringify({ title: state.title, doc: state.doc }));
          }
          useMapStore.getState().markClean();
        } catch {
          /* network/storage error — stay dirty, retry on next change */
        }
      }, 700);
    });
    return () => {
      if (t) clearTimeout(t);
      unsub();
    };
  }, []);

  // Realtime: subscribe to row updates on this map so that if another tab / collaborator
  // saves changes, we can offer a "reload to see new changes" banner. This is intentionally
  // minimal — we do NOT auto-merge; conflict-resolved collab needs a CRDT (out of scope).
  useEffect(() => {
    const id = mapId.current;
    if (!id) return;
    const supabase = createClient();
    const channel = supabase
      .channel(`map:${id}`)
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "mindmaps", filter: `id=eq.${id}` },
        () => {
          // ignore echoes of our own recent writes (≈ broadcast latency window)
          if (Date.now() - lastSelfWriteAt.current < 3000) return;
          setRemoteUpdated(true);
        }
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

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
