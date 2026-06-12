export type PlanId = "free" | "pro";

export interface PlanLimits {
  id: PlanId;
  name: string;
  maxMaps: number;          // -1 = unlimited
  exportFormats: ("png" | "pdf" | "json")[];
  themes: "limited" | "all";
  canImport: boolean;
  canShare: boolean;
  canUseHistory: boolean;
  priceLabel: string;
  priceLabelAnnual?: string;
}

export const PLANS: Record<PlanId, PlanLimits> = {
  free: {
    id: "free",
    name: "Free",
    maxMaps: 2,
    exportFormats: [],
    themes: "limited",
    canImport: false,
    canShare: false,
    canUseHistory: false,
    priceLabel: "¥0",
  },
  pro: {
    id: "pro",
    name: "Pro",
    maxMaps: -1,
    exportFormats: ["png", "pdf", "json"],
    themes: "all",
    canImport: true,
    canShare: true,
    canUseHistory: true,
    priceLabel: "¥500 / 月",
    priceLabelAnnual: "¥5,000 / 年",
  },
};

export function planFor(plan: string | null | undefined): PlanLimits {
  return plan === "pro" ? PLANS.pro : PLANS.free;
}

// 開発期間中は無料プランの機能制限を停止する。
//  - ローカル開発 (NODE_ENV !== "production") では自動で無効化（設定不要）
//  - デプロイ環境でも止めたい場合は環境変数 DISABLE_PLAN_LIMITS=true を設定
// 本番化時は production ビルド & DISABLE_PLAN_LIMITS 未設定で自動的に上限が復活する。
const PLAN_LIMITS_DISABLED =
  process.env.DISABLE_PLAN_LIMITS === "true" || process.env.NODE_ENV !== "production";

export function canCreateMap(plan: PlanLimits, currentCount: number): boolean {
  if (PLAN_LIMITS_DISABLED) return true;
  return plan.maxMaps === -1 || currentCount < plan.maxMaps;
}

export function canExport(plan: PlanLimits, format: "png" | "pdf" | "json"): boolean {
  if (PLAN_LIMITS_DISABLED) return true;
  return plan.exportFormats.includes(format);
}

export function canImport(plan: PlanLimits): boolean {
  if (PLAN_LIMITS_DISABLED) return true;
  return plan.canImport;
}

export function canShare(plan: PlanLimits): boolean {
  if (PLAN_LIMITS_DISABLED) return true;
  return plan.canShare;
}

export function canUseHistory(plan: PlanLimits): boolean {
  if (PLAN_LIMITS_DISABLED) return true;
  return plan.canUseHistory;
}
