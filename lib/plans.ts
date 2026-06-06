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

// 開発期間中はマップ数上限を停止する。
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
  return plan.exportFormats.includes(format);
}
