import LegalShell from "@/components/layout/LegalShell";

export const metadata = { title: "セキュリティ — DepsMind" };

// Compliance posture statement (Step 1). Benefit-oriented and deliberately free of
// implementation detail (specific header names, mechanisms, infra/vendor names) so
// the page does not aid attacker reconnaissance or disclose the tech stack to
// competitors. It states the standards we align to and the guarantees users get —
// not how they are built. It does NOT claim the service itself holds any
// certification; those are a future investment.
export default function SecurityPage() {
  return (
    <LegalShell title="セキュリティへの取り組み">
      <p className="text-xs text-gray-400">最終更新日: 2026-06-20</p>

      <p>
        本サービスは、国際標準 <strong>ISO/IEC 27001</strong> の考え方に準拠した方針のもとで、
        利用者のデータを安全に取り扱うことを最優先に開発・運用しています。
        具体的には、情報資産の機密性・完全性・可用性を確保するための管理策を整備しています。
      </p>

      <h2 className="mt-6 text-lg font-semibold">1. データの保護</h2>
      <ul className="ml-6 list-disc">
        <li>利用者のデータは、本人および明示的に許可された相手のみがアクセスできるよう保護されています。</li>
        <li>保管・通信を通じてデータを暗号化し、第三者による不正な閲覧を防止しています。</li>
        <li>アカウント情報は、復元できない形で安全に管理しています。</li>
      </ul>

      <h2 className="mt-6 text-lg font-semibold">2. 安全な設計と継続的な改善</h2>
      <ul className="ml-6 list-disc">
        <li>業界で広く認められたセキュリティのベストプラクティスに沿って設計しています。</li>
        <li>利用しているソフトウェア（依存ライブラリ）の脆弱性情報を継続的に監視し、必要に応じて速やかに更新します。</li>
        <li>新たな脅威に対応するため、対策を継続的に見直しています。</li>
      </ul>

      <h2 className="mt-6 text-lg font-semibold">3. 決済情報の取り扱い</h2>
      <p>
        クレジットカード情報を本サービスが保持することはありません。決済は、国際的なカード業界基準
        （PCI DSS）に準拠した決済代行サービスを通じて安全に処理されます。
      </p>

      <h2 className="mt-6 text-lg font-semibold">4. 信頼できる基盤の利用</h2>
      <p>
        本サービスは、第三者機関によるセキュリティ認証（ISO/IEC 27001・SOC 2 等）を取得した
        国際的なクラウド基盤の上で運用しています。
      </p>
      <p className="text-xs text-gray-400">
        上記は当社が利用する基盤事業者が取得している認証であり、本サービス自体が取得しているものではありません。
      </p>

      <h2 className="mt-6 text-lg font-semibold">5. 認証取得に関する方針</h2>
      <p>
        現時点で本サービス自体は ISMS（ISO/IEC 27001）等の正式な第三者認証を取得していません。
        事業の成長に応じて、第三者認証の取得を計画しています。
      </p>

      <h2 className="mt-6 text-lg font-semibold">6. 脆弱性のご報告</h2>
      <p>
        セキュリティ上の問題を発見された場合は、特定商取引法に基づく表記に記載の連絡先までご連絡ください。
        確認のうえ、速やかに対応いたします。
      </p>
    </LegalShell>
  );
}
