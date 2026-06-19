"use client";

import { useEffect, useState } from "react";

// Hero mind-map preview that plays two presentation scenes once on load, then
// settles to a static state (no infinite loops — keeps the page calm and avoids
// pinning the CPU). Switching scene remounts it (via React key) so its CSS
// build animations play from the start:
//   1) AgendaScene — show the table of contents (overview), then drill down into one item
//   2) FlowScene   — show the current business process, then the improved (shorter) one
// Keyframe classes (lp-edge / lp-node / lp-detail / lp-rise) are defined in Landing's <style>.

const SCENE1_MS = 7000;

export default function HeroMindmap() {
  const [scene, setScene] = useState(0);
  useEffect(() => {
    const t = setTimeout(() => setScene(1), SCENE1_MS);
    return () => clearTimeout(t);
  }, []);

  return (
    <div className="rounded-3xl border border-[#ECE9DE] bg-[#F6F7F9] p-3 shadow-[0_20px_60px_-25px_rgba(120,80,50,0.3)]">
      {scene === 0 ? <AgendaScene key="agenda" /> : <FlowScene key="flow" />}
    </div>
  );
}

// Orthogonal rounded connector mirroring the editor's elbow links.
function elbow(sx: number, sy: number, tx: number, ty: number, busX: number, r = 8) {
  const d = ty >= sy ? 1 : -1;
  return `M ${sx} ${sy} H ${busX - r} Q ${busX} ${sy} ${busX} ${sy + d * r} V ${ty - d * r} Q ${busX} ${ty} ${busX + r} ${ty} H ${tx}`;
}

// App-style white map node with an optional ⊖ collapse toggle on its right edge.
function MapNode({
  x, y, w, h, label, delay, fontSize = 13, toggle = false,
}: {
  x: number; y: number; w: number; h: number; label: string; delay: number; fontSize?: number; toggle?: boolean;
}) {
  const cy = y + h / 2;
  return (
    <g className="lp-node" style={{ ["--d" as string]: `${delay}s` }}>
      <rect x={x} y={y} width={w} height={h} rx={9} fill="#FFFFFF" stroke="#D7DAE1" strokeWidth={1.5} />
      <text x={x + w / 2} y={cy} fill="#3A3D44" fontSize={fontSize} fontWeight={500} textAnchor="middle" dominantBaseline="central">
        {label}
      </text>
      {toggle && (
        <>
          <circle cx={x + w} cy={cy} r={8} fill="#FFFFFF" stroke="#D7DAE1" strokeWidth={1.5} />
          <line x1={x + w - 3.5} y1={cy} x2={x + w + 3.5} y2={cy} stroke="#9AA0AB" strokeWidth={1.5} strokeLinecap="round" />
        </>
      )}
    </g>
  );
}

// Scene 1: agenda overview → drill-down into one item.
function AgendaScene() {
  return (
    <div className="lp-rise">
      <svg viewBox="0 0 560 360" className="h-auto w-full" role="img" aria-label="目次の全体像から、ひとつの議題を詳細アジェンダへ掘り下げるイメージ">
        <g fill="none" stroke="#C9CCD4" strokeWidth={2} strokeLinecap="round">
          <path className="lp-edge" style={{ ["--d" as string]: ".2s" }} d={elbow(179, 188, 270, 80, 240)} />
          <path className="lp-edge" style={{ ["--d" as string]: ".35s" }} d={elbow(179, 188, 270, 152, 240)} />
          <path className="lp-edge" style={{ ["--d" as string]: ".5s" }} d={elbow(179, 188, 270, 224, 240)} />
          <path className="lp-edge" style={{ ["--d" as string]: ".65s" }} d={elbow(179, 188, 270, 296, 240)} />
        </g>

        <g className="lp-node" style={{ ["--d" as string]: "0s" }}>
          <rect x={20} y={165} width={150} height={46} rx={10} fill="#D97757" />
          <text x={95} y={188} fill="#FFFFFF" fontSize={15} fontWeight={600} textAnchor="middle" dominantBaseline="central">
            本日のプレゼン
          </text>
          <circle cx={170} cy={188} r={8} fill="#FFFFFF" stroke="#E3C3B2" strokeWidth={1.5} />
          <line x1={166.5} y1={188} x2={173.5} y2={188} stroke="#C2613F" strokeWidth={1.5} strokeLinecap="round" />
        </g>

        <MapNode x={270} y={58} w={150} h={44} label="1. 現状の課題" delay={0.45} />
        <MapNode x={270} y={130} w={150} h={44} label="2. 解決策" delay={0.6} toggle />
        <MapNode x={270} y={202} w={150} h={44} label="3. 導入効果" delay={0.75} />
        <MapNode x={270} y={274} w={150} h={44} label="4. 今後の計画" delay={0.9} />

        <g className="lp-detail">
          <g fill="none" stroke="#C9CCD4" strokeWidth={2} strokeLinecap="round">
            <path d={elbow(429, 152, 468, 121, 446)} />
            <path d={elbow(429, 152, 468, 165, 446)} />
            <path d={elbow(429, 152, 468, 209, 446)} />
          </g>
          {[
            { label: "提供価値", y: 104 },
            { label: "コスト", y: 148 },
            { label: "導入事例", y: 192 },
          ].map((d) => (
            <g key={d.label}>
              <rect x={468} y={d.y} width={88} height={34} rx={9} fill="#FFFFFF" stroke="#D7DAE1" strokeWidth={1.5} />
              <text x={512} y={d.y + 17} fill="#3A3D44" fontSize={12} fontWeight={500} textAnchor="middle" dominantBaseline="central">
                {d.label}
              </text>
            </g>
          ))}
        </g>
      </svg>
    </div>
  );
}

// A single step box in the process flow.
function Step({
  x, y, label, delay, variant = "plain",
}: {
  x: number; y: number; label: string; delay: number; variant?: "plain" | "problem" | "improved";
}) {
  const w = 92;
  const h = 44;
  const fill = variant === "problem" ? "#FCEBEB" : variant === "improved" ? "#FBF1EC" : "#FFFFFF";
  const stroke = variant === "problem" ? "#E2A0A0" : variant === "improved" ? "#D97757" : "#D7DAE1";
  const textColor = variant === "problem" ? "#A33A3A" : variant === "improved" ? "#C2613F" : "#3A3D44";
  return (
    <g className="lp-node" style={{ ["--d" as string]: `${delay}s` }}>
      <rect x={x} y={y} width={w} height={h} rx={9} fill={fill} stroke={stroke} strokeWidth={1.5} />
      <text x={x + w / 2} y={y + h / 2} fill={textColor} fontSize={13} fontWeight={500} textAnchor="middle" dominantBaseline="central">
        {label}
      </text>
      {variant === "problem" && <circle cx={x + w} cy={y} r={5} fill="#D85A30" />}
    </g>
  );
}

// Scene 2: current business process → improved (shorter) process.
function FlowScene() {
  const arrow = (x1: number, x2: number, y: number, delay: string) => (
    <path className="lp-edge" style={{ ["--d" as string]: delay }} d={`M ${x1} ${y} H ${x2}`} markerEnd="url(#fa)" />
  );
  return (
    <div className="lp-rise">
      <svg viewBox="0 0 560 360" className="h-auto w-full" role="img" aria-label="現状の業務フローを示し、改善後の短いフローへ整理するイメージ">
        <defs>
          <marker id="fa" markerWidth="7" markerHeight="7" refX="5.5" refY="3" orient="auto">
            <path d="M0 0 L6 3 L0 6 z" fill="#9AA0AB" />
          </marker>
          <marker id="fb" markerWidth="8" markerHeight="8" refX="6" refY="3.2" orient="auto">
            <path d="M0 0 L6.5 3.2 L0 6.4 z" fill="#D97757" />
          </marker>
        </defs>

        {/* 現状フロー */}
        <g className="lp-node" style={{ ["--d" as string]: "0s" }}>
          <rect x={6} y={96} width={52} height={24} rx={12} fill="#EEECE4" />
          <text x={32} y={108} fill="#6F6E66" fontSize={12} fontWeight={500} textAnchor="middle" dominantBaseline="central">現状</text>
        </g>
        <g fill="none" stroke="#C9CCD4" strokeWidth={2} strokeLinecap="round">
          {arrow(170, 200, 118, ".25s")}
          {arrow(292, 322, 118, ".45s")}
          {arrow(414, 444, 118, ".65s")}
        </g>
        <Step x={78} y={96} label="受付" delay={0.1} />
        <Step x={200} y={96} label="確認" delay={0.3} />
        <Step x={322} y={96} label="手入力" delay={0.5} variant="problem" />
        <Step x={444} y={96} label="承認" delay={0.7} />

        {/* 改善の流れ */}
        <path
          className="lp-edge"
          style={{ ["--d" as string]: "2.6s" }}
          d="M 368 140 C 368 196, 256 178, 256 232"
          fill="none"
          stroke="#D97757"
          strokeWidth={2}
          strokeDasharray="5 4"
          markerEnd="url(#fb)"
        />
        <g className="lp-node" style={{ ["--d" as string]: "2.7s" }}>
          <text x={300} y={186} fill="#C2613F" fontSize={12} fontWeight={500} textAnchor="middle" dominantBaseline="central">改善</text>
        </g>

        {/* 改善後フロー */}
        <g className="lp-node" style={{ ["--d" as string]: "2.9s" }}>
          <rect x={6} y={236} width={62} height={24} rx={12} fill="#FBF1EC" />
          <text x={37} y={248} fill="#C2613F" fontSize={12} fontWeight={500} textAnchor="middle" dominantBaseline="central">改善後</text>
        </g>
        <g fill="none" stroke="#C9CCD4" strokeWidth={2} strokeLinecap="round">
          {arrow(170, 210, 258, "3.0s")}
          {arrow(302, 342, 258, "3.2s")}
        </g>
        <Step x={78} y={236} label="受付" delay={2.9} />
        <Step x={210} y={236} label="自動処理" delay={3.1} variant="improved" />
        <Step x={342} y={236} label="承認" delay={3.3} />

        <g className="lp-node" style={{ ["--d" as string]: "3.6s" }}>
          <rect x={446} y={247} width={100} height={26} rx={13} fill="#FBF1EC" stroke="#D97757" strokeWidth={1.5} />
          <text x={496} y={260} fill="#C2613F" fontSize={12} fontWeight={500} textAnchor="middle" dominantBaseline="central">2工程を短縮</text>
        </g>
      </svg>
    </div>
  );
}
