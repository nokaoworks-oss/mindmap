import LegalShell from "@/components/layout/LegalShell";

export const metadata = { title: "特定商取引法に基づく表記 — Mindmap" };

// Placeholder — replace bracketed values with the operator's actual information
// before opening sign-ups. Required for Stripe activation under Japanese e-commerce law.
export default function TokushouPage() {
  return (
    <LegalShell title="特定商取引法に基づく表記">
      <p className="text-xs text-gray-400">最終更新日: 2026-01-01</p>

      <table className="mt-6 w-full border-collapse text-sm">
        <tbody className="[&_th]:bg-gray-50 [&_th]:p-3 [&_th]:text-left [&_th]:align-top [&_th]:w-40 [&_td]:p-3 [&_td]:align-top [&_th]:border [&_td]:border [&_th]:border-gray-200 [&_td]:border-gray-200">
          <tr>
            <th>販売事業者名</th>
            <td>（運営者の氏名または法人名を記載してください）</td>
          </tr>
          <tr>
            <th>所在地</th>
            <td>（運営者の所在地を記載してください）</td>
          </tr>
          <tr>
            <th>連絡先</th>
            <td>（連絡可能なメールアドレス）<br />電話番号は、請求のあった場合に遅滞なく開示します。</td>
          </tr>
          <tr>
            <th>運営責任者</th>
            <td>（運営責任者氏名）</td>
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
            <th>返品・キャンセル</th>
            <td>商品の性質上、決済後の返金には対応しておりません。次回更新日までに解約手続きを行うことで、以降の課金は発生しません。</td>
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
