"use client";

import { useEffect, useRef } from "react";

export type ParticleAgentMode =
  | "idle"
  | "listening"
  | "thinking"
  | "voice"
  | "research"
  | "review"
  | "analyse";

export interface ParticleAgentProps {
  mode?: ParticleAgentMode;
  width?: number;
  height?: number;
  className?: string;
}

interface Pt {
  bx: number;
  by: number;
  bz: number;
  group: "head" | "body" | "orbit";
  phase: number;
  size: number;
}

const MODE_PALETTE: Record<
  ParticleAgentMode,
  { core: string; halo: string; label: string }
> = {
  idle: { core: "133,217,231", halo: "213,248,107", label: "Standing by" },
  listening: { core: "213,248,107", halo: "133,217,231", label: "Listening" },
  thinking: { core: "185,165,249", halo: "133,217,231", label: "Thinking" },
  voice: { core: "213,248,107", halo: "213,248,107", label: "Speaking" },
  research: { core: "133,217,231", halo: "185,165,249", label: "Retrieving" },
  review: { core: "242,135,127", halo: "185,165,249", label: "Checkpoint" },
  analyse: { core: "213,248,107", halo: "185,165,249", label: "Policy gate" },
};

function buildFigurePoints(): Pt[] {
  const pts: Pt[] = [];
  // Head sphere (Fibonacci lattice)
  const headN = 140;
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < headN; i++) {
    const y = 1 - (i / (headN - 1)) * 2;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = golden * i;
    pts.push({
      bx: Math.cos(theta) * r * 0.42,
      by: y * 0.44 - 0.34,
      bz: Math.sin(theta) * r * 0.4,
      group: "head",
      phase: i * 0.31,
      size: 1.35 + (i % 3) * 0.32,
    });
  }
  // Shoulders / torso figure silhouette
  const bodyN = 135;
  for (let i = 0; i < bodyN; i++) {
    const u = i / bodyN;
    const row = Math.floor(u * 10) / 10;
    const angle = (i * 2.39996) % (Math.PI * 2);
    const width = 0.24 + row * 0.56;
    const depth = 0.18 + row * 0.2;
    pts.push({
      bx: Math.cos(angle) * width,
      by: 0.22 + row * 0.62,
      bz: Math.sin(angle) * depth,
      group: "body",
      phase: i * 0.27,
      size: 1.15 + (i % 2) * 0.35,
    });
  }
  // Orbiting telemetry ring particles
  const orbitN = 48;
  for (let i = 0; i < orbitN; i++) {
    const a = (i / orbitN) * Math.PI * 2;
    pts.push({
      bx: Math.cos(a) * 0.86,
      by: -0.05 + Math.sin(a * 2) * 0.08,
      bz: Math.sin(a) * 0.86,
      group: "orbit",
      phase: a,
      size: 1.1,
    });
  }
  return pts;
}

export function ParticleAgent({
  mode = "idle",
  width = 210,
  height = 144,
  className = "",
}: ParticleAgentProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const modeRef = useRef(mode);
  modeRef.current = mode;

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

    const points = buildFigurePoints();
    let pointerX = 0;
    let pointerY = 0;
    let yaw = 0;
    let pitch = 0;

    const onMove = (event: MouseEvent) => {
      const rect = wrap.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      pointerX = Math.max(-1, Math.min(1, (event.clientX - cx) / 260));
      pointerY = Math.max(-1, Math.min(1, (event.clientY - cy) / 220));
    };
    window.addEventListener("mousemove", onMove, { passive: true });

    let raf = 0;
    let t = 0;
    let last = performance.now();

    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (document.hidden) return;

      const rect = wrap.getBoundingClientRect();
      const w = Math.max(120, rect.width || width);
      const h = Math.max(100, rect.height || height);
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

      if (!reduced) t += dt;
      const currentMode = modeRef.current;
      const palette = MODE_PALETTE[currentMode];

      // Follow cursor while idle; hold focused forward while working
      const targetYaw = currentMode === "idle" ? pointerX * 0.52 : 0;
      const targetPitch = currentMode === "idle" ? pointerY * 0.28 : 0;
      yaw += (targetYaw - yaw) * Math.min(1, dt * 6);
      pitch += (targetPitch - pitch) * Math.min(1, dt * 6);

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      const scale = Math.min(w, h) * 0.56;
      const cx = w * 0.5;
      const cy = h * 0.54;
      const cosY = Math.cos(yaw);
      const sinY = Math.sin(yaw);
      const cosP = Math.cos(pitch);
      const sinP = Math.sin(pitch);

      const projected: Array<{
        x: number;
        y: number;
        z: number;
        r: number;
        a: number;
        col: string;
      }> = [];

      for (const p of points) {
        let x = p.bx;
        let y = p.by;
        let z = p.bz;

        if (p.group === "orbit") {
          const speed =
            currentMode === "thinking" || currentMode === "research"
              ? 1.9
              : currentMode === "analyse"
                ? 2.4
                : 0.7;
          const a = p.phase + t * speed;
          const rad =
            currentMode === "listening"
              ? 0.76 + 0.1 * Math.sin(t * 6 + p.phase)
              : currentMode === "voice"
                ? 0.88 + 0.14 * Math.sin(t * 8 - p.phase * 2)
                : 0.84;
          x = Math.cos(a) * rad;
          z = Math.sin(a) * rad;
          y =
            (currentMode === "research" ? -0.22 : -0.05) +
            Math.sin(a * 2 + t * 2) * 0.1;
        } else {
          // Subtle mode-specific animation on the figure
          const breathe = Math.sin(t * 2.2 + p.phase) * 0.015;
          y += breathe;
          if (currentMode === "voice" && p.group === "head") {
            const pulse = 1 + 0.08 * Math.sin(t * 10 + p.by * 8);
            x *= pulse;
            z *= pulse;
          } else if (currentMode === "thinking" && p.group === "head") {
            const swirl = 0.04 * Math.sin(t * 5 + p.phase);
            x += swirl;
          } else if (currentMode === "listening" && p.group === "head") {
            const lean = -0.05;
            z += lean;
          } else if (currentMode === "review") {
            const drift = 0.025 * Math.sin(t * 3 + p.phase);
            y += drift;
          }

          // Rotate head toward cursor when idle
          if (p.group === "head") {
            const rx = x * cosY - z * sinY;
            const rz = x * sinY + z * cosY;
            const ry = y * cosP - rz * sinP;
            const rz2 = y * sinP + rz * cosP;
            x = rx;
            y = ry;
            z = rz2;
          }
        }

        const perspective = 2.4 / (2.4 - z);
        const sx = cx + x * scale * perspective;
        const sy = cy + y * scale * perspective;
        const depthAlpha = Math.max(0.18, Math.min(0.98, (z + 1.1) / 1.85));
        const col = p.group === "orbit" ? palette.halo : palette.core;
        projected.push({
          x: sx,
          y: sy,
          z,
          r: Math.max(0.75, p.size * perspective * 0.85),
          a: p.group === "orbit" ? depthAlpha * 0.72 : depthAlpha,
          col,
        });
      }

      projected.sort((a, b) => a.z - b.z);
      for (const dot of projected) {
        ctx.fillStyle = `rgba(${dot.col},${dot.a.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(dot.x, dot.y, dot.r, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("mousemove", onMove);
      mq.removeEventListener?.("change", onMq);
    };
  }, [width, height]);

  const info = MODE_PALETTE[mode];

  return (
    <div
      ref={wrapRef}
      data-testid="particle-agent"
      data-mode={mode}
      className={`relative overflow-hidden rounded-xl ${className}`}
      style={{
        height,
        background:
          "radial-gradient(circle at 50% 42%, rgba(133,217,231,0.11) 0%, rgba(16,18,21,0.96) 72%)",
        border: "1px solid rgba(255,255,255,0.08)",
      }}
      aria-label={`Particle Agent status: ${info.label}`}
    >
      <canvas ref={canvasRef} className="block h-full w-full" aria-hidden />
      <div
        className="pointer-events-none absolute bottom-2 left-2.5 right-2.5 flex items-center justify-between text-[10px]"
        style={{
          fontFamily:
            "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
          color: "#9aa2ae",
        }}
      >
        <span style={{ color: `rgb(${info.core})` }}>
          ● {mode.toUpperCase()}
        </span>
        <span>{info.label}</span>
      </div>
    </div>
  );
}
