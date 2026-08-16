import Link from "next/link";
import HeroMindmap from "./HeroMindmap";
import AiSection from "./AiSection";
import PricingSection from "./PricingSection";

// Public marketing landing page. Rendered at "/" for logged-out visitors.
// Palette follows Claude's warm identity: cream paper (#FAF9F5 / #F0EEE6),
// terracotta accent (#D97757), warm ink text. The hero holds an animated mind
// map (see HeroMindmap) that plays two presentation scenes once on load; the
// shared keyframe classes below (lp-edge / lp-node / lp-detail) drive it.

// The global layout locks <body> to 100dvh with overflow hidden, so this page
// owns its own scroll container.

// 事実として書けることだけを載せる方針:
//  - 利用者数・導入企業・受賞などの社会的証明はまだ存在しないため一切書かない。
//    代わりに「製品そのものを見せる」(HeroMindmap / AiSection) で証明の役割を担わせる。
//  - セキュリティ認証は本サービス自体では未取得。/legal/security の注記と表現を揃える。

// よくある質問。回答はすべて特商法表記・利用規約・プラン定義に書かれている事実に限る。
const FAQ: { q: string; a: string }[] = [
  {
    q: "いつでも解約できますか？",
    a: "はい。設定画面の「プランを管理」からいつでも解約できます。解約後は次回更新日以降、自動的に無料プランへ戻り、それ以降の課金は発生しません。",
  },
  {
    q: "無料プランのまま使い続けられますか？",
    a: "はい。無料プランに期限はありません。2つのマップと、月2回までの AI 生成をずっと無料で使えます。",
  },
  {
    q: "支払い方法は何が使えますか？",
    a: "クレジットカード（Stripe による決済）です。カード情報を DepsMind が保持することはありません。",
  },
  {
    q: "返金はできますか？",
    a: "デジタル商品の性質上、提供後の返金には対応していません。二重決済などのシステム不具合が生じた場合は、個別に対応いたします。",
  },
  {
    q: "AI 生成では何ができますか？",
    a: "選択しているノードの下に、主要・サブ・詳細の3階層を生成します。Word・PowerPoint・PDF などの資料を添えると、その内容を踏まえて生成します。Free は月2回、Pro は1日10回まで利用できます。",
  },
  {
    q: "インストールは必要ですか？",
    a: "不要です。モダンブラウザの最新版があれば、そのまま使い始められます。",
  },
];

export default function Landing() {
  return (
    <div className="h-[100dvh] overflow-y-auto bg-[#FAF9F5] text-[#1A1915]">
      <style>{`
        @keyframes lp-draw { to { stroke-dashoffset: 0; } }
        @keyframes lp-pop {
          0% { opacity: 0; transform: scale(.6); }
          100% { opacity: 1; transform: scale(1); }
        }
        @keyframes lp-rise {
          0% { opacity: 0; transform: translateY(14px); }
          100% { opacity: 1; transform: translateY(0); }
        }
        @keyframes lp-fade { from { opacity: 0; } to { opacity: 1; } }
        .lp-fade { animation: lp-fade .55s ease both var(--d, 0s); }
        .lp-edge {
          stroke-dasharray: 240;
          stroke-dashoffset: 240;
          animation: lp-draw .9s ease forwards var(--d, 0s);
        }
        .lp-node {
          transform-box: fill-box;
          transform-origin: center;
          animation: lp-pop .55s cubic-bezier(.34,1.56,.64,1) both var(--d, 0s);
        }
        .lp-rise { animation: lp-rise .7s ease both; }
        @media (prefers-reduced-motion: reduce) {
          .lp-edge, .lp-node, .lp-rise, .lp-fade { animation: none; stroke-dashoffset: 0; opacity: 1; transform: none; }
        }
      `}</style>

      {/* ── Header ─────────────────────────────────────────── */}
      <header className="sticky top-0 z-20 border-b border-[#Eceadf]/80 bg-[#FAF9F5]/85 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <span className="flex items-center gap-2 font-bold tracking-tight">
            <span className="grid h-7 w-7 place-items-center rounded-lg bg-[#D97757] text-sm text-white">D</span>
            DepsMind
          </span>
          <nav className="flex items-center gap-1 text-sm sm:gap-2">
            <Link href="#pricing" className="rounded-lg px-3 py-2 text-[#55534B] hover:bg-[#F0EEE6]">料金</Link>
            <Link href="/legal/security" className="hidden rounded-lg px-3 py-2 text-[#55534B] hover:bg-[#F0EEE6] sm:block">セキュリティ</Link>
            <Link href="/login" className="rounded-lg px-3 py-2 text-[#55534B] hover:bg-[#F0EEE6]">ログイン</Link>
            <Link
              href="/login"
              className="rounded-lg bg-[#D97757] px-4 py-2 font-medium text-white transition-colors hover:bg-[#C2613F]"
            >
              無料ではじめる
            </Link>
          </nav>
        </div>
      </header>

      {/* ── Hero ───────────────────────────────────────────── */}
      <section className="relative overflow-hidden">
        <div
          className="pointer-events-none absolute inset-0 -z-10"
          style={{ background: "radial-gradient(60% 55% at 70% 20%, #F4E4DC 0%, rgba(244,228,220,0) 60%)" }}
        />
        <div className="mx-auto grid max-w-6xl items-center gap-10 px-6 py-16 sm:py-24 lg:grid-cols-2">
          {/* Copy */}
          <div className="lp-rise">
            <span className="inline-flex items-center gap-2 rounded-full border border-[#E6D8CF] bg-[#FBF1EC] px-3 py-1 text-xs font-medium text-[#C2613F]">
              FDE（フォワードデプロイドエンジニア）のための道具
            </span>
            <h1 className="mt-5 text-4xl font-bold leading-tight tracking-tight sm:text-5xl">
              顧客の業務を、<br className="hidden sm:block" />
              その場で<span className="text-[#D97757]">構造</span>にする。
            </h1>
            <p className="mt-5 max-w-md text-lg leading-relaxed text-[#55534B]">
              打合せで聞き取った内容を、聞きながら図に起こす。認識のズレはその場で潰れ、
              持ち帰る宿題が減ります。ブラウザだけで動きます。
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                href="/login"
                className="rounded-xl bg-[#D97757] px-6 py-3 font-medium text-white shadow-sm transition-colors hover:bg-[#C2613F]"
              >
                無料ではじめる
              </Link>
              <Link
                href="#pricing"
                className="rounded-xl border border-[#E0DCCF] bg-white px-6 py-3 font-medium text-[#1A1915] transition-colors hover:bg-[#F5F3EC]"
              >
                料金を見る
              </Link>
            </div>
            <p className="mt-4 text-sm text-[#8B897F]">
              クレジットカード不要 ・ 2つのマップまで無料 ・ Pro は月 ¥500（年払いなら実質 ¥417/月）
            </p>
          </div>

          {/* Animated mind map — cycles between two presentation scenes (see HeroMindmap) */}
          <div className="lp-rise">
            <HeroMindmap />
          </div>
        </div>
      </section>

      {/* ── なぜ伝わるのか（構造の理解 → ドリルダウン） ─────────
          以前は「なぜ伝わるのか」と「伝わらないコスト」で同じ主張を二度していたので、
          構造を理解することの重要性を軸に一本化した。 */}
      <section className="mx-auto max-w-6xl px-6 py-16 sm:py-20">
        <div className="mx-auto max-w-2xl text-center">
          <span className="text-sm font-medium text-[#C2613F]">なぜ、構造が要るのか</span>
          <h2 className="mt-3 text-3xl font-bold leading-snug tracking-tight sm:text-4xl">
            顧客の説明と、現場の実態は<br className="sm:hidden" />ずれている。
          </h2>
          <p className="mt-5 text-lg leading-relaxed text-[#55534B]">
            顧客先に入って最初にやるのは、相手の業務を描き出すことです。ところが、打合せで語られる手順と、
            実際のデータやシステムの動き方は食い違う——FDE が必ずぶつかる壁です。
            そのズレに気づくには、事実を並べるだけでは足りません。必要なのは
            <span className="text-[#1A1915]">事実の量ではなく、事実どうしのつながり＝構造</span>。
            構造が見えてはじめて、「その手順だと、この数字が合わなくなりませんか」と踏み込めます。
          </p>
        </div>

        {/* 3つの効き目（構造が見えると何が変わるか） */}
        <div className="mt-12 grid gap-5 sm:grid-cols-3">
          {[
            { title: "構造が見えると、ズレに気づける", body: "並べただけでは分からない上下関係や依存関係が、線でつながった図として目に見えます。" },
            { title: "掘り下げても、話を見失わない", body: "大きな項目から細かい項目へ順にたどるので、今どこの話をしているかが常に分かります。" },
            { title: "聞けていないことが、分かる", body: "図にすると、埋まっていない項目が空欄として現れます。その場で追加の質問ができます。" },
          ].map((p) => (
            <div key={p.title} className="rounded-2xl border border-[#ECE9DE] bg-white p-6">
              <h3 className="font-semibold text-[#1A1915]">{p.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-[#55534B]">{p.body}</p>
            </div>
          ))}
        </div>

        {/* 使われる場面 */}
        <div className="mt-6 flex flex-wrap justify-center gap-2 text-sm text-[#6F6E66]">
          {["業務ヒアリング", "現行フローの棚卸し", "要件定義", "提案・説明", "引き継ぎ・オンボーディング"].map((t) => (
            <span key={t} className="rounded-full border border-[#E6E2D6] bg-[#F7F5EE] px-4 py-1.5">{t}</span>
          ))}
        </div>

        {/* クライマックス */}
        <div className="mt-14 rounded-3xl bg-[#1A1915] px-8 py-12 text-center sm:px-12 sm:py-16">
          <h3 className="text-2xl font-bold leading-snug text-[#FAF9F5] sm:text-3xl">
            複雑な話ほど、<br className="hidden sm:block" />
            <span className="text-[#E89B7E]">一枚の図</span>が効く。
          </h3>
          <p className="mx-auto mt-5 max-w-xl leading-relaxed text-[#C9C6BB]">
            全体像を見せてから、必要なところだけ開く。相手は話を見失わず、こちらは聞き落としません。
            DepsMind は、顧客の業務を整理してそのまま共有するための道具です。
          </p>
          <Link
            href="/login"
            className="mt-8 inline-block rounded-xl bg-[#D97757] px-7 py-3.5 font-medium text-white transition-colors hover:bg-[#C2613F]"
          >
            無料ではじめる
          </Link>
        </div>
      </section>

      {/* ── AI 生成 ─────────────────────────────────────────── */}
      <section className="bg-[#F0EEE6]">
        <div className="mx-auto max-w-6xl px-6 py-16 sm:py-20">
          <div className="mx-auto max-w-2xl text-center">
            <span className="text-sm font-medium text-[#C2613F]">AI でノード生成</span>
            <h2 className="mt-3 text-3xl font-bold leading-snug tracking-tight sm:text-4xl">
              最初のたたき台は、AI がつくる。
            </h2>
            <p className="mt-5 text-lg leading-relaxed text-[#55534B]">
              テーマを一行書けば、選んだノードの下に主要・サブ・詳細の3階層が生成されます。
              詳細ノードには、その業界では当たり前すぎて説明されない中身まで具体的に書き出されるので、
              <span className="text-[#1A1915]">初めて入る現場でも、その場で踏み込んだ質問ができます</span>。
            </p>
          </div>

          <div className="mt-12">
            <AiSection />
          </div>

          <div className="mt-8 grid gap-5 sm:grid-cols-3">
            {[
              { title: "選んだノードの下に足す", body: "既存のノードには手を加えません。今いる場所から、必要な分だけ広げられます。" },
              { title: "手元の資料を根拠にできる", body: "Word・PowerPoint・PDF を添えると、その内容を踏まえて生成します。" },
              { title: "Free でも試せる", body: "無料プランで月2回。使い込むなら Pro で1日10回まで。" },
            ].map((f) => (
              <div key={f.title} className="rounded-2xl border border-[#E4E1D5] bg-white p-6">
                <h3 className="font-semibold text-[#1A1915]">{f.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-[#55534B]">{f.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Features ───────────────────────────────────────── */}
      <section>
        <div className="mx-auto max-w-6xl px-6 py-16 sm:py-20">
          <h2 className="text-center text-3xl font-bold tracking-tight">打合せのスピードに、ついてくる</h2>
          <p className="mx-auto mt-3 max-w-xl text-center text-[#55534B]">
            余計な操作はいりません。話を聞きながら、そのまま書き足すだけ。
          </p>
          <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { icon: "✦", title: "直感的な操作", body: "クリックでノードを追加、ドラッグで並べ替え。マウスだけで書き進められます。", pro: false },
              { icon: "↗", title: "共有でコラボ", body: "リンクひとつでチームに共有。同じマップを一緒に編集できます。", pro: true },
              { icon: "⟲", title: "バージョン履歴", body: "いつでも過去の状態に戻せます。思い切って書き換えられます。", pro: true },
              { icon: "⤓", title: "自由に書き出し", body: "PNG・PDF・JSON でエクスポート。資料にも、バックアップにも。", pro: true },
            ].map((f) => (
              <div
                key={f.title}
                className="rounded-2xl border border-[#E4E1D5] bg-white p-6 transition-shadow hover:shadow-[0_14px_40px_-20px_rgba(120,80,50,0.4)]"
              >
                <div className="flex items-start justify-between">
                  <div className="grid h-10 w-10 place-items-center rounded-xl bg-[#FBF1EC] text-lg text-[#D97757]">{f.icon}</div>
                  {f.pro && (
                    <span className="rounded-full border border-[#E6D8CF] bg-[#FBF1EC] px-2.5 py-1 text-[11px] font-semibold text-[#C2613F]">
                      Pro
                    </span>
                  )}
                </div>
                <h3 className="mt-4 font-semibold">{f.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-[#55534B]">{f.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── 料金 ───────────────────────────────────────────── */}
      <section id="pricing" className="scroll-mt-20 bg-[#F0EEE6]">
        <div className="mx-auto max-w-5xl px-6 py-16 sm:py-20">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">無料ではじめて、必要になったら Pro へ</h2>
            <p className="mt-4 leading-relaxed text-[#55534B]">
              まずは無料で2つのマップを。マップを増やしたい、共有したい、書き出したい——
              そうなったときに、月 ¥500（年払いなら実質 ¥417）で開放できます。
            </p>
          </div>

          <PricingSection />

          <p className="mt-8 text-center text-sm text-[#8B897F]">
            価格はすべて税込。いつでも解約でき、次回更新日以降の課金は発生しません。
          </p>
        </div>
      </section>

      {/* ── FAQ ────────────────────────────────────────────── */}
      <section className="mx-auto max-w-3xl px-6 py-16 sm:py-20">
        <h2 className="text-center text-3xl font-bold tracking-tight">よくある質問</h2>
        <div className="mt-10 divide-y divide-[#ECE9DE] overflow-hidden rounded-2xl border border-[#ECE9DE] bg-white">
          {FAQ.map((f) => (
            <details key={f.q} className="group px-6 py-5">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium text-[#1A1915]">
                {f.q}
                <span className="shrink-0 text-[#C2613F] transition-transform group-open:rotate-45">＋</span>
              </summary>
              <p className="mt-3 text-sm leading-relaxed text-[#55534B]">{f.a}</p>
            </details>
          ))}
        </div>
        <p className="mt-6 text-center text-sm text-[#8B897F]">
          <Link href="/legal/tokushou" className="underline-offset-2 hover:underline">特定商取引法に基づく表記</Link>
          {" ・ "}
          <Link href="/legal/terms" className="underline-offset-2 hover:underline">利用規約</Link>
        </p>
      </section>

      {/* ── 権威性・信頼性（Authority） ───────────────────────── */}
      <section className="bg-[#F0EEE6]">
        <div className="mx-auto max-w-6xl px-6 py-16 sm:py-20">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-3xl font-bold tracking-tight">安心して、業務で使える。</h2>
            <p className="mt-4 leading-relaxed text-[#55534B]">
              大切な情報を扱うからこそ、セキュリティは妥協していません。
            </p>
          </div>
          <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                title: "国際標準に沿った運用方針",
                body: "ISO/IEC 27001 の考え方に準拠した方針で設計・運用しています（本サービス自体が認証を取得しているものではありません）。",
              },
              {
                title: "認証を受けた基盤の上で運用",
                body: "第三者認証（SOC 2・ISO 27001 等）を取得したクラウド基盤を利用しています（認証は基盤事業者のものです）。",
              },
              { title: "あなたのデータを保護", body: "本人と、明示的に許可した相手だけがアクセスできるよう保護しています。" },
              { title: "カード情報を持たない", body: "決済は PCI DSS に準拠した決済代行を通じて処理され、当サービスはカード情報を保持しません。" },
            ].map((t) => (
              <div key={t.title} className="rounded-2xl border border-[#E4E1D5] bg-white p-6">
                <h3 className="font-semibold text-[#1A1915]">{t.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-[#55534B]">{t.body}</p>
              </div>
            ))}
          </div>
          <div className="mt-8 text-center">
            <Link href="/legal/security" className="text-sm font-medium text-[#C2613F] underline-offset-2 hover:underline">
              セキュリティへの取り組みを見る →
            </Link>
          </div>
        </div>
      </section>

      {/* ── Final CTA ──────────────────────────────────────── */}
      <section className="mx-auto max-w-6xl px-6 pb-20 pt-16 text-center">
        <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">最初のマップを、いま。</h2>
        <p className="mx-auto mt-4 max-w-md text-[#55534B]">登録は30秒。次の打合せから使えます。</p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/login"
            className="rounded-xl bg-[#D97757] px-8 py-3.5 font-medium text-white shadow-sm transition-colors hover:bg-[#C2613F]"
          >
            無料ではじめる
          </Link>
          <Link
            href="#pricing"
            className="rounded-xl border border-[#E0DCCF] bg-white px-8 py-3.5 font-medium text-[#1A1915] transition-colors hover:bg-[#F5F3EC]"
          >
            Pro の内容を見る
          </Link>
        </div>
        <p className="mt-4 text-sm text-[#8B897F]">クレジットカード不要 ・ 無料プランに期限はありません</p>
      </section>

      {/* ── Footer ─────────────────────────────────────────── */}
      <footer className="border-t border-[#ECE9DE]">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-6 py-8 text-sm text-[#8B897F] sm:flex-row">
          <span className="flex items-center gap-2 font-semibold text-[#55534B]">
            <span className="grid h-5 w-5 place-items-center rounded-md bg-[#D97757] text-xs text-white">D</span>
            DepsMind
          </span>
          <nav className="flex flex-wrap justify-center gap-4">
            <Link href="/pricing" className="hover:text-[#1A1915]">料金</Link>
            <Link href="/legal/security" className="hover:text-[#1A1915]">セキュリティ</Link>
            <Link href="/legal/terms" className="hover:text-[#1A1915]">利用規約</Link>
            <Link href="/legal/privacy" className="hover:text-[#1A1915]">プライバシー</Link>
            <Link href="/legal/tokushou" className="hover:text-[#1A1915]">特商法表記</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
