import { NextResponse } from "next/server";
import { requireUser } from "@/lib/api/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { getStripe, isStripeConfigured } from "@/lib/stripe/stripe";

// DELETE: 退会（アカウントとデータの完全削除）。
// - まず有効な Stripe サブスクリプションを即時解約する（削除後の継続課金を防ぐ）。
//   解約に失敗した場合は「削除しない」で中断し、二重/継続課金の事故を避ける。
// - auth.users を service_role で削除。mindmaps / profiles / subscriptions などは
//   FK の on delete cascade で連鎖削除される。
export async function DELETE() {
  const auth = await requireUser();
  if ("error" in auth) return auth.error;
  const { user, supabase } = auth;

  const { data: sub } = await supabase
    .from("subscriptions")
    .select("stripe_subscription_id")
    .eq("user_id", user.id)
    .maybeSingle();

  const subId = sub?.stripe_subscription_id as string | undefined;
  if (subId && isStripeConfigured()) {
    try {
      await getStripe().subscriptions.cancel(subId);
    } catch (err) {
      // 既に解約済み等は許容。それ以外は継続課金を避けるため削除を中断する。
      const msg = err instanceof Error ? err.message : "";
      const alreadyGone = /No such subscription|canceled|already/i.test(msg);
      if (!alreadyGone) {
        return NextResponse.json(
          { error: "STRIPE_CANCEL_FAILED", message: "サブスクリプションの解約処理に失敗しました。時間をおいて再度お試しください。" },
          { status: 502 }
        );
      }
    }
  }

  const admin = createAdminClient();
  const { error } = await admin.auth.admin.deleteUser(user.id);
  if (error) {
    return NextResponse.json(
      { error: "DELETE_FAILED", message: "アカウントの削除に失敗しました。時間をおいて再度お試しください。" },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true });
}
