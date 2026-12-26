"use client";

import { useEffect, useRef } from "react";

export type VoiceOrbState = "idle" | "listening" | "thinking" | "speaking";

export interface AsciiVoiceOrbProps {
  state?: VoiceOrbState;
  /** Audio/activity level in [0, 1] from mic or TTS. */
  level?: number;
  /** Override glyph color; defaults by state (lime/cyan/violet). */
  color?: string;
  charset?: string;
  charSize?: number;
  size?: number;
  className?: string;
}

const DEFAULT_CHARSET = " .,:;-~=+*#%@";

const STATE_COLOR: Record<VoiceOrbState, string> = {
  idle: "#85d9e7",
  listening: "#d5f86b",
  thinking: "#b9a5f9",
  speaking: "#d5f86b",
};

export function AsciiVoiceOrb({
  state = "idle",
  level = 0.25,
  color,
  charset = DEFAULT_CHARSET,
  charSize = 7,
  size = 86,
  className = "",
}: AsciiVoiceOrbProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const propsRef = useRef({ state, level, color, charset, charSize, size });
  propsRef.current = { state, level, color, charset, charSize, size };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    let reduced = mq.matches;
    const onMq = () => {
      reduced = mq.matches;
    };
    mq.addEventListener?.("change", onMq);

    let raf = 0;
    let time = 0;
    let last = performance.now();
    let smoothLevel = 0.25;

    const render = (now: number) => {
      raf = requestAnimationFrame(render);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (document.hidden) return;

      const {
        state: st,
        level: targetLevel,
        color: customColor,
        charset: chars,
        charSize: cs,
        size: dim,
      } = propsRef.current;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const pixelDim = Math.round(dim * dpr);
      if (canvas.width !== pixelDim || canvas.height !== pixelDim) {
        canvas.width = pixelDim;
        canvas.height = pixelDim;
        canvas.style.width = `${dim}px`;
        canvas.style.height = `${dim}px`;
      }

      if (!reduced) {
        time += dt;
      }

      const autoPulse =
        st === "listening"
          ? 0.65 + 0.3 * Math.sin(time * 7.2)
          : st === "speaking"
            ? 0.72 + 0.26 * Math.sin(time * 9.6) * Math.cos(time * 3.1)
            : st === "thinking"
              ? 0.55 + 0.2 * Math.sin(time * 5.0)
              : 0.22 + 0.08 * Math.sin(time * 2.1);

      const effectiveTarget = Math.max(targetLevel, autoPulse);
      smoothLevel += (effectiveTarget - smoothLevel) * Math.min(1, dt * 8);

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, dim, dim);

      const accent = customColor || STATE_COLOR[st];
      const cellW = cs * 0.74;
      const cellH = cs * 1.05;
      const cols = Math.max(7, Math.floor(dim / cellW));
      const rows = Math.max(7, Math.floor(dim / cellH));
      const cx = dim / 2;
      const cy = dim / 2;
      const baseR = dim * 0.36;

      ctx.font = `600 ${cs}px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      const scanY = ((time * 1.35) % 2.2) - 1.1;

      for (let r = 0; r < rows; r++) {
        const y = (r + 0.5) * cellH;
        const ny = (y - cy) / baseR;
        for (let c = 0; c < cols; c++) {
          const x = (c + 0.5) * cellW;
          const nx = (x - cx) / baseR;
          const dist = Math.hypot(nx, ny);
          const angle = Math.atan2(ny, nx);

          let radius = 0.92;
          let energy = 0;

          if (st === "idle") {
            radius =
              0.88 +
              0.08 * Math.sin(time * 1.8) +
              0.03 * Math.sin(angle * 3 + time * 1.2);
            if (dist <= radius) {
              const sphereZ = Math.sqrt(Math.max(0, 1 - (dist / radius) ** 2));
              const light = Math.max(
                0,
                sphereZ * 0.72 - nx * 0.28 - ny * 0.32 + 0.18
              );
              energy = light * (0.68 + 0.24 * Math.sin(time * 1.8 - dist * 2));
            }
          } else if (st === "listening") {
            // Pulls ripples inward toward the core
            radius = 0.98 + 0.14 * smoothLevel;
            if (dist <= radius * 1.22) {
              const ripple = Math.sin(dist * 10.5 + time * 8.5);
              const core = Math.exp(-((dist / 0.88) ** 2));
              energy =
                (core * 0.75 + Math.max(0, ripple) * 0.48 * smoothLevel) *
                (dist < radius ? 1 : 0.45);
            }
          } else if (st === "speaking") {
            // Pushes radial voice ripples outward
            radius =
              0.95 +
              0.16 * smoothLevel +
              0.07 * Math.sin(angle * 5 - time * 6.5);
            if (dist <= radius * 1.26) {
              const wave = Math.sin(dist * 9.5 - time * 10.2);
              const sphereZ =
                dist < radius
                  ? Math.sqrt(Math.max(0, 1 - (dist / radius) ** 2))
                  : 0;
              energy =
                sphereZ * 0.68 +
                Math.max(0, wave) * 0.56 * smoothLevel * Math.exp(-dist * 0.55);
            }
          } else {
            // Thinking: scans horizontally and decodes ASCII glyphs
            radius = 0.95 + 0.05 * Math.cos(time * 4.5 + angle * 2);
            if (dist <= radius) {
              const sphereZ = Math.sqrt(Math.max(0, 1 - (dist / radius) ** 2));
              const band = Math.exp(-(((ny - scanY) / 0.26) ** 2));
              const decode =
                0.5 +
                0.5 *
                  Math.sin(c * 1.9 + r * 3.1 + Math.floor(time * 12) * 1.37);
              energy = sphereZ * 0.5 + band * 0.65 + decode * 0.22;
            }
          }

          if (energy <= 0.08) continue;
          const clamped = Math.min(1, Math.max(0, energy));
          const charIndex = Math.min(
            chars.length - 1,
            Math.floor(clamped * chars.length)
          );
          const glyph = chars[charIndex];
          if (!glyph || glyph === " ") continue;

          ctx.fillStyle = accent;
          ctx.globalAlpha = Math.min(1, 0.22 + clamped * 0.85);
          ctx.fillText(glyph, x, y);
        }
      }
      ctx.globalAlpha = 1;
    };

    raf = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(raf);
      mq.removeEventListener?.("change", onMq);
    };
  }, []);

  return (
    <div
      data-testid="ascii-voice-orb"
      data-state={state}
      className={`relative inline-flex items-center justify-center rounded-full ${className}`}
      style={{
        width: size,
        height: size,
        background:
          "radial-gradient(circle, rgba(213,248,107,0.08) 0%, rgba(16,18,21,0.92) 72%)",
        boxShadow:
          state === "listening" || state === "speaking"
            ? "0 0 24px rgba(213,248,107,0.18), inset 0 0 0 1px rgba(213,248,107,0.28)"
            : state === "thinking"
              ? "0 0 22px rgba(185,165,249,0.2), inset 0 0 0 1px rgba(185,165,249,0.32)"
              : "inset 0 0 0 1px rgba(133,217,231,0.18)",
      }}
      aria-label={`ASCII Voice Orb: ${state}`}
    >
      <canvas ref={canvasRef} aria-hidden="true" />
    </div>
  );
}
