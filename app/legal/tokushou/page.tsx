import LegalShell from "@/components/layout/LegalShell";

export const metadata = { title: "特定商取引法に基づく表記 — Mindmap" };

// 個人事業として運営する想定。特商法では、消費者からの請求に応じて遅滞なく開示することを条件に、
// 広告上で氏名・住所・電話番号の表示を省略できる（個人がネット販売する際に広く用いられる方式）。
// 連絡先メールは独自ドメイン取得後に下記へ掲載する。実販売開始前に、この運用で自身の状況を
// 満たすかを確認すること。
export default function TokushouPage() {
  return (
    <LegalShell title="特定商取引法に基づく表記">
      <p className="text-xs text-gray-400">最終更新日: 2026-06-19</p>

      <table className="mt-6 w-full border-collapse text-sm">
        <tbody className="[&_th]:bg-gray-50 [&_th]:p-3 [&_th]:text-left [&_th]:align-top [&_th]:w-40 [&_td]:p-3 [&_td]:align-top [&_th]:border [&_td]:border [&_th]:border-gray-200 [&_td]:border-gray-200">
          <tr>
            <th>販売事業者</th>
            <td>個人事業として運営しています。事業者の氏名は、ご請求があった場合に遅滞なく開示します。</td>
          </tr>
          <tr>
            <th>所在地</th>
            <td>ご請求があった場合に遅滞なく開示します。</td>
          </tr>
          <tr>
            <th>連絡先</th>
            <td>お問い合わせ用メールアドレスは、準備が整い次第このページに掲載します。<br />電話番号は、ご請求があった場合に遅滞なく開示します。</td>
          </tr>
          <tr>
            <th>運営責任者</th>
            <td>ご請求があった場合に遅滞なく開示します。</td>
          </tr>
          <tr>
            <th>販売価格</th>
            <td>各プランの価格は、料金ページに表示の通り（税込）</td>
          </tr>
          <tr>
            <th>商品代金以外の料金</th>
            <td>本サービスの利用に必要なインターネット接続料・通信料は利用者の負担となります。</td>
          </tr>
          <tr>
            <th>支払方法</th>
            <td>クレジットカード（Stripe を利用）</td>
          </tr>
          <tr>
            <th>支払時期</th>
            <td>各プランお申し込み時、および月次自動更新時に決済</td>
          </tr>
          <tr>
            <th>商品の引渡時期</th>
            <td>決済完了後、即時にプラン機能が有効になります。</td>
          </tr>
          <tr>
            <th>返金・キャンセル</th>
            <td>
              デジタル商品の性質上、提供後の返金には対応しておりません。
              ただし、二重決済などのシステム不具合が発生した場合は、個別に対応いたします。
              なお、次回更新日までに解約手続きを行うことで、以降の課金は発生しません。
            </td>
          </tr>
          <tr>
            <th>動作環境</th>
            <td>各種モダンブラウザの最新版</td>
          </tr>
        </tbody>
      </table>
    </LegalShell>
  );
}
