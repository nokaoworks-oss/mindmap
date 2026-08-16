"use client";

import { useEffect, useRef, useState } from "react";

// LP の AI 生成セクション。
// 「テーマを書く → 選択中のノードの下に、主要 / サブ / 詳細の 3 階層が生成される」
// という実際の動きを、画面に入ったタイミングで一度だけ再生して見せる。
// 右側はエディタと同じ右ツリーの形で、コネクタを引きながらノードが 1 つずつ増えていく。
// 表示しているのは実行結果のキャプチャではなく生成イメージなので、その旨をラベルで明示する。

const THEME = "受発注業務の現状整理";
const TYPE_MS = 55;

// --- 生成結果のマップ（viewBox 560x428 の座標系） ---
// 右ツリー（tree-right）と同じ組み方: 親の下に縦の spine が降り、そこから右へ入って子が縦に積む。
type Tone = "root" | "plain" | "detail";
type MapNode = { x: number; y: number; w: number; h: number; lines: string[]; tone: Tone; fs: number };

const VB = { w: 560, h: 428 };
const SPINE = 14; // 親の左端から spine 縦線までの距離

// x 位置は階層で決まる（root → 主要 → サブ → 詳細）。
const LX = [4, 44, 84, 124];

const NODES: MapNode[] = [
  { x: LX[0], y: 6, w: 176, h: 34, lines: ["受発注業務"], tone: "root", fs: 13 },

  { x: LX[1], y: 50, w: 180, h: 32, lines: ["受注の受付"], tone: "plain", fs: 12.5 },
  { x: LX[2], y: 92, w: 200, h: 30, lines: ["FAX での受注"], tone: "plain", fs: 12 },
  {
    x: LX[3], y: 132, w: 432, h: 48, tone: "detail", fs: 11,
    lines: [
      "取引先から届いた注文書を担当者が目視で確認し、基幹システムに手入力している。",
      "読み取れない項目は電話で確認するため、処理時間が安定しない。",
    ],
  },
  { x: LX[2], y: 190, w: 200, h: 30, lines: ["電話・メールでの受注"], tone: "plain", fs: 12 },
  {
    x: LX[3], y: 230, w: 432, h: 48, tone: "detail", fs: 11,
    lines: [
      "担当者ごとにメモの残し方が異なり、受注内容が個人のメールボックスに閉じている。",
      "担当者が不在の日は、内容を追いかけられる人がいない。",
    ],
  },

  { x: LX[1], y: 288, w: 180, h: 32, lines: ["在庫の引き当て"], tone: "plain", fs: 12.5 },
  { x: LX[2], y: 330, w: 200, h: 30, lines: ["実地在庫との差異"], tone: "plain", fs: 12 },
  {
    x: LX[3], y: 370, w: 432, h: 48, tone: "detail", fs: 11,
    lines: [
      "システム上の在庫数と倉庫の実数がずれ、出荷直前に不足が判明する。",
      "棚卸しは月次のため、差異が見つかるまで最大1か月の空白が生まれる。",
    ],
  },
];

const cy = (n: MapNode) => n.y + n.h / 2;

// コネクタ。親ごとに「spine（縦線）＋ 各子への横線」を組み立てる。
// [親のindex, 子のindexの配列] を並べるだけで、座標は NODES から引く。
const LINKS: [number, number[]][] = [
  [0, [1, 6]],
  [1, [2, 4]],
  [2, [3]],
  [4, [5]],
  [6, [7]],
  [7, [8]],
];

const EDGES = LINKS.flatMap(([p, kids]) => {
  const parent = NODES[p];
  const sx = parent.x + SPINE;
  const last = NODES[kids[kids.length - 1]];
  return [
    { d: `M ${sx} ${parent.y + parent.h} V ${cy(last)}`, at: p },
    ...kids.map((k) => ({ d: `M ${sx} ${cy(NODES[k])} H ${NODES[k].x}`, at: k })),
  ];
});

export default function AiSection() {
  const ref = useRef<HTMLDivElement>(null);
  const [started, setStarted] = useState(false);
  const [typed, setTyped] = useState(0);

  // 画面に入ったら一度だけ再生する（無限ループはさせない）。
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

  // テーマ入力欄のタイピング。
  useEffect(() => {
    if (!started || typed >= THEME.length) return;
    const t = setTimeout(() => setTyped((n) => n + 1), TYPE_MS);
    return () => clearTimeout(t);
  }, [started, typed]);

  const typingDone = typed >= THEME.length;
  // 生成結果は入力の打ち終わりを待ってから、1 ノードずつ足していく。
  const nodeDelay = (i: number) => 0.4 + i * 0.22;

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

      {/* 入力側：実際の生成ダイアログの見え方 */}
      <div className="rounded-2xl border border-[#ECE9DE] bg-white p-5 shadow-[0_18px_50px_-30px_rgba(120,80,50,0.45)]">
        <p className="text-sm font-semibold text-[#1A1915]">AI でノードを生成</p>
        <p className="mt-1 text-xs leading-relaxed text-[#8B897F]">
          現在選択しているノードから、新しくノードを生成します。
        </p>
        <div className="mt-4 min-h-[76px] rounded-xl border border-[#E0DCCF] bg-[#FCFBF7] p-3 text-sm leading-relaxed text-[#1A1915]">
          {THEME.slice(0, typed)}
          {started && !typingDone && <span className="ai-caret text-[#D97757]">|</span>}
          {!started && <span className="text-[#B4B2A8]">例：受発注業務の現状整理</span>}
        </div>
        <p className="mt-2 text-xs text-[#B4B2A8]">
          手元の資料（Word・PowerPoint・PDF）を添えると、その内容を踏まえて生成します。
        </p>
        <div className="mt-4 flex items-center gap-2">
          <span className="inline-flex items-center gap-2 rounded-lg bg-[#D97757] px-4 py-2 text-sm font-medium text-white">
            {started && !typingDone ? (
              <>
                <span
                  className="inline-block h-3.5 w-3.5 rounded-full border-2 border-white/40 border-t-white"
                  style={{ animation: "ai-spin .7s linear infinite" }}
                />
                生成中
              </>
            ) : (
              "生成する"
            )}
          </span>
        </div>
      </div>

      {/* 出力側：選択中のノードの下に、主要 → サブ → 詳細 が枝として増えていく */}
      {/* min-w-0: グリッド項目の既定 min-width:auto を外して、中の横スクロールを効かせる */}
      <div className="min-w-0 rounded-2xl border border-[#ECE9DE] bg-[#F6F7F9] p-4">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-[#8B897F]">生成イメージ</span>
          <span className="rounded-full bg-white px-2.5 py-1 text-[11px] text-[#8B897F]">主要 / サブ / 詳細</span>
        </div>
        {/* 幅の狭い画面では詳細ノードの文字が潰れるので、縮小せずカード内で横スクロールさせる。 */}
        <div className="mt-3 overflow-x-auto">
        <svg
          viewBox={`0 0 ${VB.w} ${VB.h}`}
          className="h-auto w-full"
          style={{ minWidth: 520 }}
          role="img"
          aria-label="選択したノードの下に、主要・サブ・詳細の3階層が生成されたマップ"
        >
          {!typingDone && (
            <text x={VB.w / 2} y={VB.h / 2} textAnchor="middle" fill="#B4B2A8" fontSize={13}>
              テーマを書くと、ここに構造が生成されます。
            </text>
          )}

          {typingDone && (
            <>
              {EDGES.map((e) => (
                <path
                  key={e.d}
                  className="ai-draw"
                  style={{ ["--d" as string]: `${nodeDelay(e.at) - 0.12}s` }}
                  d={e.d}
                  fill="none"
                  stroke="#C9CCD4"
                  strokeWidth={2}
                  strokeLinecap="round"
                />
              ))}

              {NODES.map((n, i) => (
                <Node key={n.lines[0]} n={n} delay={nodeDelay(i)} />
              ))}

              {/* 生成の起点になったノードであることを添える */}
              <text
                className="ai-pop"
                style={{ ["--d" as string]: `${nodeDelay(0)}s` }}
                x={NODES[0].x + NODES[0].w + 10}
                y={cy(NODES[0])}
                fill="#8B897F"
                fontSize={10.5}
                dominantBaseline="central"
              >
                選択中のノード
              </text>
            </>
          )}
        </svg>
        </div>
      </div>
    </div>
  );
}

function Node({ n, delay }: { n: MapNode; delay: number }) {
  const root = n.tone === "root";
  const detail = n.tone === "detail";
  const fill = root ? "#D97757" : detail ? "#FBF1EC" : "#FFFFFF";
  const stroke = root ? "none" : detail ? "#D97757" : "#D7DAE1";
  const color = root ? "#FFFFFF" : detail ? "#8A4A31" : "#3A3D44";
  const mid = n.y + n.h / 2;

  return (
    <g className="ai-pop" style={{ ["--d" as string]: `${delay}s` }}>
      <rect x={n.x} y={n.y} width={n.w} height={n.h} rx={8} fill={fill} stroke={stroke} strokeWidth={1.5} />
      {detail ? (
        // 詳細ノードは複数行。左揃えで、行間はエディタと同じ感覚に合わせる。
        n.lines.map((line, i) => (
          <text key={line} x={n.x + 12} y={mid - 8 + i * 16} fill={color} fontSize={n.fs} dominantBaseline="central">
            {line}
          </text>
        ))
      ) : (
        <text
          x={n.x + n.w / 2}
          y={mid}
          fill={color}
          fontSize={n.fs}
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
