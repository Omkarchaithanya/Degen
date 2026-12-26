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
  caption?: string;
  width?: number;
  height?: number;
  className?: string;
}

interface Pt {
  bx: number;
  by: number;
  bz: number;
  group: "head" | "visor" | "core" | "body" | "orbitA" | "orbitB";
  phase: number;
  size: number;
}

const MODE_PALETTE: Record<
  ParticleAgentMode,
  { core: string; halo: string; accent: string; label: string; badge: string }
> = {
  idle: {
    core: "133,217,231",
    halo: "213,248,107",
    accent: "185,165,249",
    label: "Standing by · cursor tracking",
    badge: "STANDBY",
  },
  listening: {
    core: "213,248,107",
    halo: "133,217,231",
    accent: "213,248,107",
    label: "Listening · pulling audio",
    badge: "LISTENING",
  },
  thinking: {
    core: "185,165,249",
    halo: "133,217,231",
    accent: "213,248,107",
    label: "Inferring grounded reply",
    badge: "INFERRING",
  },
  voice: {
    core: "213,248,107",
    halo: "133,217,231",
    accent: "213,248,107",
    label: "Speaking · voice output",
    badge: "SPEAKING",
  },
  research: {
    core: "133,217,231",
    halo: "185,165,249",
    accent: "213,248,107",
    label: "Retrieving course records",
    badge: "RETRIEVING",
  },
  review: {
    core: "242,135,127",
    halo: "185,165,249",
    accent: "242,135,127",
    label: "Checkpoint saved · recovery",
    badge: "CHECKPOINT",
  },
  analyse: {
    core: "213,248,107",
    halo: "185,165,249",
    accent: "133,217,231",
    label: "Policy gate verified",
    badge: "POLICY GATE",
  },
};

function buildHologramPoints(): Pt[] {
  const pts: Pt[] = [];
  const golden = Math.PI * (3 - Math.sqrt(5));

  // 1. Sculpted head lattice (190 points)
  const headN = 190;
  for (let i = 0; i < headN; i++) {
    const y = 1 - (i / (headN - 1)) * 2;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = golden * i;
    // Slight oval human cranium contour
    const rx = Math.cos(theta) * r * 0.41;
    const ry = y * 0.46 - 0.34;
    const rz = Math.sin(theta) * r * 0.39;
    pts.push({
      bx: rx,
      by: ry,
      bz: rz,
      group: "head",
      phase: i * 0.29,
      size: 1.15 + (i % 4) * 0.24,
    });
  }

  // 2. Luminous neural visor / twin focal eyes (22 points)
  for (let i = 0; i < 18; i++) {
    const u = (i / 17) * 2 - 1;
    pts.push({
      bx: u * 0.25,
      by: -0.37 + Math.abs(u) * 0.03,
      bz: 0.37 - u * u * 0.07,
      group: "visor",
      phase: i * 0.45,
      size: 1.55,
    });
  }

  // 3. Inner neural core cluster (28 points)
  for (let i = 0; i < 28; i++) {
    const y = 1 - (i / 27) * 2;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = golden * i * 1.7;
    pts.push({
      bx: Math.cos(theta) * r * 0.17,
      by: y * 0.17 - 0.34,
      bz: Math.sin(theta) * r * 0.17,
      group: "core",
      phase: i * 0.53,
      size: 1.45,
    });
  }

  // 4. Neck & sculpted shoulders/torso silhouette (145 points)
  const bodyN = 145;
  for (let i = 0; i < bodyN; i++) {
    const u = i / bodyN;
    const row = Math.floor(u * 12) / 12;
    const angle = (i * 2.39996) % (Math.PI * 2);
    // Tapered neck transitioning into broad shoulders
    const neckBlend = Math.min(1, row * 2.2);
    const width = 0.16 + neckBlend * 0.54 + Math.sin(row * Math.PI) * 0.08;
    const depth = 0.14 + neckBlend * 0.18;
    pts.push({
      bx: Math.cos(angle) * width,
      by: 0.14 + row * 0.72,
      bz: Math.sin(angle) * depth,
      group: "body",
      phase: i * 0.23,
      size: 1.05 + (i % 3) * 0.22,
    });
  }

  // 5. Primary tilted orbital telemetry ring (54 points)
  const orbitAN = 54;
  for (let i = 0; i < orbitAN; i++) {
    const a = (i / orbitAN) * Math.PI * 2;
    pts.push({
      bx: Math.cos(a) * 0.92,
      by: -0.06,
      bz: Math.sin(a) * 0.92,
      group: "orbitA",
      phase: a,
      size: i % 9 === 0 ? 1.95 : 0.95,
    });
  }

  // 6. Counter-rotating upper halo ring (36 points)
  const orbitBN = 36;
  for (let i = 0; i < orbitBN; i++) {
    const a = (i / orbitBN) * Math.PI * 2;
    pts.push({
      bx: Math.cos(a) * 0.68,
      by: -0.36,
      bz: Math.sin(a) * 0.68,
      group: "orbitB",
      phase: a,
      size: i % 6 === 0 ? 1.7 : 0.85,
    });
  }

  return pts;
}

export function ParticleAgent({
  mode = "idle",
  caption,
  width = 230,
  height = 196,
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

    const points = buildHologramPoints();
    let pointerX = 0;
    let pointerY = 0;
    let yaw = 0;
    let pitch = 0;

    const onMove = (event: MouseEvent) => {
      const rect = wrap.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      pointerX = Math.max(-1, Math.min(1, (event.clientX - cx) / 320));
      pointerY = Math.max(-1, Math.min(1, (event.clientY - cy) / 260));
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
      const w = Math.max(140, rect.width || width);
      const h = Math.max(130, rect.height || height);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (
        canvas.width !== Math.round(w * dpr) ||
        canvas.height !== Math.round(h * dpr)
      ) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }

      if (!reduced) t += dt;
      const currentMode = modeRef.current;
      const palette = MODE_PALETTE[currentMode];

      // Smooth cursor parallax in standby; subtle live oscillation while working
      const targetYaw =
        currentMode === "idle"
          ? pointerX * 0.58 + Math.sin(t * 0.65) * 0.1
          : Math.sin(t * 1.1) * 0.16;
      const targetPitch =
        currentMode === "idle"
          ? pointerY * 0.28 + Math.cos(t * 0.5) * 0.04
          : Math.cos(t * 0.9) * 0.06;
      yaw += (targetYaw - yaw) * Math.min(1, dt * 6);
      pitch += (targetPitch - pitch) * Math.min(1, dt * 6);

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      const scale = Math.min(w, h) * 0.54;
      const cx = w * 0.5;
      const cy = h * 0.55;

      // Ambient holographic radial bloom behind core
      const glowPulse =
        currentMode === "voice" || currentMode === "listening"
          ? 0.22 + 0.08 * Math.sin(t * 7)
          : currentMode === "thinking" || currentMode === "research"
            ? 0.2 + 0.06 * Math.sin(t * 4.5)
            : 0.14 + 0.03 * Math.sin(t * 1.8);
      const grad = ctx.createRadialGradient(
        cx,
        cy - scale * 0.28,
        6,
        cx,
        cy - scale * 0.15,
        scale * 1.15
      );
      grad.addColorStop(0, `rgba(${palette.core},${glowPulse.toFixed(3)})`);
      grad.addColorStop(
        0.48,
        `rgba(${palette.halo},${(glowPulse * 0.32).toFixed(3)})`
      );
      grad.addColorStop(1, "rgba(16,18,21,0)");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // Horizontal holographic scan beam during research / thinking
      if (currentMode === "research" || currentMode === "thinking") {
        const scanY = cy - scale * 0.65 + ((t * 58) % (scale * 1.35));
        const scanGrad = ctx.createLinearGradient(
          cx - scale * 0.9,
          scanY,
          cx + scale * 0.9,
          scanY
        );
        scanGrad.addColorStop(0, "rgba(133,217,231,0)");
        scanGrad.addColorStop(0.5, `rgba(${palette.core},0.34)`);
        scanGrad.addColorStop(1, "rgba(133,217,231,0)");
        ctx.strokeStyle = scanGrad;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(cx - scale * 0.85, scanY);
        ctx.lineTo(cx + scale * 0.85, scanY);
        ctx.stroke();
      }

      // Acoustic wave rings during voice / listening
      if (currentMode === "voice" || currentMode === "listening") {
        for (let ring = 0; ring < 2; ring++) {
          const phase = (t * 0.9 + ring * 0.5) % 1;
          const pNorm = currentMode === "listening" ? 1 - phase : phase;
          const rr = scale * (0.28 + pNorm * 0.72);
          ctx.strokeStyle = `rgba(${palette.core},${((1 - phase) * 0.28).toFixed(3)})`;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.ellipse(cx, cy - scale * 0.32, rr, rr * 0.42, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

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
        group: Pt["group"];
      }> = [];

      const coreScreen: Array<{ x: number; y: number; z: number }> = [];

      for (const p of points) {
        let x = p.bx;
        let y = p.by;
        let z = p.bz;

        if (p.group === "orbitA") {
          const speed =
            currentMode === "thinking" || currentMode === "research"
              ? 1.75
              : currentMode === "analyse"
                ? 2.2
                : currentMode === "voice"
                  ? 1.4
                  : 0.55;
          const a = p.phase + t * speed;
          const rad =
            currentMode === "listening"
              ? 0.8 + 0.1 * Math.sin(t * 6 + p.phase)
              : currentMode === "voice"
                ? 0.94 + 0.12 * Math.sin(t * 9 - p.phase * 3)
                : currentMode === "analyse"
                  ? 0.88 + 0.04 * Math.cos(a * 4)
                  : 0.92;
          x = Math.cos(a) * rad;
          z = Math.sin(a) * rad;
          y = -0.02 + Math.sin(a) * 0.24;
        } else if (p.group === "orbitB") {
          const speed =
            currentMode === "research" || currentMode === "thinking"
              ? -2.1
              : currentMode === "analyse"
                ? -1.6
                : -0.7;
          const a = p.phase + t * speed;
          const rad = currentMode === "research" ? 0.74 : 0.66;
          x = Math.cos(a) * rad;
          z = Math.sin(a) * rad;
          y = -0.36 - Math.cos(a) * 0.22;
        } else {
          const breathe = Math.sin(t * 2.0 + p.phase * 0.35) * 0.014;
          y += breathe;

          if (
            currentMode === "voice" &&
            (p.group === "head" || p.group === "visor")
          ) {
            const pulse = 1 + 0.075 * Math.sin(t * 11 + p.by * 10);
            x *= pulse;
            z *= pulse;
          } else if (currentMode === "thinking" && p.group === "core") {
            const a = t * 2.6 + p.phase;
            x += Math.cos(a) * 0.045;
            z += Math.sin(a) * 0.045;
          } else if (currentMode === "research" && p.group === "head") {
            x += Math.sin(t * 4.5 + p.by * 12) * 0.018;
          } else if (currentMode === "listening" && p.group === "head") {
            z += 0.05;
          } else if (currentMode === "review") {
            y += Math.sin(t * 2.4 + p.phase) * 0.02;
          }

          if (p.group === "head" || p.group === "visor" || p.group === "core") {
            const rx = x * cosY - z * sinY;
            const rz = x * sinY + z * cosY;
            const ry = y * cosP - rz * sinP;
            const rz2 = y * sinP + rz * cosP;
            x = rx;
            y = ry;
            z = rz2;
          } else {
            const rx = x * Math.cos(yaw * 0.35) - z * Math.sin(yaw * 0.35);
            const rz = x * Math.sin(yaw * 0.35) + z * Math.cos(yaw * 0.35);
            x = rx;
            z = rz;
          }
        }

        const perspective = 2.55 / (2.55 - z);
        const sx = cx + x * scale * perspective;
        const sy = cy + y * scale * perspective;
        const depthAlpha = Math.max(0.14, Math.min(0.98, (z + 1.15) / 1.85));

        const col =
          p.group === "visor"
            ? "244,250,255"
            : p.group === "core"
              ? palette.accent
              : p.group === "orbitA" || p.group === "orbitB"
                ? palette.halo
                : palette.core;

        const alpha =
          p.group === "visor"
            ? Math.min(1, depthAlpha + 0.22)
            : p.group === "orbitA" || p.group === "orbitB"
              ? depthAlpha * 0.68
              : p.group === "body"
                ? depthAlpha * 0.72
                : depthAlpha;

        if (p.group === "core" && z > -0.1) {
          coreScreen.push({ x: sx, y: sy, z });
        }

        projected.push({
          x: sx,
          y: sy,
          z,
          r: Math.max(0.65, p.size * perspective * 0.78),
          a: alpha,
          col,
          group: p.group,
        });
      }

      // Subtle neural synapse connections inside core
      ctx.lineWidth = 0.7;
      for (let i = 0; i < coreScreen.length; i++) {
        for (let j = i + 1; j < coreScreen.length; j++) {
          const dx = coreScreen[i].x - coreScreen[j].x;
          const dy = coreScreen[i].y - coreScreen[j].y;
          const d2 = dx * dx + dy * dy;
          if (d2 < 320) {
            const alpha = (1 - d2 / 320) * 0.26;
            ctx.strokeStyle = `rgba(${palette.accent},${alpha.toFixed(3)})`;
            ctx.beginPath();
            ctx.moveTo(coreScreen[i].x, coreScreen[i].y);
            ctx.lineTo(coreScreen[j].x, coreScreen[j].y);
            ctx.stroke();
          }
        }
      }

      projected.sort((a, b) => a.z - b.z);
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (const dot of projected) {
        ctx.fillStyle = `rgba(${dot.col},${dot.a.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(dot.x, dot.y, dot.r, 0, Math.PI * 2);
        ctx.fill();
        if (dot.group === "visor" || (dot.group === "orbitA" && dot.r > 1.4)) {
          ctx.fillStyle = `rgba(${dot.col},${(dot.a * 0.22).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(dot.x, dot.y, dot.r * 2.3, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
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
      className={`particle-stage relative overflow-hidden rounded-xl ${className}`}
      style={{
        height,
        background:
          "radial-gradient(circle at 50% 42%, rgba(133,217,231,0.12) 0%, rgba(15,18,23,0.98) 70%)",
        border: "1px solid rgba(255,255,255,0.09)",
      }}
      aria-label={`Particle Agent status: ${caption || info.label}`}
    >
      <canvas
        ref={canvasRef}
        className="absolute inset-0 block h-full w-full"
        aria-hidden
      />
      <div className="particle-hud-top" aria-hidden="true">
        <span style={{ color: `rgb(${info.core})` }}>
          <i
            className="particle-pulse-dot"
            style={{ background: `rgb(${info.core})` }}
          />
          {info.badge}
        </span>
        <span className="particle-hud-dim">3D NEURAL ENTITY</span>
      </div>
      <div className="particle-hud-bottom">
        <span>{caption || info.label}</span>
      </div>
    </div>
  );
}
