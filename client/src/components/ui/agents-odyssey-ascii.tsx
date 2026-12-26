"use client";

import { useEffect, useRef } from "react";

export interface AgentsOdysseyAsciiProps {
  active?: boolean;
  height?: number;
  label?: string;
  className?: string;
}

const ASCII_RAMP = " .:-=+*#%@";

export function AgentsOdysseyAscii({
  active = false,
  height = 54,
  label = "AGENTS ODYSSEY · TRI-AGENT TERMINAL SIGNAL",
  className = "",
}: AgentsOdysseyAsciiProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const activeRef = useRef(active);
  activeRef.current = active;

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    let reduced = mq.matches;
    const onMq = () => {
      reduced = mq.matches;
    };
    mq.addEventListener?.("change", onMq);

    let mouseX = 0.5;
    const onMove = (event: MouseEvent) => {
      const r = wrap.getBoundingClientRect();
      if (r.width > 0) {
        mouseX = Math.max(0, Math.min(1, (event.clientX - r.left) / r.width));
      }
    };
    wrap.addEventListener("mousemove", onMove, { passive: true });

    let raf = 0;
    let t = 0;
    let last = performance.now();

    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (document.hidden) return;

      const r = wrap.getBoundingClientRect();
      const w = Math.max(200, r.width);
      const h = Math.max(40, r.height || height);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      if (
        canvas.width !== Math.round(w * dpr) ||
        canvas.height !== Math.round(h * dpr)
      ) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
        canvas.style.width = `${w}px`;
        canvas.style.height = `${h}px`;
      }

      if (!reduced) t += dt * (activeRef.current ? 1.8 : 0.85);

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      const cellW = 7.5;
      const cellH = 10;
      const cols = Math.floor(w / cellW);
      const rows = Math.max(3, Math.floor(h / cellH));

      ctx.font = `600 9px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      for (let row = 0; row < rows; row++) {
        const ny = (row + 0.5) / rows;
        for (let col = 0; col < cols; col++) {
          const nx = (col + 0.5) / cols;
          const wave1 = Math.sin(nx * 11 - t * 1.9 + ny * 3.1);
          const wave2 = Math.cos(nx * 6.5 + t * 1.2 - ny * 4.4);
          const focus = Math.exp(-(((nx - mouseX) / 0.18) ** 2));
          const energy = Math.max(
            0,
            Math.min(1, 0.34 + 0.28 * wave1 + 0.22 * wave2 + 0.32 * focus)
          );
          if (energy < 0.22) continue;

          const idx = Math.min(
            ASCII_RAMP.length - 1,
            Math.floor(energy * ASCII_RAMP.length)
          );
          const ch = ASCII_RAMP[idx];
          if (!ch || ch === " ") continue;

          const isLime = focus > 0.45 || (activeRef.current && energy > 0.74);
          const isCyan = !isLime && energy > 0.56;
          ctx.fillStyle = isLime
            ? `rgba(213,248,107,${(0.24 + energy * 0.52).toFixed(3)})`
            : isCyan
              ? `rgba(133,217,231,${(0.18 + energy * 0.38).toFixed(3)})`
              : `rgba(185,165,249,${(0.12 + energy * 0.25).toFixed(3)})`;
          ctx.fillText(ch, (col + 0.5) * cellW, (row + 0.5) * cellH);
        }
      }
    };

    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      wrap.removeEventListener("mousemove", onMove);
      mq.removeEventListener?.("change", onMq);
    };
  }, [height]);

  return (
    <div
      ref={wrapRef}
      data-testid="agents-odyssey-ascii"
      className={`odyssey-ascii-strip ${className}`}
      style={{ height }}
      aria-label="Agents Odyssey ASCII terminal backdrop"
    >
      <canvas ref={canvasRef} className="block h-full w-full" aria-hidden />
      <div className="odyssey-ascii-overlay">
        <span>{label}</span>
        <span>VOICE · MEMORY · LONG-HORIZON</span>
      </div>
    </div>
  );
}
