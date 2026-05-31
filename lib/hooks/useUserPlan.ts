"use client";

import { useEffect, useState } from "react";
import { planFor, type PlanLimits } from "@/lib/plans";

interface Me {
  authenticated: boolean;
  plan: PlanLimits;
}

// Single source of truth for the current user's plan limits. Cached at the module
// level so multiple components don't trigger a fetch each.
let cache: Me | null = null;
let inFlight: Promise<Me> | null = null;

async function fetchMe(): Promise<Me> {
  if (cache) return cache;
  if (inFlight) return inFlight;
  inFlight = fetch("/api/me", { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : { authenticated: false, plan: planFor(null) }))
    .then((d) => {
      cache = d as Me;
      inFlight = null;
      return cache;
    })
    .catch(() => {
      const fallback: Me = { authenticated: false, plan: planFor(null) };
      cache = fallback;
      inFlight = null;
      return fallback;
    });
  return inFlight;
}

export function useUserPlan(): Me {
  // Default to the Free plan until the fetch resolves — gives a safe paywall
  // (rather than briefly showing Pro features to a Free user during loading).
  const [me, setMe] = useState<Me>(cache ?? { authenticated: false, plan: planFor(null) });
  useEffect(() => {
    let alive = true;
    fetchMe().then((m) => {
      if (alive) setMe(m);
    });
    return () => {
      alive = false;
    };
  }, []);
  return me;
}

// Manually invalidate the cache (e.g. after a successful upgrade / downgrade).
export function clearUserPlanCache() {
  cache = null;
}
