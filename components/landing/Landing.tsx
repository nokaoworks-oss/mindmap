import Link from "next/link";
import HeroMindmap from "./HeroMindmap";
import AiSection from "./AiSection";
import PricingSection from "./PricingSection";

// Public marketing landing page. Rendered at "/" for logged-out visitors.
// 配色はスカイブルー → ペリウィンクル → ピンクのグラデーション基調（黒は使わない）。
// 色は app/globals.css の @theme に集約してあるので、ここには HEX を直書きしない
// （paper / ink / accent などのトークン名で参照する）。
// ヒーローには HeroMindmap のアニメーションが入り、
// 下の keyframe クラス（lp-edge / lp-node / lp-rise / lp-fade）がそれを動かす。

// The global layout locks <body> to 100dvh with overflow hidden, so this page
// owns its own scroll container.

// 事実として書けることだけを載せる方針:
//  - 利用者数・導入企業・受賞などの社会的証明はまだ存在しないため一切書かない。
//    代わりに「製品そのものを見せる」(HeroMindmap / AiSection) で証明の役割を担わせる。
//  - セキュリティ認証は本サービス自体では未取得。/legal/security の注記と表現を揃える。

// よくある質問。回答はすべて特商法表記・利用規約・セキュリティページ・プラン定義に
// 書かれている事実に限る。
const FAQ: { q: string; a: React.ReactNode }[] = [
  {
    q: "いつでも解約できますか？",
    a: "はい。設定画面の「プランを管理」からいつでも解約できます。解約後は次回更新日以降、自動的に無料プランへ戻り、それ以降の課金は発生しません。",
  },
  {
    q: "無料プランのまま使い続けられますか？",
    a: "はい。無料プランに期限はありません。2つのマップをずっと無料で使えます。AI 生成はお試しとして2回まで利用できます（回数のリセットはありません）。",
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
    a: "選択しているノードの下に、主要・サブ・詳細の3階層を生成します。手元の資料ファイルを添えると、その内容を踏まえて生成します（対応形式はアップロード画面で確認できます）。Free はお試しで2回まで、Pro は1日10回まで利用できます。",
  },
  {
    q: "顧客の業務情報を入力しても大丈夫ですか？",
    a: (
      <>
        データは、本人と明示的に許可した相手だけがアクセスできるよう保護しています。保管・通信ともに暗号化し、
        第三者認証を取得したクラウド基盤の上で運用しています。決済代行を利用しているため、カード情報を当サービスが保持することもありません。詳しくは{" "}
        <Link href="/legal/security" className="text-accent-hover underline-offset-2 hover:underline">
          セキュリティへの取り組み
        </Link>
        {" "}をご覧ください。
      </>
    ),
  },
  {
    q: "インストールは必要ですか？",
    a: "不要です。モダンブラウザの最新版があれば、そのまま使い始められます。",
  },
];

export default function Landing() {
  return (
    <div className="page-gradient h-[100dvh] overflow-y-auto text-ink">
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
      {/* 追従ヘッダーは半透明にして、背後のグラデーションを透けさせる
          （不透明にすると、ここだけ色が途切れて帯に見える）。 */}
      <header className="sticky top-0 z-20 border-b border-white/50 bg-white/55 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <span className="flex items-center gap-2 font-bold tracking-tight">
            <span className="grid h-7 w-7 place-items-center rounded-lg brand-mark text-sm text-white">D</span>
            DepsMind
          </span>
          <nav className="flex items-center gap-1 text-sm sm:gap-2">
            <Link href="#pricing" className="rounded-lg px-3 py-2 text-body hover:bg-paper-alt">料金</Link>
            <Link href="/legal/security" className="hidden rounded-lg px-3 py-2 text-body hover:bg-paper-alt sm:block">セキュリティ</Link>
            <Link href="/login" className="rounded-lg px-3 py-2 text-body hover:bg-paper-alt">ログイン</Link>
            <Link
              href="/login"
              className="rounded-lg bg-accent px-4 py-2 font-medium text-white transition-colors hover:bg-accent-hover"
            >
              無料ではじめる
            </Link>
          </nav>
        </div>
      </header>

      {/* ── Hero ───────────────────────────────────────────── */}
      {/* 背景はページ全体のグラデーション（.page-gradient）が担うので、
          ヒーロー独自の重ね塗りは持たない。 */}
      <section>
        <div className="mx-auto grid max-w-6xl items-center gap-10 px-6 py-16 sm:py-24 lg:grid-cols-2">
          {/* Copy */}
          <div className="lp-rise">
            {/* ファーストビューは「何のツールか」が一目で分かることが最優先。
                打合せに限定した書き方をすると利用シーンが狭く見えるので、
                ラベル・見出し・本文とも場面を特定しない言い方にしてある。 */}
            <p className="text-sm font-semibold tracking-wide text-accent-hover">業務を構造化するツール</p>
            <h1 className="mt-3 text-4xl font-bold leading-tight tracking-tight sm:text-5xl">
              考えがまとまらないのは、<br className="hidden sm:block" />
              <span className="text-accent">構造</span>がないから。
            </h1>
            <p className="mt-5 max-w-md text-lg leading-relaxed text-body">
              事実をいくら集めても、つながりが見えなければ理解にはなりません。
              思考を構造化することで、自分と相手との理解の違いに気づき、
              <span className="text-ink">全体像が掴めます</span>。
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                href="/login"
                className="rounded-xl bg-accent px-6 py-3 font-medium text-white shadow-sm transition-colors hover:bg-accent-hover"
              >
                無料ではじめる
              </Link>
              <Link
                href="#pricing"
                className="rounded-xl border border-line-strong bg-white px-6 py-3 font-medium text-ink transition-colors hover:bg-hover"
              >
                料金を見る
              </Link>
            </div>
            <p className="mt-4 text-sm text-muted">
              クレジットカード不要 ・ 2つのマップまで無料 ・ Pro は月 ¥500〜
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
          <span className="text-sm font-medium text-accent-hover">なぜ、構造が要るのか</span>
          <h2 className="mt-3 text-3xl font-bold leading-snug tracking-tight sm:text-4xl">
            顧客の説明と、現場の実態は<br className="sm:hidden" />ずれている。
          </h2>
          <p className="mt-5 text-lg leading-relaxed text-body">
            顧客先に入って最初にやるのは、相手の業務を描き出すことです。ところが、打合せで語られる手順と、
            実際のデータやシステムの動き方は食い違う——顧客の業務を聞き取って形にする仕事なら、
            誰もが経験のある壁です。
            そのズレに気づくには、事実を並べるだけでは足りません。必要なのは
            <span className="text-ink">事実の量ではなく、事実どうしのつながり＝構造</span>。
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
            <div key={p.title} className="rounded-2xl border border-line bg-white p-6">
              <h3 className="font-semibold text-ink">{p.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-body">{p.body}</p>
            </div>
          ))}
        </div>

        {/* 使われる場面 */}
        <div className="mt-6 flex flex-wrap justify-center gap-2 text-sm text-muted">
          {["業務ヒアリング", "現行フローの棚卸し", "要件定義", "提案・説明", "引き継ぎ・オンボーディング"].map((t) => (
            <span key={t} className="rounded-full border border-line-strong bg-hover px-4 py-1.5">{t}</span>
          ))}
        </div>

      </section>

      {/* ── AI 生成 ─────────────────────────────────────────── */}
      {/* セクションごとの背景の塗り分けはやめた。ページ全体を 1 本のグラデーションが
          流れるので、帯で区切ると流れが途切れる。区切りは白いカードと余白が担う。 */}
      <section>
        <div className="mx-auto max-w-6xl px-6 py-16 sm:py-20">
          <div className="mx-auto max-w-2xl text-center">
            <span className="text-sm font-medium text-accent-hover">AI でノード生成</span>
            <h2 className="mt-3 text-3xl font-bold leading-snug tracking-tight sm:text-4xl">
              最初のたたき台は、AI がつくる。
            </h2>
            <p className="mt-5 text-lg leading-relaxed text-body">
              整理したいことを書けば、選んだノードの下に主要・サブ・詳細の3階層が生成されます。
              詳細ノードには、その業界では当たり前すぎて説明されない中身まで具体的に書き出されるので、
              <span className="text-ink">初めて入る現場でも、その場で踏み込んだ質問ができます</span>。
            </p>
          </div>

          <div className="mt-12">
            <AiSection />
          </div>

          <div className="mt-8 grid gap-5 sm:grid-cols-3">
            {[
              { title: "選んだノードの下に足す", body: "既存のノードには手を加えません。今いる場所から、必要な分だけ広げられます。" },
              { title: "手元の資料を根拠にできる", body: "打合せ資料や仕様書をそのまま添付。中身を読み取って、それを踏まえた内容を生成します。" },
              { title: "Free でも試せる", body: "無料プランでお試し2回。使い込むなら Pro で1日10回まで。" },
            ].map((f) => (
              <div key={f.title} className="rounded-2xl border border-line bg-white p-6">
                <h3 className="font-semibold text-ink">{f.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-body">{f.body}</p>
              </div>
            ))}
          </div>

          {/* ヒーローから次の CTA まで距離が空くので、読み終わった位置に一つ置く */}
          <div className="mt-8 text-center">
            <Link
              href="/login"
              className="inline-block rounded-xl bg-accent px-6 py-3 font-medium text-white transition-colors hover:bg-accent-hover"
            >
              無料で試してみる
            </Link>
          </div>
        </div>
      </section>

      {/* ── Features ───────────────────────────────────────── */}
      <section>
        <div className="mx-auto max-w-6xl px-6 py-16 sm:py-20">
          <div className="mx-auto max-w-2xl text-center">
            <span className="text-sm font-medium text-accent-hover">できること</span>
            <h2 className="mt-3 text-3xl font-bold tracking-tight">打合せのスピードに、ついてくる</h2>
            <p className="mt-4 leading-relaxed text-body">
              余計な操作はいりません。話を聞きながら、そのまま書き足すだけ。
            </p>
          </div>
          <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { icon: "✦", title: "直感的な操作", body: "クリックでノードを追加、ドラッグで並べ替え。マウスだけで書き進められます。", pro: false },
              { icon: "↗", title: "共有でコラボ", body: "リンクひとつでチームに共有。同じマップを一緒に編集できます。", pro: true },
              { icon: "⟲", title: "バージョン履歴", body: "いつでも過去の状態に戻せます。思い切って書き換えられます。", pro: true },
              { icon: "⤓", title: "自由に書き出し", body: "画像・文書・テキストの各形式で書き出せます。資料にも、バックアップにも。", pro: true },
            ].map((f) => (
              <div
                key={f.title}
                className="rounded-2xl border border-line bg-white p-6 transition-shadow hover:shadow-[0_14px_40px_-20px_rgba(70,75,120,0.4)]"
              >
                <div className="flex items-start justify-between">
                  <div className="grid h-10 w-10 place-items-center rounded-xl bg-accent-soft text-lg text-accent">{f.icon}</div>
                  {f.pro && (
                    <span className="rounded-full border border-accent-line bg-accent-soft px-2.5 py-1 text-[11px] font-semibold text-accent-hover">
                      Pro
                    </span>
                  )}
                </div>
                <h3 className="mt-4 font-semibold">{f.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-body">{f.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── クライマックス（クロージング直前に感情の山を置く） ───── */}
      <section className="mx-auto max-w-6xl px-6 pb-4">
        {/* 黒帯はやめ、テーマのグラデーションそのものを面にする（.brand-panel）。
            向きと停止位置はページ・ロゴと共通で、濃さだけが違う。
            淡い面なので文字は濃い側（panel-ink / panel-body）を載せる。 */}
        <div className="brand-panel rounded-3xl px-8 py-12 text-center sm:px-12 sm:py-16">
          <h3 className="text-2xl font-bold leading-snug text-panel-ink sm:text-3xl">
            複雑な話ほど、<br className="hidden sm:block" />
            <span className="text-panel-accent">一枚の図</span>が効く。
          </h3>
          <p className="mx-auto mt-5 max-w-xl leading-relaxed text-panel-body">
            全体像を見せてから、必要なところだけ開く。相手は話を見失わず、こちらは聞き落としません。
            DepsMind は、顧客の業務を整理してそのまま共有するための道具です。
          </p>
          <Link
            href="/login"
            className="mt-8 inline-block rounded-xl bg-accent px-7 py-3.5 font-medium text-white transition-colors hover:bg-accent-hover"
          >
            無料ではじめる
          </Link>
        </div>
      </section>

      {/* ── 料金 ───────────────────────────────────────────── */}
      <section id="pricing" className="scroll-mt-20">
        <div className="mx-auto max-w-5xl px-6 py-16 sm:py-20">
          <div className="mx-auto max-w-2xl text-center">
            <span className="text-sm font-medium text-accent-hover">料金</span>
            <h2 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">無料ではじめて、必要になったら Pro へ</h2>
            <p className="mt-4 leading-relaxed text-body">
              まずは無料で2つのマップを。マップを増やしたい、共有したい、書き出したい——
              そうなったときに、月 ¥500（年払いなら実質 ¥417）で開放できます。
            </p>
          </div>

          <PricingSection />

          <p className="mt-8 text-center text-sm text-muted">
            価格はすべて税込。いつでも解約でき、次回更新日以降の課金は発生しません。
          </p>
        </div>
      </section>

      {/* ── FAQ ────────────────────────────────────────────── */}
      <section className="mx-auto max-w-3xl px-6 py-16 sm:py-20">
        <h2 className="text-center text-3xl font-bold tracking-tight">よくある質問</h2>
        <div className="mt-10 divide-y divide-line overflow-hidden rounded-2xl border border-line bg-white">
          {FAQ.map((f) => (
            <details key={f.q} className="group px-6 py-5">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium text-ink">
                {f.q}
                <span className="shrink-0 text-accent-hover transition-transform group-open:rotate-45">＋</span>
              </summary>
              <p className="mt-3 text-sm leading-relaxed text-body">{f.a}</p>
            </details>
          ))}
        </div>
        <p className="mt-6 text-center text-sm text-muted">
          <Link href="/legal/tokushou" className="underline-offset-2 hover:underline">特定商取引法に基づく表記</Link>
          {" ・ "}
          <Link href="/legal/terms" className="underline-offset-2 hover:underline">利用規約</Link>
        </p>
      </section>

      {/* ── セキュリティ（1 行に集約） ─────────────────────────
          以前はカード 4 枚のセクションだったが、うち 2 枚が「認証は取得していない」という
          打ち消しで終わっており、こちらから話題を出して自ら否定する形になっていた。
          正確な状況は /legal/security に書いてあるので、LP は導線だけ持つ。
          データを預けてよいかという不安には、FAQ の該当項目で答える。 */}
      <section className="mx-auto max-w-3xl px-6">
        <p className="rounded-2xl border border-line bg-white px-6 py-4 text-center text-sm leading-relaxed text-muted">
          保管・通信の暗号化、アクセス制御、決済代行によるカード情報の非保持。{" "}
          <Link href="/legal/security" className="font-medium text-accent-hover underline-offset-2 hover:underline">
            セキュリティへの取り組み →
          </Link>
        </p>
      </section>

      {/* ── Final CTA ──────────────────────────────────────── */}
      <section className="mx-auto max-w-6xl px-6 pb-20 pt-16 text-center">
        <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">最初のマップを、いま。</h2>
        <p className="mx-auto mt-4 max-w-md text-body">登録は30秒。次の打合せから使えます。</p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/login"
            className="rounded-xl bg-accent px-8 py-3.5 font-medium text-white shadow-sm transition-colors hover:bg-accent-hover"
          >
            無料ではじめる
          </Link>
          <Link
            href="#pricing"
            className="rounded-xl border border-line-strong bg-white px-8 py-3.5 font-medium text-ink transition-colors hover:bg-hover"
          >
            Pro の内容を見る
          </Link>
        </div>
        <p className="mt-4 text-sm text-muted">クレジットカード不要 ・ 無料プランに期限はありません</p>
      </section>

      {/* ── Footer ─────────────────────────────────────────── */}
      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-6 py-8 text-sm text-muted sm:flex-row">
          <span className="flex items-center gap-2 font-semibold text-body">
            <span className="grid h-5 w-5 place-items-center rounded-md brand-mark text-xs text-white">D</span>
            DepsMind
          </span>
          <nav className="flex flex-wrap justify-center gap-4">
            <Link href="/pricing" className="hover:text-ink">料金</Link>
            <Link href="/legal/security" className="hover:text-ink">セキュリティ</Link>
            <Link href="/legal/terms" className="hover:text-ink">利用規約</Link>
            <Link href="/legal/privacy" className="hover:text-ink">プライバシー</Link>
            <Link href="/legal/tokushou" className="hover:text-ink">特商法表記</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
