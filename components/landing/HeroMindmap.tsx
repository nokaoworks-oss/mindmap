"use client";

import { useEffect, useState } from "react";

// Hero mind-map preview. Plays three scenes once on load, then settles on the
// last one (no infinite loop — keeps the page calm and avoids pinning the CPU).
// Switching scene remounts it (via React key) so its CSS build animations replay.
//
// どのシーンも同じ物語を語る:
//   1) 打合せ中に、相手の発言をそのまま枝として書き取る（議事録）
//   2) そのうちの一枝を AI が広げ、言葉にされていなかった中身を補足する
// 違うのはアプリのどのレイアウトで描くか。エディタの LayoutPicker と同じ形にしてある:
//   1) 右マップ（map-right）      … 中心から放射、コネクタは曲線
//   2) 右ツリー ＋ タイムライン(右) … 縦バスから枝、一枝だけ横一列の流れ
//   3) 組織図(下) ＋ 縦テーブル     … 上から下へバス、一枝だけ格子（コネクタなし・辺を共有）
// Keyframe classes (lp-edge / lp-node) are defined in Landing's <style>.

const SCENE_MS = 4500;
const VB = { w: 580, h: 330 };

// --- 配色（エディタの見た目に合わせる） ---
const INK = "var(--color-node-ink)";
const LINE = "var(--color-connector)";
const AI_LINE = "var(--color-accent-line)";
const AI_FILL = "var(--color-accent-soft)";
const AI_STROKE = "var(--color-accent)";
const AI_INK = "var(--color-accent-ink)";
// 注釈系の既定色は themes.ts の annotation と同じ（枠で囲む / 要約 / 関連線）。
const BOUNDARY = "#6366f1";
const SUMMARY = "#7c3aed";
const RELATION = "#0891b2";

export default function HeroMindmap() {
  const [scene, setScene] = useState(0);
  useEffect(() => {
    if (scene >= SCENES.length - 1) return; // 最後まで来たら止める（ループしない）
    const t = setTimeout(() => setScene((s) => s + 1), SCENE_MS);
    return () => clearTimeout(t);
  }, [scene]);

  const Scene = SCENES[scene];
  return (
    <div className="rounded-3xl border border-line bg-canvas p-3 shadow-[0_20px_60px_-25px_rgba(70,75,120,0.3)]">
      <Scene key={scene} />
    </div>
  );
}

// ── 共通パーツ ──────────────────────────────────────────

function Frame({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <svg viewBox={`0 0 ${VB.w} ${VB.h}`} className="h-auto w-full" role="img" aria-label={label}>
      <defs>
        <marker id="hero-rel-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" fill={RELATION} />
        </marker>
      </defs>
      {children}
    </svg>
  );
}

// 「枠で囲む」。アプリと同じく、塗りは最背面・破線の枠とラベルは最前面に分けて描く。
type Box = { x: number; y: number; w: number; h: number };

function BoundaryFill({ x, y, w, h, delay }: Box & { delay: number }) {
  return (
    <rect
      className="lp-fade"
      style={{ ["--d" as string]: `${delay}s` }}
      x={x} y={y} width={w} height={h} rx={14}
      fill={BOUNDARY} fillOpacity={0.07}
    />
  );
}

function BoundaryFrame({ x, y, w, h, label, delay }: Box & { label: string; delay: number }) {
  return (
    <g className="lp-fade" style={{ ["--d" as string]: `${delay}s` }}>
      <rect x={x} y={y} width={w} height={h} rx={14} fill="none" stroke={BOUNDARY} strokeWidth={1.5} strokeDasharray="6 4" />
      <text x={x + 10} y={y + 14} fill={BOUNDARY} fontSize={13} fontWeight={600}>
        {label}
      </text>
    </g>
  );
}

// 「要約」。まとめた範囲の右側に括弧を出し、その外側にラベルを置く。
// 括弧の形は computeSummaryBraces と同じ（右へ 16 ふくらむ二次ベジェ、余白 12）。
function SummaryBrace({
  x, top, bottom, label, delay,
}: {
  x: number; top: number; bottom: number; label: string; delay: number;
}) {
  const K = 16; // brace depth
  const ym = (top + bottom) / 2;
  return (
    <g className="lp-fade" style={{ ["--d" as string]: `${delay}s` }}>
      <path
        d={`M${x},${top} Q${x + K},${top} ${x + K},${ym} Q${x + K},${bottom} ${x},${bottom}`}
        fill="none"
        stroke={SUMMARY}
        strokeWidth={2}
      />
      <text x={x + K + 8} y={ym} dominantBaseline="central" fontSize={14} fontWeight={600} fill={SUMMARY}>
        {label}
      </text>
    </g>
  );
}

// 「関連線」。離れたノードどうしを結ぶ点線＋矢印。ラベルは白フチ付きで線の上に置く。
function Relation({
  d, label, labelX, labelY, delay,
}: {
  d: string; label: string; labelX: number; labelY: number; delay: number;
}) {
  return (
    <g className="lp-fade" style={{ ["--d" as string]: `${delay}s` }}>
      <path d={d} fill="none" stroke={RELATION} strokeWidth={2} strokeDasharray="6 4" markerEnd="url(#hero-rel-arrow)" />
      <text
        x={labelX} y={labelY} textAnchor="middle" dominantBaseline="central"
        fontSize={12} fontWeight={500} fill={RELATION}
        stroke="var(--color-canvas)" strokeWidth={4} paintOrder="stroke" strokeLinejoin="round"
      >
        {label}
      </text>
    </g>
  );
}

// 角丸ノード。tone で 中心 / 通常 / AI 補足 を出し分ける。
function Node({
  x, y, w, h, text, delay, tone = "plain", fontSize = 12.5,
}: {
  x: number; y: number; w: number; h: number; text: string; delay: number;
  tone?: "root" | "plain" | "ai"; fontSize?: number;
}) {
  const fill = tone === "root" ? AI_STROKE : tone === "ai" ? AI_FILL : "#FFFFFF";
  const stroke = tone === "root" ? "none" : tone === "ai" ? AI_STROKE : "var(--color-node-line)";
  const color = tone === "root" ? "#FFFFFF" : tone === "ai" ? AI_INK : INK;
  return (
    <g className="lp-node" style={{ ["--d" as string]: `${delay}s` }}>
      <rect x={x} y={y} width={w} height={h} rx={9} fill={fill} stroke={stroke} strokeWidth={1.5} />
      <text
        x={x + w / 2}
        y={y + h / 2}
        fill={color}
        fontSize={fontSize}
        fontWeight={tone === "root" ? 600 : 500}
        textAnchor="middle"
        dominantBaseline="central"
      >
        {text}
      </text>
    </g>
  );
}

// 2 行の AI 補足ノード（角丸）。
function AiNode({
  x, y, w, h, lines, delay,
}: {
  x: number; y: number; w: number; h: number; lines: [string, string]; delay: number;
}) {
  return (
    <g className="lp-node" style={{ ["--d" as string]: `${delay}s` }}>
      <rect x={x} y={y} width={w} height={h} rx={9} fill={AI_FILL} stroke={AI_STROKE} strokeWidth={1.5} />
      {lines.map((line, i) => (
        <text key={line} x={x + 12} y={y + h / 2 - 8 + i * 17} fill={AI_INK} fontSize={11} fontWeight={500} dominantBaseline="central">
          {line}
        </text>
      ))}
    </g>
  );
}

// 縦テーブルのセル。角は立てて、隣のセルと辺を共有する（コネクタは引かない）。
function Cell({
  x, y, w, h, lines, delay, tone = "ai",
}: {
  x: number; y: number; w: number; h: number; lines: string[]; delay: number; tone?: "plain" | "ai";
}) {
  const ai = tone === "ai";
  return (
    <g className="lp-node" style={{ ["--d" as string]: `${delay}s` }}>
      <rect x={x} y={y} width={w} height={h} fill={ai ? AI_FILL : "#FFFFFF"} stroke={ai ? AI_STROKE : "var(--color-node-line)"} strokeWidth={1.5} />
      {lines.map((line, i) => (
        <text
          key={line}
          x={x + 11}
          y={y + h / 2 - (lines.length - 1) * 8.5 + i * 17}
          fill={ai ? AI_INK : INK}
          fontSize={ai ? 10.5 : 12.5}
          fontWeight={500}
          dominantBaseline="central"
        >
          {line}
        </text>
      ))}
    </g>
  );
}

function Chip({ x, y, w, text, delay }: { x: number; y: number; w: number; text: string; delay: number }) {
  return (
    <g className="lp-node" style={{ ["--d" as string]: `${delay}s` }}>
      <rect x={x} y={y} width={w} height={24} rx={12} fill={AI_FILL} stroke="var(--color-accent-line)" strokeWidth={1} />
      <text x={x + w / 2} y={y + 12} fill="var(--color-accent-hover)" fontSize={11} fontWeight={500} textAnchor="middle" dominantBaseline="central">
        {text}
      </text>
    </g>
  );
}

function AiTag({
  x, y, delay, anchor = "middle",
}: {
  x: number; y: number; delay: number; anchor?: "middle" | "start";
}) {
  return (
    <g className="lp-node" style={{ ["--d" as string]: `${delay}s` }}>
      <text x={x} y={y} fill="var(--color-accent-hover)" fontSize={11.5} fontWeight={600} textAnchor={anchor}>
        ✦ AI が補足
      </text>
    </g>
  );
}

function Edge({ d, delay, ai = false }: { d: string; delay: number; ai?: boolean }) {
  return (
    <path
      className="lp-edge"
      style={{ ["--d" as string]: `${delay}s` }}
      d={d}
      fill="none"
      stroke={ai ? AI_LINE : LINE}
      strokeWidth={2}
      strokeLinecap="round"
    />
  );
}

// 子を持つ印（⊖）。AI が広げた枝に付く。
function Toggle({ cx, cy, delay }: { cx: number; cy: number; delay: number }) {
  return (
    <g className="lp-node" style={{ ["--d" as string]: `${delay}s` }}>
      <circle cx={cx} cy={cy} r={8} fill="#FFFFFF" stroke={AI_STROKE} strokeWidth={1.5} />
      <line x1={cx - 3.5} y1={cy} x2={cx + 3.5} y2={cy} stroke="var(--color-accent-hover)" strokeWidth={1.5} strokeLinecap="round" />
    </g>
  );
}

// map-right のコネクタ（曲線）。tree/timeline の直角コネクタと描き分ける。
const curve = (sx: number, sy: number, tx: number, ty: number) =>
  `M ${sx} ${sy} C ${(sx + tx) / 2} ${sy}, ${(sx + tx) / 2} ${ty}, ${tx} ${ty}`;

// ── シーン1: 右マップ（map-right） ──────────────────────
// 中心から放射状に枝が出て、コネクタは曲線。AI は真ん中の枝を広げる。
function SceneMapRight() {
  const MID = 165;
  const root = { x: 14, y: MID - 26, w: 152, h: 52 };
  const memo = { x: 212, w: 162, h: 44 };
  const memos = [
    { cy: 75, text: "月末に一括で作成" },
    { cy: MID, text: "金額は目視でチェック" },
    { cy: 255, text: "郵送とPDFが混在" },
  ];
  const note = { x: 400, w: 170, h: 56 };
  const notes: { cy: number; lines: [string, string] }[] = [
    { cy: 133, lines: ["請求書と受注データを", "1件ずつ突き合わせている"] },
    { cy: 197, lines: ["件数が多い月末は", "確認が翌営業日にずれる"] },
  ];

  // 書き取ったメモ 3 本を「枠で囲む」でひとまとまりにする。
  const box = { x: 198, y: 31, w: 190, h: 260 };

  return (
    <Frame label="右マップのレイアウトで、請求業務の打合せメモを枠で囲んでまとめ、そのうちの一つを AI が具体的な内容で補足しているイメージ">
      <BoundaryFill {...box} delay={1.0} />
      {memos.map((m, i) => (
        <Edge key={m.text} d={curve(root.x + root.w, MID, memo.x, m.cy)} delay={0.25 + i * 0.2} />
      ))}
      {notes.map((n, j) => (
        <Edge key={n.lines[0]} d={curve(memo.x + memo.w, MID, note.x, n.cy)} delay={1.6 + j * 0.15} ai />
      ))}

      <Chip x={14} y={101} w={112} text="議事録 ・ 10/2" delay={0.1} />
      <Node {...root} text="請求業務ヒアリング" delay={0} tone="root" fontSize={13} />

      {memos.map((m, i) => (
        <Node key={m.text} x={memo.x} y={m.cy - memo.h / 2} w={memo.w} h={memo.h} text={m.text} delay={0.35 + i * 0.2} />
      ))}

      <BoundaryFrame {...box} label="打合せで出た現状" delay={1.0} />

      <Toggle cx={memo.x + memo.w} cy={MID} delay={1.5} />
      <AiTag x={note.x + note.w / 2} y={88} delay={1.5} />
      {notes.map((n, j) => (
        <AiNode key={n.lines[0]} x={note.x} y={n.cy - note.h / 2} w={note.w} h={note.h} lines={n.lines} delay={1.75 + j * 0.15} />
      ))}
    </Frame>
  );
}

// ── シーン2: 右ツリー ＋ タイムライン(右) ────────────────
// 中心の下に縦バスが降り、枝が段に並ぶ。「対応の流れ」の枝だけタイムラインで横一列に伸びる。
function SceneTreeTimeline() {
  const root = { x: 14, y: 20, w: 160, h: 44 };
  const BUS = 42; // 縦バス
  const kid = { x: 72, w: 168, h: 42 };
  const kids = [
    { cy: 96, text: "電話とメールで受付" },
    { cy: 152, text: "対応の流れ" },
    { cy: 252, text: "履歴はExcelで管理" },
  ];
  const step = { w: 94, h: 42, cy: 152 };
  const steps = [
    { x: 266, text: "受付" },
    { x: 374, text: "一次回答" },
    { x: 482, text: "クローズ" },
  ];
  const note = { x: 280, w: 176, h: 52 };
  const notes: { cy: number; lines: [string, string] }[] = [
    { cy: 228, lines: ["担当者ごとに別ファイルで", "全体の傾向が見えない"] },
    { cy: 288, lines: ["過去の対応を探せず", "同じ質問を調べ直している"] },
  ];

  return (
    <Frame label="右ツリーとタイムラインのレイアウトで、問い合わせ対応の打合せメモを段に並べ、離れた工程どうしを関連線で結び、一つのノードを AI が具体的な内容で補足しているイメージ">
      {/* 右ツリー：中心の下から縦バスが降り、各枝へ横に入る */}
      <Edge d={`M ${BUS} ${root.y + root.h} V ${kids[kids.length - 1].cy}`} delay={0.2} />
      {kids.map((k, i) => (
        <Edge key={k.text} d={`M ${BUS} ${k.cy} H ${kid.x}`} delay={0.35 + i * 0.2} />
      ))}
      {/* タイムライン：等間隔の箱を短い横線でつなぐ */}
      <Edge d={`M ${kid.x + kid.w} ${step.cy} H ${steps[0].x}`} delay={0.95} />
      {steps.slice(1).map((s, i) => (
        <Edge key={s.text} d={`M ${steps[i].x + step.w} ${step.cy} H ${s.x}`} delay={1.15 + i * 0.2} />
      ))}
      {/* AI 補足 */}
      {notes.map((n, j) => (
        <Edge key={n.lines[0]} d={elbow(kid.x + kid.w, kids[2].cy, note.x, n.cy, 262)} delay={1.8 + j * 0.15} ai />
      ))}

      <Node {...root} text="問い合わせ対応" delay={0} tone="root" fontSize={13} />
      <Chip x={186} y={35} w={112} text="議事録 ・ 10/9" delay={0.1} />

      {kids.map((k, i) => (
        <Node key={k.text} x={kid.x} y={k.cy - kid.h / 2} w={kid.w} h={kid.h} text={k.text} delay={0.45 + i * 0.2} />
      ))}
      {steps.map((s, i) => (
        <Node key={s.text} x={s.x} y={step.cy - step.h / 2} w={step.w} h={step.h} text={s.text} delay={1.05 + i * 0.2} fontSize={12} />
      ))}

      {/* 関連線: 一次回答を挟まず「受付」から直接「クローズ」へ抜ける流れを結ぶ */}
      <Relation
        d="M 313 131 Q 421 88, 529 131"
        label="即日クローズ"
        labelX={421}
        labelY={101}
        delay={1.5}
      />

      <Toggle cx={kid.x + kid.w} cy={kids[2].cy} delay={1.7} />
      <AiTag x={note.x + 2} y={196} delay={1.7} anchor="start" />
      {notes.map((n, j) => (
        <AiNode key={n.lines[0]} x={note.x} y={n.cy - note.h / 2} w={note.w} h={note.h} lines={n.lines} delay={1.95 + j * 0.15} />
      ))}
    </Frame>
  );
}

// ── シーン3: 組織図(下) ＋ 縦テーブル ───────────────────
// 中心から下へバスが伸びて枝が横一列に並ぶ。「数量がずれる」の枝は縦テーブルになり、
// AI の補足がセルとして積み上がる（テーブルは辺を共有するのでコネクタを引かない）。
function SceneOrgTable() {
  // 右端は要約の括弧とラベルに使うので、表は少し左に寄せて幅を詰めてある。
  const root = { x: 88, y: 28, w: 160, h: 46 };
  const ROOT_CX = root.x + root.w / 2;
  const BUS_Y = 100;
  const ROW_Y = 142;
  const kid = { x: 14, y: ROW_Y, w: 140, h: 46 };
  const KID_CX = kid.x + kid.w / 2;

  const head = { x: 190, y: ROW_Y, w: 124, h: 162 }; // 縦テーブルの見出しセル
  const HEAD_CX = head.x + head.w / 2;
  const cell = { x: 314, w: 140, h: 54 };
  const cells: [string, string][] = [
    ["入出庫の記録が", "その日のうちに入らない"],
    ["返品分が在庫に", "戻されないことがある"],
    ["出荷直前に不足が判明し", "急な手配が発生する"],
  ];

  return (
    <Frame label="組織図と縦テーブルのレイアウトで、在庫管理の打合せメモを並べ、AI が補足した内容を要約でひとことにまとめているイメージ">
      {/* 組織図：中心から下へ降り、横バスから各枝へ落とす */}
      <Edge d={`M ${ROOT_CX} ${root.y + root.h} V ${BUS_Y}`} delay={0.2} />
      <Edge d={`M ${KID_CX} ${BUS_Y} H ${HEAD_CX}`} delay={0.3} />
      <Edge d={`M ${KID_CX} ${BUS_Y} V ${ROW_Y}`} delay={0.45} />
      <Edge d={`M ${HEAD_CX} ${BUS_Y} V ${ROW_Y}`} delay={0.45} />

      <Node {...root} text="在庫管理の要件整理" delay={0} tone="root" fontSize={13} />
      <Chip x={310} y={39} w={116} text="議事録 ・ 10/16" delay={0.1} />

      <Node {...kid} text="棚卸は月次で実施" delay={0.55} />
      {/* 縦テーブル：見出しセルが行数ぶんの高さを持ち、右に子セルが積む */}
      <Cell {...head} lines={["数量がずれる"]} delay={0.65} tone="plain" />
      <AiTag x={cell.x + cell.w / 2} y={134} delay={1.5} />
      {cells.map((lines, i) => (
        <Cell key={lines[0]} x={cell.x} y={ROW_Y + i * cell.h} w={cell.w} h={cell.h} lines={lines} delay={1.6 + i * 0.15} />
      ))}

      {/* 要約：AI が並べた 3 つを、ひとことにまとめ直す */}
      <SummaryBrace
        x={cell.x + cell.w + 12}
        top={ROW_Y}
        bottom={ROW_Y + cells.length * cell.h}
        label="記録の遅れ"
        delay={2.1}
      />
    </Frame>
  );
}

const SCENES = [SceneMapRight, SceneTreeTimeline, SceneOrgTable];

// Orthogonal rounded connector mirroring the editor's elbow links.
function elbow(sx: number, sy: number, tx: number, ty: number, busX: number, r = 8) {
  if (Math.abs(ty - sy) < r * 2) return `M ${sx} ${sy} H ${tx}`; // 高さがほぼ同じなら直線
  const d = ty >= sy ? 1 : -1;
  return `M ${sx} ${sy} H ${busX - r} Q ${busX} ${sy} ${busX} ${sy + d * r} V ${ty - d * r} Q ${busX} ${ty} ${busX + r} ${ty} H ${tx}`;
}
