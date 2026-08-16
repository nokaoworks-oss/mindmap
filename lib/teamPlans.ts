// 法人プラン（ビジネス / エンタープライズ）の表示用定義。
//
// あえて lib/plans.ts の PLANS には入れていない。あちらは権限判定のための型で、
// PlanId を増やすと canExport / aiLimitFor など全ての分岐に波及する。
// 法人プランは Stripe を通さず、契約後に対象アカウントへ手動で pro を付与して
// 権限を与える運用なので、コード上は「料金ページに何を出すか」だけあればよい。
// 席管理を自動化する段階になったら、そのとき PLANS 側へ移すこと。

export const CONTACT_EMAIL = "nokaoworks@gmail.com";

export interface TeamPlan {
  id: "business" | "enterprise";
  name: string;
  price: string;
  priceNote: string;
  // 初期費用は priceNote に混ぜず独立させる。混ぜると狭い画面で
  // 「＋」だけが価格行の末尾に取り残されて読めなくなる。
  setupFee?: string;
  summary: string;
  // 2枚のカードで同じ順・同じラベルを並べ、横に読めば比較になるようにする。
  rows: { label: string; value: string }[];
  featured: boolean;
}

// 「Pro の全機能」でまとめている中身: 共有リンク / バージョン履歴 / 書き出し / 読み込み / 全テーマ / 共同編集。
// 個別に並べると法人の判断材料（席・AI枠・伴走）が埋もれるため、ここでは1行に畳む。
export const TEAM_PLANS: TeamPlan[] = [
  {
    id: "business",
    name: "ビジネス",
    price: "¥10,000",
    priceNote: "/ 月（税込）",
    summary: "チームで使う。ソフトウェアのみのプランです。",
    rows: [
      { label: "席数", value: "5席" },
      { label: "マップ数", value: "無制限" },
      { label: "AI でノード生成", value: "1日10回／席" },
      { label: "AI枠の優先", value: "—" },
      { label: "Pro の全機能", value: "対応" },
      { label: "支払方法", value: "カード／請求書" },
      { label: "導入伴走（初期）", value: "—" },
      { label: "継続伴走（月次）", value: "—" },
    ],
    featured: false,
  },
  {
    id: "enterprise",
    name: "エンタープライズ",
    price: "¥50,000〜",
    priceNote: "/ 月（税込）",
    setupFee: "＋ 初期導入費 ¥150,000（税込・初回のみ）",
    summary: "月に1回、打合せに同席して業務を構造化します。差額はその時間です。",
    rows: [
      { label: "席数", value: "20席" },
      { label: "マップ数", value: "無制限" },
      { label: "AI でノード生成", value: "1日30回／席" },
      { label: "AI枠の優先", value: "混雑時も停止しない" },
      { label: "Pro の全機能", value: "対応" },
      { label: "支払方法", value: "請求書（銀行振込）" },
      { label: "導入伴走（初期）", value: "3人日" },
      { label: "継続伴走（月次）", value: "月1回・同席" },
    ],
    featured: true,
  },
];

// 問い合わせは mailto で受ける。フォーム＋送信基盤を用意すると API・スパム対策・
// メール送信の費用が新たに要るが、最初の商談は個別に会って始まる想定なので、
// ここでは「会った後の相手が連絡先に困らない」ことだけ満たせばよい。
// 問い合わせが自然発生するようになったら、フォーム＋保存に切り替える。
export function mailtoFor(plan: TeamPlan): string {
  const subject = `【DepsMind】${plan.name}プランの相談`;
  const body = [
    "以下をご記入のうえ送信してください。",
    "",
    "会社名：",
    "ご担当者名：",
    "想定利用人数：",
    "構造化したい業務：",
    "ご希望の開始時期：",
    "",
    "ご質問・ご要望：",
    "",
  ].join("\n");
  return `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
