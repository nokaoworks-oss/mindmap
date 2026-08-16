import { TEAM_PLANS, mailtoFor } from "@/lib/teamPlans";

// 法人向けの料金ブロック。
//
// 【未公開】現在どこからも呼び出していない（2026-08-16 に非表示化）。
// 席課金を出すには管理者による組織管理・チームのワークスペースが要るが、
// 現時点で organizations / members はスキーマに存在しないため、
// 表示だけ先行させると「管理画面はどこか」に答えられない。
// 組織管理を実装したうえで公開を検討する。公開時は lib/teamPlans.ts の
// 「席数」表記が実装と一致しているかを必ず確認すること。
// 復帰させる場合は PricingSection と app/pricing/page.tsx から呼ぶ。
//
// 個人プラン（Free / Pro）と同じ表に並べてはいけない。並べると ¥500 と ¥50,000 が
// 「ソフトの利用権」という同じ軸で比較され、100倍という数字だけが残る。
// 区切り線と見出しで軸を切り替えたうえで、差額の中身（人の時間）を先に説明する。
export default function TeamPlans() {
  return (
    <section className="mt-16 border-t border-line-strong pt-14">
      <div className="text-center">
        <p className="text-sm font-semibold text-accent-hover">チーム・法人向け</p>
        <h3 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
          チームで、業務そのものを構造化する
        </h3>
        <p className="mx-auto mt-4 max-w-xl text-sm leading-relaxed text-body">
          個人プランはツールの利用料です。法人プランはそれに加えて、
          <span className="text-ink">業務が言語化された状態をつくるための費用</span>
          にあたります。エンタープライズの差額 ¥40,000 は、私が同席して整理する時間です。
        </p>
      </div>

      <div className="mt-10 grid items-start gap-5 lg:grid-cols-2">
        {TEAM_PLANS.map((plan) => (
          <div
            key={plan.id}
            className={
              plan.featured
                ? "relative rounded-3xl border-2 border-accent bg-white p-7 shadow-[0_24px_60px_-32px_rgba(89,82,200,0.5)]"
                : "rounded-3xl border border-line bg-white p-7"
            }
          >
            <p
              className={`text-sm font-semibold ${plan.featured ? "text-accent-hover" : "text-muted"}`}
            >
              {plan.name}
            </p>
            <p className="mt-3 text-4xl font-bold tracking-tight">
              {plan.price}
              <span className="ml-1 text-base font-medium text-muted">{plan.priceNote}</span>
            </p>
            {plan.setupFee && (
              <p className="mt-2 text-sm font-medium text-accent-hover">{plan.setupFee}</p>
            )}
            <p className="mt-3 text-sm leading-relaxed text-body">{plan.summary}</p>

            <a
              href={mailtoFor(plan)}
              className={`mt-6 block rounded-xl py-3 text-center font-medium transition-colors ${
                plan.featured
                  ? "bg-accent text-white hover:bg-accent-hover"
                  : "border border-line-strong text-ink hover:bg-hover"
              }`}
            >
              相談する
            </a>

            <ul className="mt-6 space-y-2.5 text-sm">
              {plan.rows.map((r) => (
                <li key={r.label} className="flex items-baseline justify-between gap-3">
                  <span className="text-muted">{r.label}</span>
                  <span className={r.value === "—" ? "text-faint" : "font-medium text-ink"}>
                    {r.value}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      <p className="mt-8 text-center text-sm leading-relaxed text-muted">
        初期導入費 ¥150,000 は、現状ヒアリングから最初のマップ納品まで（3人日）の費用です。
        <br className="hidden sm:block" />
        席数・利用人数は契約時に調整できます。まずはご相談ください。
      </p>
    </section>
  );
}
