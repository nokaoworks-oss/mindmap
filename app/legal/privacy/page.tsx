import LegalShell from "@/components/layout/LegalShell";

export const metadata = { title: "プライバシーポリシー — Mindmap" };

export default function PrivacyPage() {
  return (
    <LegalShell title="プライバシーポリシー">
      <p className="text-xs text-gray-400">最終更新日: 2026-06-19</p>

      <p>
        本サービスは、漏えい等のリスクを抑えるため、<strong>取り扱う個人情報を必要最小限にとどめる</strong>方針です。
        とくに、クレジットカード情報は当方では保持しません。
      </p>

      <h2 className="mt-6 text-lg font-semibold">1. 取得する個人情報</h2>
      <ul className="ml-6 list-disc">
        <li>メールアドレス（アカウント作成・ログインに使用）</li>
        <li>表示名（任意）</li>
        <li>ソーシャルログイン（Google・GitHub・Microsoft）を利用した場合は、提供元から取得するメールアドレス・基本プロフィール</li>
        <li>有料プランをご利用の場合に、決済代行事業者（Stripe）が処理する決済情報。<strong>カード番号等を当方が保持・閲覧することはありません。</strong></li>
        <li>不正防止・障害対応のために基盤事業者が自動記録するアクセスログ</li>
      </ul>
      <p className="text-sm text-gray-500">
        作成されたマインドマップの内容も保管されます。第三者の個人情報や機微な情報を入力しないようご協力ください。
      </p>

      <h2 className="mt-6 text-lg font-semibold">2. 利用目的</h2>
      <ul className="ml-6 list-disc">
        <li>本サービスの提供および本人確認</li>
        <li>料金請求・収納</li>
        <li>不具合対応・不正利用の防止</li>
        <li>重要なお知らせのご連絡</li>
      </ul>

      <h2 className="mt-6 text-lg font-semibold">3. 第三者提供・業務委託</h2>
      <p>利用者本人の同意なく第三者に個人情報を提供することはありません。ただし、以下の場合を除きます。</p>
      <ul className="ml-6 list-disc">
        <li>法令に基づき開示が必要な場合</li>
        <li>本サービスの運営に必要な範囲で業務委託先（クラウドホスティング、決済代行 等）に取り扱わせる場合</li>
      </ul>

      <h2 className="mt-6 text-lg font-semibold">4. データの保管・暗号化</h2>
      <p>
        データは Supabase（PostgreSQL）に保管され、利用者本人のみアクセスできるよう保護されています。
        通信および保管時のデータは暗号化されます。
      </p>

      <h2 className="mt-6 text-lg font-semibold">5. 保存期間</h2>
      <p>
        登録情報・作成コンテンツは、アカウント削除の時点で削除します。アクセスログは、運用上必要な期間に限り保持します。
        ただし、法令により保存が義務付けられている情報はこの限りではありません。
      </p>

      <h2 className="mt-6 text-lg font-semibold">6. 外国にある第三者への提供（越境移転）</h2>
      <p>
        本サービスが利用する基盤事業者（クラウドホスティング・データベース・決済代行 等）は、日本国外にサーバーを
        設置している場合があり、その範囲で個人情報が国外に移転・保管されることがあります。これらは第三者機関による
        セキュリティ認証を取得した事業者です。
      </p>

      <h2 className="mt-6 text-lg font-semibold">7. Cookie等の利用</h2>
      <p>本サービスは、ログインセッションの維持等のために Cookie を使用します。利用者はブラウザ設定により Cookie を無効化できますが、本サービスの一部機能が利用できなくなる場合があります。</p>

      <h2 className="mt-6 text-lg font-semibold">8. 退会・データ削除</h2>
      <p>
        作成したマインドマップは、ダッシュボードからいつでも削除できます。アカウントおよび登録情報全体の削除を
        ご希望の場合は、特定商取引法に基づく表記に記載の連絡先へご連絡ください。確認のうえ、関連データ
        （プロフィール・作成コンテンツ・決済の顧客情報を含む）を削除します。法令により保存が義務付けられている
        情報は除きます。
      </p>

      <h2 className="mt-6 text-lg font-semibold">9. 漏えい時の対応</h2>
      <p>
        個人データの漏えい・滅失・毀損等が発生し、法令の要件に該当する場合は、個人情報保護委員会への報告および
        利用者本人への通知を速やかに行います。
      </p>

      <h2 className="mt-6 text-lg font-semibold">10. お問い合わせ</h2>
      <p>個人情報の取扱い・開示・訂正・削除に関するお問い合わせは、特定商取引法に基づく表記に記載の連絡先までご連絡ください。</p>
    </LegalShell>
  );
}
