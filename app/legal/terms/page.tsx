import LegalShell from "@/components/layout/LegalShell";

export const metadata = { title: "利用規約 — Mindmap" };

// Template terms — replace with text reviewed by your legal advisor before going live.
export default function TermsPage() {
  return (
    <LegalShell title="利用規約">
      <p className="text-xs text-gray-400">最終更新日: 2026-01-01</p>

      <h2 className="mt-6 text-lg font-semibold">第1条（適用）</h2>
      <p>本規約は、Mindmap（以下「本サービス」）を運営する事業者（以下「当方」）が提供する本サービスの利用条件を定めるものです。利用者は本サービスを利用することにより、本規約に同意したものとみなします。</p>

      <h2 className="mt-6 text-lg font-semibold">第2条（アカウント）</h2>
      <p>利用者は、自身のアカウント情報を適切に管理する責任を負います。アカウントの第三者への譲渡・貸与は禁止します。</p>

      <h2 className="mt-6 text-lg font-semibold">第3条（料金・支払い）</h2>
      <p>有料プランの料金、課金周期、自動更新の条件は、お申し込み画面に表示される内容に従います。支払い処理は決済代行事業者（Stripe）を介して行われます。</p>

      <h2 className="mt-6 text-lg font-semibold">第4条（解約・返金）</h2>
      <p>利用者はいつでも有料プランを解約できます。日割り返金は原則として行いません。解約した次回更新日以降は無料プランに自動的に変更されます。</p>

      <h2 className="mt-6 text-lg font-semibold">第5条（禁止事項）</h2>
      <ul className="ml-6 list-disc">
        <li>法令または公序良俗に違反する行為</li>
        <li>本サービスの運営を妨害する行為</li>
        <li>他の利用者または第三者の権利を侵害する行為</li>
        <li>本サービスを通じて取得した情報の無断転載・再配布</li>
        <li>第三者の個人情報・機微情報を、必要な同意なく本サービスに入力・保存する行為</li>
      </ul>

      <h2 className="mt-6 text-lg font-semibold">第6条（コンテンツの権利）</h2>
      <p>利用者が本サービス上で作成したマインドマップ等のコンテンツの著作権は利用者本人に帰属します。当方は本サービスの提供・改善のために必要な範囲で当該コンテンツを利用できるものとします。</p>

      <h2 className="mt-6 text-lg font-semibold">第7条（免責事項）</h2>
      <p>当方は、本サービスの完全性・正確性・特定用途への適合性を保証しません。本サービスの利用に起因する損害について、当方の故意または重過失による場合を除き、責任を負いません。</p>

      <h2 className="mt-6 text-lg font-semibold">第8条（規約の変更）</h2>
      <p>当方は、必要に応じて本規約を変更することができます。変更後の規約は、本サービス上に掲載した時点で効力を生じます。</p>

      <h2 className="mt-6 text-lg font-semibold">第9条（準拠法・管轄）</h2>
      <p>本規約は日本法に準拠し、本サービスに関して紛争が生じた場合は、当方所在地を管轄する裁判所を専属的合意管轄裁判所とします。</p>
    </LegalShell>
  );
}
