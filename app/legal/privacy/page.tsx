import LegalShell from "@/components/layout/LegalShell";

export const metadata = { title: "プライバシーポリシー — Mindmap" };

export default function PrivacyPage() {
  return (
    <LegalShell title="プライバシーポリシー">
      <p className="text-xs text-gray-400">最終更新日: 2026-01-01</p>

      <h2 className="mt-6 text-lg font-semibold">1. 取得する個人情報</h2>
      <ul className="ml-6 list-disc">
        <li>メールアドレス（アカウント作成時）</li>
        <li>表示名（任意）</li>
        <li>Google ログインを利用した場合は、Google アカウントから提供されるメールアドレス・基本プロフィール</li>
        <li>有料プランをご利用の場合は、決済代行事業者（Stripe）に必要な範囲の決済情報</li>
        <li>サービス改善のためのアクセスログ・操作ログ</li>
      </ul>

      <h2 className="mt-6 text-lg font-semibold">2. 利用目的</h2>
      <ul className="ml-6 list-disc">
        <li>本サービスの提供および本人確認</li>
        <li>料金請求・収納</li>
        <li>サービス改善および新機能の開発</li>
        <li>利用規約違反への対応</li>
        <li>重要なお知らせのご連絡</li>
      </ul>

      <h2 className="mt-6 text-lg font-semibold">3. 第三者提供</h2>
      <p>利用者本人の同意なく第三者に個人情報を提供することはありません。ただし、以下の場合を除きます。</p>
      <ul className="ml-6 list-disc">
        <li>法令に基づき開示が必要な場合</li>
        <li>本サービスの運営に必要な範囲で業務委託先（クラウドホスティング、決済代行 等）に提供する場合</li>
      </ul>

      <h2 className="mt-6 text-lg font-semibold">4. データの保管</h2>
      <p>本サービスのデータは、Supabase（PostgreSQL）に保管されます。データは利用者本人のみアクセスできるよう Row Level Security により保護されています。</p>

      <h2 className="mt-6 text-lg font-semibold">5. Cookie等の利用</h2>
      <p>本サービスは、ログインセッションの維持等のために Cookie を使用します。利用者はブラウザ設定により Cookie を無効化できますが、本サービスの一部機能が利用できなくなる場合があります。</p>

      <h2 className="mt-6 text-lg font-semibold">6. 退会・データ削除</h2>
      <p>利用者は、ダッシュボードからアカウントを削除することにより、登録した個人情報および作成したコンテンツの削除を求めることができます。ただし、法令に基づき保存が義務付けられている情報は除きます。</p>

      <h2 className="mt-6 text-lg font-semibold">7. お問い合わせ</h2>
      <p>個人情報の取扱いに関するお問い合わせは、サイト内の問い合わせフォームよりご連絡ください。</p>
    </LegalShell>
  );
}
