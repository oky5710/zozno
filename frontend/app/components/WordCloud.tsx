"use client";
import { useEffect, useRef } from "react";

export interface Term { word: string; count: number; docs: number }

export default function WordCloud({ top, metric, id, label, empty }: {
  top: Term[]; metric: "count" | "docs"; id: string; label: string; empty: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, 1400, 880);
    const style = getComputedStyle(canvas);
    const boxes: { x: number; y: number; w: number; h: number }[] = [];
    const colors = ["navy", "grass", "deep", "rust", "ink"].map(k => style.getPropertyValue("--zz-" + k).trim());
    ctx.textBaseline = "middle";
    ctx.textAlign = "center";
    top.forEach((term, index) => {
      const value = term[metric];
      let size = Math.round(29 + 101 * Math.sqrt(value / top[0][metric]));
      for (; size >= 22; size = Math.floor(size * 0.82)) {
        ctx.font = "700 " + size + "px -apple-system, 'Apple SD Gothic Neo', 'Noto Sans CJK KR', sans-serif";
        const w = ctx.measureText(term.word).width / 2 + 9, h = size * 0.62;
        for (let i = 0; i < 1100; i++) {
          const angle = i * 2.4, radius = Math.sqrt(i) * 21;
          const x = 700 + Math.cos(angle) * radius, y = 440 + Math.sin(angle) * radius * 0.64;
          if (x < w || x + w > 1400 || y < h || y + h > 880) continue;
          if (boxes.some(b => Math.abs(b.x - x) < w + b.w && Math.abs(b.y - y) < h + b.h)) continue;
          boxes.push({ x, y, w, h });
          ctx.fillStyle = colors[index % colors.length];
          ctx.fillText(term.word, x, y);
          return;
        }
      }
    });
  }, [top, metric]);
  return (
    <div>
      <canvas id={id} ref={ref} width={1400} height={880} hidden={!top.length} aria-label={label} />
      <p id={id === "cloud" ? "noTerms" : "noLyrics"} hidden={!!top.length}>{empty}</p>
    </div>
  );
}
