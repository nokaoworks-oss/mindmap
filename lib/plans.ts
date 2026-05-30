export type PlanId = "free" | "pro";

export interface PlanLimits {
  id: PlanId;
  name: string;
  maxMaps: number;          // -1 = unlimited
  exportFormats: ("png" | "pdf" | "json")[];
  themes: "limited" | "all";
  priceLabel: string;
}

export const PLANS: Record<PlanId, PlanLimits> = {
  free: {
    id: "free",
    name: "Free",
    maxMaps: 3,
    exportFormats: ["png", "json"],
    themes: "limited",
    priceLabel: "¥0",
  },
  pro: {
    id: "pro",
    name: "Pro",
    maxMaps: -1,
    exportFormats: ["png", "pdf", "json"],
    themes: "all",
    priceLabel: "¥980 / 月",
  },
};

export function planFor(plan: string | null | undefined): PlanLimits {
  return plan === "pro" ? PLANS.pro : PLANS.free;
}

export function canCreateMap(plan: PlanLimits, currentCount: number): boolean {
  return plan.maxMaps === -1 || currentCount < plan.maxMaps;
}

export function canExport(plan: PlanLimits, format: "png" | "pdf" | "json"): boolean {
  return plan.exportFormats.includes(format);
}
