import Link from "next/link";
import HeroMindmap from "./HeroMindmap";

// Public marketing landing page. Rendered at "/" for logged-out visitors.
// Palette follows Claude's warm identity: cream paper (#FAF9F5 / #F0EEE6),
// terracotta accent (#D97757), warm ink text. The hero holds an animated mind
// map (see HeroMindmap) that cycles between two presentation scenes; the shared
// keyframe classes below (lp-edge / lp-node / lp-detail / lp-flag) drive it.

// The global layout locks <body> to 100dvh with overflow hidden, so this page
// owns its own scroll container.

export default function Landing() {
  return (
    <div className="h-[100dvh] overflow-y-auto bg-[#FAF9F5] text-[#1A1915]">
      <style>{`
        @keyframes lp-draw { to { stroke-dashoffset: 0; } }
        @keyframes lp-pop {
          0% { opacity: 0; transform: scale(.6); }
          100% { opacity: 1; transform: scale(1); }
        }
        @keyframes lp-float {
          0%, 100% { transform: translateY(0); }
          50% { transform: translateY(-6px); }
        }
        @keyframes lp-expand {
          0%, 100% { opacity: 0; transform: scale(.5); }
          12%, 80% { opacity: 1; transform: scale(1); }
          92% { opacity: 0; transform: scale(.5); }
        }
        @keyframes lp-rise {
          0% { opacity: 0; transform: translateY(14px); }
          100% { opacity: 1; transform: translateY(0); }
        }
        .lp-edge {
          stroke-dasharray: 240;
          stroke-dashoffset: 240;
          animation: lp-draw .9s ease forwards var(--d, 0s);
        }
        .lp-node {
          transform-box: fill-box;
          transform-origin: center;
          animation:
            lp-pop .55s cubic-bezier(.34,1.56,.64,1) both var(--d, 0s),
            lp-float 6s ease-in-out infinite calc(var(--d, 0s) + .6s);
        }
        .lp-detail { transform-box: fill-box; transform-origin: left center; animation: lp-expand 5s ease-in-out 1.6s infinite both; }
        @keyframes lp-flagk { 0%, 100% { opacity: .35; } 50% { opacity: 1; } }
        .lp-flag { animation: lp-flagk 1.4s ease-in-out infinite; }
        .lp-rise { animation: lp-rise .7s ease both; }
        @media (prefers-reduced-motion: reduce) {
          .lp-edge, .lp-node, .lp-detail, .lp-flag, .lp-rise { animation: none; stroke-dashoffset: 0; opacity: 1; transform: none; }
        }
      `}</style>

      {/* ── Header ─────────────────────────────────────────── */}
      <header className="sticky top-0 z-20 border-b border-[#Eceadf]/80 bg-[#FAF9F5]/85 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <span className="flex items-center gap-2 font-bold tracking-tight">
            <span className="grid h-7 w-7 place-items-center rounded-lg bg-[#D97757] text-sm text-white">M</span>
            Mindmap
          </span>
          <nav className="flex items-center gap-1 text-sm sm:gap-2">
            <Link href="/pricing" className="rounded-lg px-3 py-2 text-[#55534B] hover:bg-[#F0EEE6]">料金</Link>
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
              プレゼン・説明のための地図
            </span>
            <h1 className="mt-5 text-4xl font-bold leading-tight tracking-tight sm:text-5xl">
              全体像から、<br className="hidden sm:block" />
              <span className="text-[#D97757]">ひと枝ずつ</span>伝える。
            </h1>
            <p className="mt-5 max-w-md text-lg leading-relaxed text-[#55534B]">
              はじめに話の全体像を見せ、必要なところだけ掘り下げる。聞き手が迷子にならない説明が、
              ブラウザだけでつくれます。
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                href="/login"
                className="rounded-xl bg-[#D97757] px-6 py-3 font-medium text-white shadow-sm transition-colors hover:bg-[#C2613F]"
              >
                無料ではじめる
              </Link>
              <Link
                href="/pricing"
                className="rounded-xl border border-[#E0DCCF] bg-white px-6 py-3 font-medium text-[#1A1915] transition-colors hover:bg-[#F5F3EC]"
              >
                料金を見る
              </Link>
            </div>
            <p className="mt-4 text-sm text-[#8B897F]">クレジットカード不要 ・ 2つのマップまで無料</p>
          </div>

          {/* Animated mind map — cycles between two presentation scenes (see HeroMindmap) */}
          <div className="lp-rise">
            <HeroMindmap />
          </div>
        </div>
      </section>

      {/* ── なぜ伝わるのか（全体像 → ドリルダウン） ───────────── */}
      <section className="mx-auto max-w-6xl px-6 py-16 sm:py-20">
        <div className="mx-auto max-w-2xl text-center">
          <span className="text-sm font-medium text-[#C2613F]">なぜ、伝わるのか</span>
          <h2 className="mt-3 text-3xl font-bold leading-snug tracking-tight sm:text-4xl">
            聞き手は、地図があれば<br className="sm:hidden" />迷わない。
          </h2>
          <p className="mt-5 text-lg leading-relaxed text-[#55534B]">
            良い説明は、いきなり詳細から入りません。まず全体像を見せ、今どこの話かを示してから掘り下げる。
            マインドマップは、その<span className="text-[#1A1915]">「全体 → 詳細」の順番</span>をそのまま形にします。
          </p>
        </div>

        {/* 3つの効き目（プレゼン・説明の場面に紐づけて） */}
        <div className="mt-12 grid gap-5 sm:grid-cols-3">
          {[
            { title: "全体像が、最初に伝わる", body: "冒頭で目次を一枚見せれば、聞き手は「これから何の話か」を最初に掴めます。" },
            { title: "掘り下げても、迷子にならない", body: "枝をたどって詳細へ。話の現在地が常に見えるから、説明の途中で置いていきません。" },
            { title: "伝える順番を、設計できる", body: "枝を組み替えながら構成を練る。本番前に、説明のストーリーを固められます。" },
          ].map((p) => (
            <div key={p.title} className="rounded-2xl border border-[#ECE9DE] bg-white p-6">
              <h3 className="font-semibold text-[#1A1915]">{p.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-[#55534B]">{p.body}</p>
            </div>
          ))}
        </div>

        {/* 使われる場面 */}
        <div className="mt-6 flex flex-wrap justify-center gap-2 text-sm text-[#6F6E66]">
          {["プレゼンの構成", "提案・説明", "研修・オンボーディング", "会議の論点共有", "資料の目次設計"].map((t) => (
            <span key={t} className="rounded-full border border-[#E6E2D6] bg-[#F7F5EE] px-4 py-1.5">{t}</span>
          ))}
        </div>

        {/* クライマックス */}
        <div className="mt-14 rounded-3xl bg-[#1A1915] px-8 py-12 text-center sm:px-12 sm:py-16">
          <h3 className="text-2xl font-bold leading-snug text-[#FAF9F5] sm:text-3xl">
            複雑な話ほど、<br className="hidden sm:block" />
            <span className="text-[#E89B7E]">一枚の地図</span>が効く。
          </h3>
          <p className="mx-auto mt-5 max-w-xl leading-relaxed text-[#C9C6BB]">
            全体像を見せて、必要な枝だけを開く。聞き手は迷わず、話し手は抜けなく。
            Mindmap は、複雑な話をまっすぐ伝えるための地図になります。
          </p>
          <Link
            href="/login"
            className="mt-8 inline-block rounded-xl bg-[#D97757] px-7 py-3.5 font-medium text-white transition-colors hover:bg-[#C2613F]"
          >
            無料ではじめる
          </Link>
        </div>
      </section>

      {/* ── ストーリー＋ベネフィット（感情に訴える / 利益の明確化） ── */}
      <section className="bg-[#F0EEE6]">
        <div className="mx-auto max-w-6xl px-6 py-16 sm:py-20">
          <div className="mx-auto max-w-2xl text-center">
            <span className="text-sm font-medium text-[#C2613F]">伝わらないのは、内容のせいじゃない</span>
            <h2 className="mt-3 text-3xl font-bold leading-snug tracking-tight sm:text-4xl">会議室が、しんとする。</h2>
            <p className="mt-5 text-lg leading-relaxed text-[#55534B]">
              いい資料を作ったはずなのに、相手の表情が固い。理由はシンプルで——情報が多すぎて、
              聞き手が「話の地図」を持てていないから。最初に全体像を手渡せば、その沈黙は消えます。
            </p>
          </div>
          <div className="mt-10 grid gap-5 sm:grid-cols-3">
            {[
              { title: "相手が、迷わない", body: "全体像を最初に共有するから、聞き手は話の現在地を見失いません。" },
              { title: "準備が、速い", body: "枝を並べるだけで構成が固まる。資料づくりの時間がそのまま縮みます。" },
              { title: "抜けが、ない", body: "枝をたどれば話の穴が見える。詰めの甘さを、本番前に解消できます。" },
            ].map((b) => (
              <div key={b.title} className="rounded-2xl border border-[#E4E1D5] bg-white p-6">
                <h3 className="font-semibold text-[#1A1915]">{b.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-[#55534B]">{b.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── 損失回避（Loss Aversion） ─────────────────────────── */}
      <section className="mx-auto max-w-6xl px-6 py-16 sm:py-20">
        <div className="rounded-3xl border border-[#ECE9DE] bg-white p-8 sm:p-12">
          <h2 className="text-center text-3xl font-bold tracking-tight">伝わらない説明は、静かに失っている。</h2>
          <div className="mt-10 grid gap-5 sm:grid-cols-3">
            {[
              { label: "時間", body: "伝わらず、やり直す。会議も資料も二度手間になります。" },
              { label: "信頼", body: "「説明が分かりにくい人」という印象は、静かに残ります。" },
              { label: "機会", body: "決まらない会議は、前に進むはずだった話を止めます。" },
            ].map((l) => (
              <div key={l.label} className="rounded-2xl bg-[#FBF1EC] p-6">
                <span className="text-sm font-semibold text-[#C2613F]">失うもの — {l.label}</span>
                <p className="mt-2 text-sm leading-relaxed text-[#55534B]">{l.body}</p>
              </div>
            ))}
          </div>
          <p className="mt-8 text-center text-lg font-medium text-[#1A1915]">
            しかも、はじめるのは無料。使わないことのほうが、もったいない。
          </p>
          <div className="mt-6 text-center">
            <Link
              href="/login"
              className="inline-block rounded-xl bg-[#D97757] px-7 py-3.5 font-medium text-white transition-colors hover:bg-[#C2613F]"
            >
              無料ではじめる
            </Link>
          </div>
        </div>
      </section>

      {/* ── 社会的証明（Social Proof） ───────────────────────── */}
      {/* 運営者へ: 下の「（…）」は掲載用プレースホルダです。ローンチ前に、実際に許諾を得た
          利用者の声へ差し替えてください（虚偽・誇大な体験談は景表法違反のおそれがあります）。 */}
      <section className="bg-[#F0EEE6]">
        <div className="mx-auto max-w-6xl px-6 py-16 sm:py-20">
          <h2 className="text-center text-3xl font-bold tracking-tight">使った人の、ことば。</h2>
          <div className="mt-10 grid gap-5 sm:grid-cols-3">
            {[
              { hint: "構成が速くなった", role: "（お名前 / 職種）" },
              { hint: "会議が短くなった", role: "（お名前 / 職種）" },
              { hint: "説明が伝わるようになった", role: "（お名前 / 職種）" },
            ].map((v, i) => (
              <figure key={i} className="rounded-2xl border border-[#E4E1D5] bg-white p-6">
                <blockquote className="text-sm leading-relaxed text-[#1A1915]">
                  「（{v.hint}など、利用者の声をここに掲載）」
                </blockquote>
                <figcaption className="mt-4 text-xs text-[#8B897F]">— {v.role}</figcaption>
              </figure>
            ))}
          </div>
          <div className="mt-8 flex flex-wrap justify-center gap-2 text-sm text-[#6F6E66]">
            {["登録30秒", "インストール不要", "2マップまで無料", "ISO/IEC 27001 準拠の方針"].map((t) => (
              <span key={t} className="rounded-full border border-[#E6E2D6] bg-[#F7F5EE] px-4 py-1.5">{t}</span>
            ))}
          </div>
        </div>
      </section>

      {/* ── 権威性・信頼性（Authority） ───────────────────────── */}
      <section className="mx-auto max-w-6xl px-6 py-16 sm:py-20">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="text-3xl font-bold tracking-tight">安心して、業務で使える。</h2>
          <p className="mt-4 leading-relaxed text-[#55534B]">
            大切な情報を扱うからこそ、セキュリティは妥協していません。
          </p>
        </div>
        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { title: "ISO/IEC 27001 準拠", body: "国際標準の考え方に沿った設計・運用方針で開発しています。" },
            { title: "認証された基盤", body: "第三者認証（SOC 2・ISO 27001）を取得したクラウド上で運用。" },
            { title: "あなたのデータを保護", body: "本人と許可した相手だけがアクセスできるよう保護しています。" },
            { title: "カード情報を持たない", body: "決済は PCI DSS 準拠の決済代行を通じて安全に処理されます。" },
          ].map((t) => (
            <div key={t.title} className="rounded-2xl border border-[#ECE9DE] bg-white p-6">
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
      </section>

      {/* ── 簡単さ（Ease） ───────────────────────────────────── */}
      <section className="bg-[#F0EEE6]">
        <div className="mx-auto max-w-6xl px-6 py-16 sm:py-20">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-3xl font-bold tracking-tight">はじめ方は、かんたん3ステップ。</h2>
            <p className="mt-4 leading-relaxed text-[#55534B]">インストール不要。ブラウザだけで、今すぐ。</p>
          </div>
          <div className="mt-10 grid gap-5 sm:grid-cols-3">
            {[
              { n: "1", title: "登録（30秒）", body: "メール、または Google・GitHub アカウントですぐに開始。" },
              { n: "2", title: "テーマを置く", body: "中心に、今日話したいことを書くだけ。" },
              { n: "3", title: "枝を伸ばす", body: "全体像から詳細へ。話の地図ができあがります。" },
            ].map((s) => (
              <div key={s.n} className="rounded-2xl border border-[#E4E1D5] bg-white p-6">
                <span className="grid h-9 w-9 place-items-center rounded-full bg-[#D97757] font-semibold text-white">{s.n}</span>
                <h3 className="mt-4 font-semibold text-[#1A1915]">{s.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-[#55534B]">{s.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Features ───────────────────────────────────────── */}
      <section className="mx-auto max-w-6xl px-6 py-16 sm:py-20">
        <h2 className="text-center text-3xl font-bold tracking-tight">考えるスピードに、ついてくる</h2>
        <p className="mx-auto mt-3 max-w-xl text-center text-[#55534B]">
          余計な操作はいりません。思いついたら、そのまま枝を伸ばすだけ。
        </p>
        <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { icon: "✦", title: "直感的な操作", body: "クリックで枝を追加、ドラッグで並べ替え。マウスだけで思考が広がります。" },
            { icon: "↗", title: "共有でコラボ", body: "リンクひとつでチームに共有。同じマップを一緒に育てられます。" },
            { icon: "⟲", title: "バージョン履歴", body: "いつでも過去の状態に巻き戻し。試行錯誤を恐れず広げられます。" },
            { icon: "⤓", title: "自由に書き出し", body: "PNG・PDF・JSON でエクスポート。資料にも、バックアップにも。" },
          ].map((f) => (
            <div
              key={f.title}
              className="rounded-2xl border border-[#ECE9DE] bg-white p-6 transition-shadow hover:shadow-[0_14px_40px_-20px_rgba(120,80,50,0.4)]"
            >
              <div className="grid h-10 w-10 place-items-center rounded-xl bg-[#FBF1EC] text-lg text-[#D97757]">{f.icon}</div>
              <h3 className="mt-4 font-semibold">{f.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-[#55534B]">{f.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ── Pricing teaser ─────────────────────────────────── */}
      <section className="bg-[#F0EEE6]">
        <div className="mx-auto max-w-6xl px-6 py-16 sm:py-20">
          <div className="grid items-center gap-8 lg:grid-cols-[1.2fr_1fr]">
            <div>
              <h2 className="text-3xl font-bold tracking-tight">無料ではじめて、必要になったら Pro へ</h2>
              <p className="mt-4 max-w-lg leading-relaxed text-[#55534B]">
                まずは無料で2つのマップを。共有・履歴・エクスポートが必要になったら、
                月 ¥500 の Pro でいつでも開放できます。
              </p>
              <Link
                href="/pricing"
                className="mt-6 inline-block rounded-xl bg-[#D97757] px-6 py-3 font-medium text-white transition-colors hover:bg-[#C2613F]"
              >
                料金プランを見る
              </Link>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="rounded-2xl border border-[#E4E1D5] bg-white p-5">
                <p className="text-sm text-[#8B897F]">Free</p>
                <p className="mt-1 text-2xl font-bold">¥0</p>
                <p className="mt-2 text-sm text-[#55534B]">2マップまで・基本機能</p>
              </div>
              <div className="rounded-2xl border-2 border-[#D97757] bg-white p-5">
                <p className="text-sm text-[#C2613F]">Pro</p>
                <p className="mt-1 text-2xl font-bold">¥500<span className="text-base font-medium text-[#8B897F]"> /月</span></p>
                <p className="mt-2 text-sm text-[#55534B]">無制限・共有・履歴・書き出し</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── 希少性（Scarcity）バナー ─────────────────────────── */}
      {/* 運営者へ: ローンチ記念枠の具体的な条件（人数・期限・特典）を決めて下文を更新してください。
          実体のない期限や人数を表示すると景表法（おとり・誇大）に触れるおそれがあります。 */}
      <section className="mx-auto max-w-6xl px-6 pt-16">
        <div className="rounded-2xl border border-[#E6D8CF] bg-[#FBF1EC] px-6 py-5 text-center">
          <p className="text-sm font-medium text-[#C2613F]">
            ローンチ記念 — いま登録した方には、先行ユーザー特典をご用意しています。
          </p>
        </div>
      </section>

      {/* ── Final CTA ──────────────────────────────────────── */}
      <section className="mx-auto max-w-6xl px-6 pb-20 pt-10 text-center">
        <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">最初の全体像を、いま一枚。</h2>
        <p className="mx-auto mt-4 max-w-md text-[#55534B]">登録は30秒。次の説明から、相手を迷わせない。</p>
        <Link
          href="/login"
          className="mt-8 inline-block rounded-xl bg-[#D97757] px-8 py-3.5 font-medium text-white shadow-sm transition-colors hover:bg-[#C2613F]"
        >
          無料ではじめる
        </Link>
        <p className="mt-4 text-sm text-[#8B897F]">
          <Link href="/legal/security" className="underline-offset-2 hover:underline">
            ISO/IEC 27001 に準拠した方針でデータを保護
          </Link>
        </p>
      </section>

      {/* ── Footer ─────────────────────────────────────────── */}
      <footer className="border-t border-[#ECE9DE]">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-6 py-8 text-sm text-[#8B897F] sm:flex-row">
          <span className="flex items-center gap-2 font-semibold text-[#55534B]">
            <span className="grid h-5 w-5 place-items-center rounded-md bg-[#D97757] text-xs text-white">M</span>
            Mindmap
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
