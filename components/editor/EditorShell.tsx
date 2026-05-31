"use client";

import { useEffect, useRef } from "react";
import Toolbar from "./Toolbar";
import MindMapCanvas from "./MindMapCanvas";
import StylePanel from "./StylePanel";
import { useMapStore } from "@/lib/store/mapStore";
import { generateThumbnailDataUri } from "@/lib/editor/thumbnail";
import type { MindDoc } from "@/lib/editor/types";

const STORAGE_KEY = "mindmap:autosave";

interface Saved {
  title: string;
  doc: unknown;
}

export default function EditorShell() {
  // null = local (localStorage), string = cloud map id
  const mapId = useRef<string | null>(null);

  // load once on mount: cloud if ?id= present, else localStorage
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("id");
    if (id) {
      mapId.current = id;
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
            // Generate a small SVG thumbnail so the dashboard can show a preview without
            // having to download every map's full doc.
            const thumbnail_url = generateThumbnailDataUri(state.doc as MindDoc);
            await fetch(`/api/maps/${mapId.current}`, {
              method: "PUT",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ title: state.title, doc: state.doc, thumbnail_url }),
            });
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

  return (
    // Outer column locked to viewport height. min-h-0 on the inner flex row prevents the
    // flex children from collapsing or overflowing (Safari/Firefox quirk).
    <div className="flex h-screen w-screen flex-col overflow-hidden">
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
