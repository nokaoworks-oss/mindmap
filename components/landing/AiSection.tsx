"use client";

import { useEffect, useRef, useState } from "react";

// LP の AI 生成セクション。
// 「テーマを書く → 選択中のノードの下に、主要 / サブ / 詳細の 3 階層が生成される」
// という実際の動きを、画面に入ったタイミングから 3 パターン続けて一度だけ再生する
// （ループはしない）。右側はエディタと同じ右ツリーの形で、コネクタを引きながら
// ノードが 1 つずつ増えていく。
// 表示しているのは実行結果のキャプチャではなく生成イメージなので、その旨をラベルで明示する。

const TYPE_MS = 22; // 実際に打つような長さの文を入れるので、速めに流す
// 1 パターンの表示時間。ファイルを添付するパターンは読み込みの分だけ長い。
const sceneMs = (hasFile: boolean) => (hasFile ? 7000 : 5400);

// 打ち終わってからマップが出るまでの段階。
//   0 入力中 → 1 ファイル読み込み中 → 2 生成中 → 3 完了
// ファイルが無いパターンは 0→1→2 を 0ms で通過し、生成中だけ見える。
const stepMs = (stage: number, hasFile: boolean) =>
  stage === 0 ? (hasFile ? 400 : 0) : stage === 1 ? (hasFile ? 1400 : 0) : 900;

// --- 生成結果のマップ（右ツリー / tree-right と同じ組み方） ---
// 親の下に縦の spine が降り、そこから右へ入って子が縦に積む。
// 座標は木構造から計算する（手置きにすると 3 パターン分の調整で破綻しやすい）。

type Item = { text: string; lines?: string[]; children?: Item[] };
type Placed = { x: number; y: number; w: number; h: number; lines: string[]; depth: number };

const VB_W = 560;
const SPINE = 14; // 親の左端から spine 縦線までの距離
const GAP = 10; // 縦に積むときの間隔
const LX = [4, 44, 84, 124]; // 階層ごとの左端
const LW = [176, 180, 200, 432]; // 階層ごとの幅
const LH = [34, 32, 30]; // 詳細ノード以外の高さ（詳細は行数から算出）
const FS = [13, 12.5, 12, 11]; // 階層ごとの文字サイズ
const LINE_H = 17;

function layout(root: Item) {
  const nodes: Placed[] = [];
  const links: [number, number[]][] = [];
  let y = 6;

  const walk = (item: Item, depth: number): number => {
    const lines = item.lines ?? [item.text];
    const h = depth >= 3 ? lines.length * LINE_H + 14 : LH[depth];
    const index = nodes.length;
    nodes.push({ x: LX[depth], y, w: LW[depth], h, lines, depth });
    y += h + GAP;
    const kids = (item.children ?? []).map((c) => walk(c, depth + 1));
    if (kids.length) links.push([index, kids]);
    return index;
  };

  walk(root, 0);
  return { nodes, links, height: y - GAP + 6 };
}

const cy = (n: Placed) => n.y + n.h / 2;

// 親ごとに「spine（縦線）＋ 各子への横線」を組み立てる。at は、その線を出すノードの index。
function edgesOf(nodes: Placed[], links: [number, number[]][]) {
  return links.flatMap(([p, kids]) => {
    const parent = nodes[p];
    const sx = parent.x + SPINE;
    const last = nodes[kids[kids.length - 1]];
    return [
      { d: `M ${sx} ${parent.y + parent.h} V ${cy(last)}`, at: p },
      ...kids.map((k) => ({ d: `M ${sx} ${cy(nodes[k])} H ${nodes[k].x}`, at: k })),
    ];
  });
}

// --- 4 パターン。テーマが変われば出てくる構造も変わる、というのを見せる。
// file を持つパターンは、手元の資料を添付してから生成する流れを見せる。 ---
const SOURCES: { theme: string; file?: string; root: Item }[] = [
  {
    theme:
      "食品卸の受発注業務の現状を整理したい。FAXと電話での受注が中心で、基幹システムへの入力は手作業。月末の繁忙期に処理が滞っている。",
    root: {
      text: "受発注業務",
      children: [
        {
          text: "受注の受付",
          children: [
            {
              text: "FAX での受注",
              children: [{
                text: "",
                lines: [
                  "取引先から届いた注文書を担当者が目視で確認し、基幹システムに手入力している。",
                  "読み取れない項目は電話で確認するため、処理時間が安定しない。",
                ],
              }],
            },
            {
              text: "電話・メールでの受注",
              children: [{
                text: "",
                lines: [
                  "担当者ごとにメモの残し方が異なり、受注内容が個人のメールボックスに閉じている。",
                  "担当者が不在の日は、内容を追いかけられる人がいない。",
                ],
              }],
            },
          ],
        },
        {
          text: "在庫の引き当て",
          children: [
            {
              text: "実地在庫との差異",
              children: [{
                text: "",
                lines: [
                  "システム上の在庫数と倉庫の実数がずれ、出荷直前に不足が判明する。",
                  "棚卸しは月次のため、差異が見つかるまで最大1か月の空白が生まれる。",
                ],
              }],
            },
          ],
        },
      ],
    },
  },
  {
    theme:
      "添付の資料をもとに、経費精算の現行フローを整理したい。紙の領収書と交通費の手入力が残っていて、承認は上長1名に依存している。",
    file: "経費精算フロー.pptx",
    root: {
      text: "経費精算",
      children: [
        {
          text: "申請",
          children: [
            {
              text: "紙の領収書",
              children: [{
                text: "",
                lines: [
                  "担当者が原本を台紙に貼って提出している。出張が重なると提出が翌月にずれる。",
                  "月次の締めに間に合わず、経理が催促に追われる。",
                ],
              }],
            },
          ],
        },
        {
          text: "承認",
          children: [
            {
              text: "上長が不在のとき",
              children: [{
                text: "",
                lines: [
                  "承認者が出張中だと処理が止まるが、代理承認の運用は決まっていない。",
                  "急ぎの案件は口頭で了承を取るため、記録が残らない。",
                ],
              }],
            },
          ],
        },
        {
          text: "支払",
          children: [
            {
              text: "振込のタイミング",
              children: [{
                text: "",
                lines: [
                  "精算の振込は月1回にまとめている。月初に立て替えると入金まで間が空く。",
                  "金額が大きい出張では、担当者の負担になっている。",
                ],
              }],
            },
          ],
        },
      ],
    },
  },
  {
    theme:
      "添付の作業手順書をもとに、出荷・検品の手順を整理したい。ピッキングと梱包は自社、検品は抜き取りで運用している。",
    file: "作業手順書.pdf",
    root: {
      text: "出荷・検品",
      children: [
        {
          text: "出荷準備",
          children: [
            {
              text: "ピッキング",
              children: [{
                text: "",
                lines: [
                  "棚番号が紙のリストと合っておらず、担当者の記憶に頼って探している。",
                  "新人が入ると、同じ商品を見つけるのに数倍の時間がかかる。",
                ],
              }],
            },
            {
              text: "梱包",
              children: [{
                text: "",
                lines: [
                  "同梱物の組み合わせがルール化されておらず、担当者ごとに判断が違う。",
                  "販促チラシの入れ忘れが、月に数件発生している。",
                ],
              }],
            },
          ],
        },
        {
          text: "検品",
          children: [
            {
              text: "抜き取り検査",
              children: [{
                text: "",
                lines: [
                  "全数ではなく抜き取りのため、不良の見逃しが後工程で見つかる。",
                  "どの単位で抜き取るかは、その日の忙しさで変わっている。",
                ],
              }],
            },
          ],
        },
      ],
    },
  },
  {
    theme:
      "添付の運用手順をもとに、社内システムの運用体制を棚卸ししたい。障害の一次受けと定期作業について、夜間の体制が決まっていない。",
    file: "運用手順.md",
    root: {
      text: "運用手順",
      children: [
        {
          text: "障害対応",
          children: [
            {
              text: "一次受けの窓口",
              children: [{
                text: "",
                lines: [
                  "日中は担当者の個人携帯に直接連絡が入り、夜間の受け先は決まっていない。",
                  "一次受けした内容がどこにも残らず、翌朝の引き継ぎが口頭になる。",
                ],
              }],
            },
            {
              text: "エスカレーション",
              children: [{
                text: "",
                lines: [
                  "どこまでを一次対応で切り分けるかの基準がなく、判断が担当者ごとに違う。",
                  "結果として、上位に上げるまでの時間が案件ごとにばらつく。",
                ],
              }],
            },
          ],
        },
        {
          text: "定期作業",
          children: [
            {
              text: "バックアップの確認",
              children: [{
                text: "",
                lines: [
                  "取得の成否はログを目視で確認しており、失敗に気づくのが翌営業日になる。",
                  "復元できるかどうかの試験は、直近で実施した記録がない。",
                ],
              }],
            },
          ],
        },
      ],
    },
  },
];

const SCENES = SOURCES.map((s) => {
  const { nodes, links, height } = layout(s.root);
  return { theme: s.theme, file: s.file, nodes, edges: edgesOf(nodes, links), height };
});

// パターンごとに高さが違うと切り替わりで枠が伸び縮みするので、いちばん高いものに揃えて中央に置く。
// +8 は、文字の描画が矩形よりわずかに外へ出る分の余白。
const VB_H = Math.max(...SCENES.map((s) => s.height)) + 8;

export default function AiSection() {
  const ref = useRef<HTMLDivElement>(null);
  const [started, setStarted] = useState(false);
  const [scene, setScene] = useState(0);

  // 画面に入ったら再生を始める（一度だけ）。
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setStarted(true);
          io.disconnect();
        }
      },
      { threshold: 0.25 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // 4 パターンを順に流し、最後で止める（ループしない）。
  useEffect(() => {
    if (!started || scene >= SCENES.length - 1) return;
    const t = setTimeout(() => setScene((s) => s + 1), sceneMs(!!SCENES[scene].file));
    return () => clearTimeout(t);
  }, [started, scene]);

  return (
    <div ref={ref} className="grid items-start gap-6 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1fr)]">
      <style>{`
        @keyframes ai-spin { to { transform: rotate(360deg); } }
        @keyframes ai-blink { 50% { opacity: 0; } }
        @keyframes ai-pop { 0% { opacity: 0; transform: scale(.72); } 100% { opacity: 1; transform: scale(1); } }
        @keyframes ai-draw { to { stroke-dashoffset: 0; } }
        .ai-caret { animation: ai-blink 1s steps(1) infinite; }
        .ai-pop {
          transform-box: fill-box; transform-origin: center;
          animation: ai-pop .45s cubic-bezier(.34,1.56,.64,1) both var(--d, 0s);
        }
        .ai-draw {
          stroke-dasharray: 320; stroke-dashoffset: 320;
          animation: ai-draw .45s ease forwards var(--d, 0s);
        }
        @media (prefers-reduced-motion: reduce) {
          .ai-caret, .ai-pop, .ai-draw { animation: none; stroke-dashoffset: 0; opacity: 1; transform: none; }
        }
      `}</style>

      <Generation key={scene} scene={SCENES[scene]} started={started} />
    </div>
  );
}

// 1 パターン分の再生。scene が変わると key で作り直され、タイピングから始まる。
function Generation({ scene, started }: { scene: (typeof SCENES)[number]; started: boolean }) {
  const [typed, setTyped] = useState(0);
  const [stage, setStage] = useState(0);
  const hasFile = !!scene.file;

  useEffect(() => {
    if (!started || typed >= scene.theme.length) return;
    const t = setTimeout(() => setTyped((n) => n + 1), TYPE_MS);
    return () => clearTimeout(t);
  }, [started, typed, scene.theme.length]);

  const typingDone = typed >= scene.theme.length;

  // 打ち終わったら 読み込み → 生成 → 完了 と進む。
  useEffect(() => {
    if (!typingDone || stage >= 3) return;
    const t = setTimeout(() => setStage((s) => s + 1), stepMs(stage, hasFile));
    return () => clearTimeout(t);
  }, [typingDone, stage, hasFile]);

  const reading = hasFile && stage === 1;
  const attached = hasFile && stage >= 2;
  const generating = stage === 2;
  const done = stage >= 3;

  const nodeDelay = (i: number) => 0.3 + i * 0.16;
  const offsetY = (VB_H - scene.height) / 2; // 高さの違うパターンを中央に置く

  return (
    <>
      {/* 入力側：実際の生成ダイアログの見え方 */}
      <div className="rounded-2xl border border-line bg-white p-5 shadow-[0_18px_50px_-30px_rgba(70,75,120,0.45)]">
        <p className="text-sm font-semibold text-ink">AI でノードを生成</p>
        <p className="mt-1 text-xs leading-relaxed text-muted">
          現在選択しているノードから、新しくノードを生成します。
        </p>
        {/* パターンごとに文の長さが違うので、最長のものが収まる高さで固定して card の伸縮を防ぐ */}
        <div className="mt-4 min-h-[124px] rounded-xl border border-line-strong bg-paper p-3 text-sm leading-relaxed text-ink">
          {scene.theme.slice(0, typed)}
          {started && !typingDone && <span className="ai-caret text-accent">|</span>}
          {!started && <span className="text-faint">例: 新規事業の立ち上げ計画</span>}
        </div>
        <p className="mt-2 text-xs text-faint">
          手元の資料を添えると、その内容を踏まえて生成します。
        </p>

        {/* 添付：実際のダイアログと同じく、読み込み中はボタン自体が状態を示す */}
        <div className="mt-3 flex min-h-[58px] flex-col items-start gap-1.5">
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-line-strong px-2.5 py-1 text-xs text-body">
            {reading ? (
              <>
                <Spinner tone="dark" />
                読み込み中…
              </>
            ) : (
              <>📎 ファイルから読み込む</>
            )}
          </span>
          {attached && (
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-accent-soft px-2.5 py-1 text-xs text-accent-ink">
              <span aria-hidden>✓</span>
              {scene.file} を読み込みました
            </span>
          )}
        </div>

        <div className="mt-3 flex items-center gap-2">
          <span className="inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white">
            {generating ? (
              <>
                <Spinner tone="light" />
                生成中
              </>
            ) : (
              "生成する"
            )}
          </span>
        </div>
      </div>

      {/* 出力側：選択中のノードの下に、主要 → サブ → 詳細 が増えていく */}
      <div className="min-w-0 rounded-2xl border border-line bg-canvas p-4">
        <span className="text-xs font-medium text-muted">生成イメージ</span>
        {/* 幅の狭い画面では詳細ノードの文字が潰れるので、縮小せずカード内で横スクロールさせる。 */}
        <div className="mt-3 overflow-x-auto">
          <svg
            viewBox={`0 0 ${VB_W} ${VB_H}`}
            className="h-auto w-full"
            style={{ minWidth: 520 }}
            role="img"
            aria-label={`「${scene.theme}」から、主要・サブ・詳細の3階層が生成されたマップ`}
          >
            {!done && (
              <text x={VB_W / 2} y={VB_H / 2} textAnchor="middle" fill="var(--color-faint)" fontSize={13}>
                テーマを書くと、ここに構造が生成されます。
              </text>
            )}

            {done && (
              <g transform={`translate(0, ${offsetY})`}>
                {scene.edges.map((e) => (
                  <path
                    key={e.d}
                    className="ai-draw"
                    style={{ ["--d" as string]: `${nodeDelay(e.at) - 0.12}s` }}
                    d={e.d}
                    fill="none"
                    stroke="var(--color-connector)"
                    strokeWidth={2}
                    strokeLinecap="round"
                  />
                ))}
                {scene.nodes.map((n, i) => (
                  <Node key={n.lines[0]} n={n} delay={nodeDelay(i)} />
                ))}
              </g>
            )}
          </svg>
        </div>
      </div>
    </>
  );
}

function Spinner({ tone }: { tone: "light" | "dark" }) {
  const cls =
    tone === "light"
      ? "border-white/40 border-t-white h-3.5 w-3.5"
      : "border-line-strong border-t-muted h-3 w-3";
  return (
    <span
      className={`inline-block rounded-full border-2 ${cls}`}
      style={{ animation: "ai-spin .7s linear infinite" }}
    />
  );
}

function Node({ n, delay }: { n: Placed; delay: number }) {
  const root = n.depth === 0;
  const detail = n.depth >= 3;
  const fill = root ? "var(--color-accent)" : detail ? "var(--color-accent-soft)" : "#FFFFFF";
  const stroke = root ? "none" : detail ? "var(--color-accent)" : "var(--color-node-line)";
  const color = root ? "#FFFFFF" : detail ? "var(--color-accent-ink)" : "var(--color-node-ink)";
  const mid = n.y + n.h / 2;

  return (
    <g className="ai-pop" style={{ ["--d" as string]: `${delay}s` }}>
      <rect x={n.x} y={n.y} width={n.w} height={n.h} rx={8} fill={fill} stroke={stroke} strokeWidth={1.5} />
      {detail ? (
        // 詳細ノードは複数行。左揃えで、行間はエディタと同じ感覚に合わせる。
        n.lines.map((line, i) => (
          <text
            key={line}
            x={n.x + 12}
            y={mid - ((n.lines.length - 1) * LINE_H) / 2 + i * LINE_H}
            fill={color}
            fontSize={FS[3]}
            dominantBaseline="central"
          >
            {line}
          </text>
        ))
      ) : (
        <text
          x={n.x + n.w / 2}
          y={mid}
          fill={color}
          fontSize={FS[n.depth]}
          fontWeight={root ? 600 : 500}
          textAnchor="middle"
          dominantBaseline="central"
        >
          {n.lines[0]}
        </text>
      )}
    </g>
  );
}
