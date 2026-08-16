export type PlanId = "free" | "pro";

export interface PlanLimits {
  id: PlanId;
  name: string;
  maxMaps: number;          // -1 = unlimited
  // 書き出せる形式。画面では列挙せず「対応 / —」で見せる（形式を足しても文言を直さずに済む）。
  exportFormats: ("png" | "pdf" | "json" | "md")[];
  themes: "limited" | "all";
  canImport: boolean;
  canShare: boolean;
  canUseHistory: boolean;
  // AI 生成の利用上限。プランごとに集計期間が違う（Free は月次、Pro は日次）。
  aiLimit: { period: "day" | "month"; count: number };
  priceLabel: string;
}

// Pro の価格（税込）。年払いは月払い 12 か月分ではなく 10 か月分（＝2ヶ月分お得）。
// 料金ページと LP の料金表は、この 2 つの値から表示を組み立てる。
export const PRO_PRICE_MONTHLY = 500;
export const PRO_PRICE_ANNUAL = 5000;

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
    aiLimit: { period: "month", count: 2 },
    priceLabel: "¥0",
  },
  pro: {
    id: "pro",
    name: "Pro",
    maxMaps: -1,
    exportFormats: ["png", "pdf", "json", "md"],
    themes: "all",
    canImport: true,
    canShare: true,
    canUseHistory: true,
    aiLimit: { period: "day", count: 10 },
    priceLabel: "¥500 / 月",
  },
};

// AI 生成の上限を人が読む形にする（料金ページと LP の料金表で共用）。
export function aiLimitLabel(p: PlanLimits): string {
  const { period, count } = p.aiLimit;
  return period === "day" ? `1日${count}回` : `月${count}回`;
}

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

export function canExport(plan: PlanLimits, format: PlanLimits["exportFormats"][number]): boolean {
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

// AI 生成のユーザー別上限。他の制限と同様、開発中は緩和する。
// 注意: これはあくまで「プランの出し分け」であって課金ガードではない。
// 実費（Workers AI の無料枠超過）を防いでいるのは lib/ai/budget.ts の全体予算で、
// そちらは開発中も本番も一切無効化されない。
export function aiLimitFor(plan: PlanLimits): { period: "day" | "month"; count: number } {
  if (PLAN_LIMITS_DISABLED) return { period: "day", count: 1000 };
  return plan.aiLimit;
}
