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

type ShapeKey = "sphere" | "torus" | "constellation" | "helix" | "shield";

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

interface Particle {
  x: number;
  y: number;
  z: number;
  phase: number;
  size: number;
  band: number;
  targets: Record<ShapeKey, Vec3>;
}

const MODE_CONFIG: Record<
  ParticleAgentMode,
  {
    shape: ShapeKey;
    primary: [number, number, number];
    secondary: [number, number, number];
    hot: [number, number, number];
    label: string;
    badge: string;
    subtag: string;
  }
> = {
  idle: {
    shape: "sphere",
    primary: [133, 217, 231],
    secondary: [213, 248, 107],
    hot: [244, 255, 236],
    label: "Standing by · cursor tracking",
    badge: "NEURAL CORE",
    subtag: "3D GEODESIC · LIVE",
  },
  listening: {
    shape: "torus",
    primary: [213, 248, 107],
    secondary: [133, 217, 231],
    hot: [250, 255, 224],
    label: "Listening · capturing audio",
    badge: "LISTENING",
    subtag: "HARMONIC FIELD",
  },
  voice: {
    shape: "torus",
    primary: [213, 248, 107],
    secondary: [133, 217, 231],
    hot: [252, 255, 230],
    label: "Speaking · streaming voice",
    badge: "VOICE WAVE",
    subtag: "ACOUSTIC TORUS",
  },
  research: {
    shape: "constellation",
    primary: [133, 217, 231],
    secondary: [185, 165, 249],
    hot: [236, 252, 255],
    label: "Hybrid RAG · scanning course index",
    badge: "HYBRID RAG",
    subtag: "3D INDEX LATTICE",
  },
  thinking: {
    shape: "helix",
    primary: [185, 165, 249],
    secondary: [133, 217, 231],
    hot: [244, 238, 255],
    label: "Inferring grounded reply",
    badge: "INFERRING",
    subtag: "SYNAPSE MANIFOLD",
  },
  review: {
    shape: "shield",
    primary: [242, 135, 127],
    secondary: [185, 165, 249],
    hot: [255, 238, 235],
    label: "Checkpoint saved · recovery ready",
    badge: "CHECKPOINT",
    subtag: "STATE LOCK",
  },
  analyse: {
    shape: "shield",
    primary: [213, 248, 107],
    secondary: [133, 217, 231],
    hot: [246, 255, 224],
    label: "Policy gate & 4/4 RAG verified",
    badge: "POLICY SHIELD",
    subtag: "4/4 GUARDRAILS",
  },
};

const PARTICLE_COUNT = 540;

function buildParticles(): Particle[] {
  const list: Particle[] = [];
  const golden = Math.PI * (3 - Math.sqrt(5));

  for (let i = 0; i < PARTICLE_COUNT; i++) {
    const u = i / PARTICLE_COUNT;

    // 1. SPHERE: Fibonacci geodesic shell + inner incandescent nucleus + dual rings
    let sphere: Vec3;
    if (i < 330) {
      const idx = i;
      const n = 330;
      const y = 1 - (idx / (n - 1)) * 2;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = golden * idx;
      const radius = 0.72;
      sphere = {
        x: Math.cos(theta) * r * radius,
        y: y * radius,
        z: Math.sin(theta) * r * radius,
      };
    } else if (i < 410) {
      const idx = i - 330;
      const n = 80;
      const y = 1 - (idx / (n - 1)) * 2;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = golden * idx * 1.618;
      const radius = 0.28;
      sphere = {
        x: Math.cos(theta) * r * radius,
        y: y * radius,
        z: Math.sin(theta) * r * radius,
      };
    } else if (i < 485) {
      const a = ((i - 410) / 75) * Math.PI * 2;
      sphere = {
        x: Math.cos(a) * 1.04,
        y: Math.sin(a) * 0.28,
        z: Math.sin(a) * 0.96,
      };
    } else {
      const a = ((i - 485) / 55) * Math.PI * 2;
      sphere = {
        x: Math.cos(a) * 0.92,
        y: -Math.cos(a) * 0.34,
        z: Math.sin(a) * 0.86,
      };
    }

    // 2. TORUS: Sculpted 3D Harmonic Acoustic Torus + Central Energy Core
    let torus: Vec3;
    if (i < 440) {
      const majorA = ((i % 44) / 44) * Math.PI * 2;
      const minorA = (Math.floor(i / 44) / 10) * Math.PI * 2;
      const R = 0.76;
      const r = 0.25;
      torus = {
        x: (R + r * Math.cos(minorA)) * Math.cos(majorA),
        y: r * Math.sin(minorA) * 1.15,
        z: (R + r * Math.cos(minorA)) * Math.sin(majorA),
      };
    } else {
      const idx = i - 440;
      const n = 100;
      const y = 1 - (idx / (n - 1)) * 2;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = golden * idx;
      torus = {
        x: Math.cos(theta) * r * 0.3,
        y: y * 0.3,
        z: Math.sin(theta) * r * 0.3,
      };
    }

    // 3. CONSTELLATION: 3 Stacked 3D Course-Filtered RAG Index Planes + Vertical Vector Spire
    let constellation: Vec3;
    if (i < 420) {
      const layer = i % 3;
      const idxInLayer = Math.floor(i / 3);
      const ring = Math.floor(idxInLayer / 20);
      const angle = ((idxInLayer % 20) / 20) * Math.PI * 2 + layer * 0.4;
      const rad = 0.22 + ring * 0.13;
      constellation = {
        x: Math.cos(angle) * rad,
        y: (layer - 1) * 0.46,
        z: Math.sin(angle) * rad,
      };
    } else {
      const k = (i - 420) / 120;
      const a = k * Math.PI * 8;
      const rad = 0.16 + Math.sin(k * Math.PI) * 0.14;
      constellation = {
        x: Math.cos(a) * rad,
        y: (k - 0.5) * 1.26,
        z: Math.sin(a) * rad,
      };
    }

    // 4. HELIX: Twisted 3D Neural Synapse Double-Helix / Mobius Brain
    let helix: Vec3;
    if (i < 420) {
      const strand = i % 2;
      const k = Math.floor(i / 2) / 210;
      const a = k * Math.PI * 4 + strand * Math.PI;
      const r = 0.62 + Math.sin(k * Math.PI * 3) * 0.14;
      const spread = ((i % 7) - 3) * 0.038;
      helix = {
        x: Math.cos(a) * (r + spread),
        y: (k - 0.5) * 1.25,
        z: Math.sin(a) * (r + spread),
      };
    } else {
      // Cross-synapse bridges linking the two neural strands
      const b = i - 420;
      const bridgeIdx = Math.floor(b / 10);
      const step = (b % 10) / 9;
      const k = (bridgeIdx + 0.5) / 12;
      const a = k * Math.PI * 4;
      const r = 0.62;
      const lerp = step * 2 - 1;
      helix = {
        x: Math.cos(a) * r * lerp,
        y: (k - 0.5) * 1.25,
        z: Math.sin(a) * r * lerp,
      };
    }

    // 5. SHIELD: Faceted 3D Hexagonal Geodesic Dome + 4 Orbiting Guardrail Beacons
    let shield: Vec3;
    if (i < 390) {
      const y = 1 - (i / 389) * 2;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = golden * i;
      // Quantize radius slightly for a sculpted faceted diamond/shield aesthetic
      const facet = 0.78 + 0.08 * Math.cos(theta * 6) * Math.cos(y * Math.PI * 2);
      shield = {
        x: Math.cos(theta) * r * facet,
        y: y * facet * 1.06,
        z: Math.sin(theta) * r * facet,
      };
    } else if (i < 470) {
      // Protective equatorial halo ring
      const a = ((i - 390) / 80) * Math.PI * 2;
      shield = {
        x: Math.cos(a) * 1.02,
        y: 0,
        z: Math.sin(a) * 1.02,
      };
    } else {
      // 4 bright guardrail clusters at N/E/S/W
      const idx = i - 470;
      const cluster = idx % 4;
      const localA = (Math.floor(idx / 4) / 18) * Math.PI * 2;
      const baseA = (cluster / 4) * Math.PI * 2;
      const cx = Math.cos(baseA) * 1.02;
      const cz = Math.sin(baseA) * 1.02;
      shield = {
        x: cx + Math.cos(localA) * 0.1,
        y: Math.sin(localA) * 0.1,
        z: cz + Math.sin(localA * 2) * 0.08,
      };
    }

    const size =
      i >= 330 && i < 410
        ? 1.85 + (i % 3) * 0.4
        : i % 11 === 0
          ? 2.35
          : 1.15 + (i % 4) * 0.32;

    list.push({
      x: sphere.x,
      y: sphere.y,
      z: sphere.z,
      phase: u * Math.PI * 12,
      size,
      band: i % 3,
      targets: { sphere, torus, constellation, helix, shield },
    });
  }

  return list;
}

function mixRgb(
  a: [number, number, number],
  b: [number, number, number],
  t: number
): [number, number, number] {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

export function ParticleAgent({
  mode = "idle",
  caption,
  width = 230,
  height = 204,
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

    const particles = buildParticles();
    let pointerX = 0;
    let pointerY = 0;
    let pointerHover = 0;
    let yaw = 0.25;
    let pitch = 0.16;

    // Smoothly interpolated RGB channels so mode switches melt gracefully
    let curPrimary: [number, number, number] = [...MODE_CONFIG[modeRef.current].primary];
    let curSecondary: [number, number, number] = [...MODE_CONFIG[modeRef.current].secondary];
    let curHot: [number, number, number] = [...MODE_CONFIG[modeRef.current].hot];

    const onMove = (event: MouseEvent) => {
      const rect = wrap.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      pointerX = Math.max(-1, Math.min(1, (event.clientX - cx) / 240));
      pointerY = Math.max(-1, Math.min(1, (event.clientY - cy) / 200));
      const inside =
        event.clientX >= rect.left &&
        event.clientX <= rect.right &&
        event.clientY >= rect.top &&
        event.clientY <= rect.bottom;
      pointerHover = inside ? 1 : 0;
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
      const w = Math.max(150, rect.width || width);
      const h = Math.max(150, rect.height || height);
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
      const cfg = MODE_CONFIG[currentMode];

      // Smooth palette blending
      const colorStep = Math.min(1, dt * 5.5);
      curPrimary = mixRgb(curPrimary, cfg.primary, colorStep);
      curSecondary = mixRgb(curSecondary, cfg.secondary, colorStep);
      curHot = mixRgb(curHot, cfg.hot, colorStep);
      const pRgb = `${Math.round(curPrimary[0])},${Math.round(curPrimary[1])},${Math.round(curPrimary[2])}`;
      const sRgb = `${Math.round(curSecondary[0])},${Math.round(curSecondary[1])},${Math.round(curSecondary[2])}`;
      const hRgb = `${Math.round(curHot[0])},${Math.round(curHot[1])},${Math.round(curHot[2])}`;

      // Continuous sculptural 3D rotation + responsive cursor tilt
      const spinSpeed =
        currentMode === "thinking" || currentMode === "research"
          ? 0.72
          : currentMode === "voice" || currentMode === "listening"
            ? 0.62
            : currentMode === "analyse"
              ? 0.48
              : 0.36;
      const targetYaw = t * spinSpeed + pointerX * (0.65 + pointerHover * 0.35);
      const targetPitch =
        (cfg.shape === "torus" ? 0.56 : cfg.shape === "constellation" ? 0.38 : 0.22) +
        pointerY * 0.42 +
        Math.sin(t * 0.8) * 0.06;
      yaw += (targetYaw - yaw) * Math.min(1, dt * 6);
      pitch += (targetPitch - pitch) * Math.min(1, dt * 6);

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      const scale = Math.min(w, h) * 0.335;
      const cx = w * 0.5;
      const cy = h * 0.51;

      // 1. Volumetric multi-stop ambient aura behind the sculpture
      const auraPulse =
        currentMode === "voice" || currentMode === "listening"
          ? 0.36 + 0.1 * Math.sin(t * 7.5)
          : currentMode === "thinking" || currentMode === "research"
            ? 0.32 + 0.08 * Math.sin(t * 4.2)
            : 0.25 + 0.05 * Math.sin(t * 2.1);

      const bgGrad = ctx.createRadialGradient(cx, cy, 4, cx, cy, scale * 1.65);
      bgGrad.addColorStop(0, `rgba(${pRgb},${auraPulse.toFixed(3)})`);
      bgGrad.addColorStop(0.38, `rgba(${sRgb},${(auraPulse * 0.34).toFixed(3)})`);
      bgGrad.addColorStop(0.75, `rgba(${pRgb},0.04)`);
      bgGrad.addColorStop(1, "rgba(12,15,20,0)");
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, w, h);

      // 2. Sculptural holographic pedestal rings beneath the floating core
      const baseY = cy + scale * 1.08;
      ctx.save();
      for (let ring = 0; ring < 2; ring++) {
        const rx = scale * (0.64 + ring * 0.32);
        const ry = rx * 0.22;
        ctx.strokeStyle = `rgba(${ring === 0 ? pRgb : sRgb},${ring === 0 ? 0.22 : 0.11})`;
        ctx.lineWidth = ring === 0 ? 1.1 : 0.8;
        ctx.beginPath();
        ctx.ellipse(cx, baseY, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();

      // 3. Mode-specific volumetric light geometry (behind/around particles)
      ctx.save();
      ctx.globalCompositeOperation = "lighter";

      if (currentMode === "voice" || currentMode === "listening") {
        // Pulsing radial harmonic audio crown
        const bars = 28;
        for (let b = 0; b < bars; b++) {
          const a = (b / bars) * Math.PI * 2 + t * 0.5;
          const amp =
            0.14 +
            0.22 *
              Math.abs(
                Math.sin(t * 7.5 + b * 0.85) * Math.cos(t * 3.1 - b * 0.4)
              );
          const r0 = scale * 0.94;
          const r1 = scale * (0.98 + amp);
          ctx.strokeStyle = `rgba(${b % 2 === 0 ? pRgb : sRgb},0.42)`;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0 * 0.52);
          ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1 * 0.52);
          ctx.stroke();
        }
      } else if (currentMode === "research") {
        // Rotating volumetric cyan RAG radar sweep
        const sweepA = t * 2.3;
        const gradSweep = ctx.createRadialGradient(cx, cy, 4, cx, cy, scale * 1.18);
        gradSweep.addColorStop(0, `rgba(${pRgb},0.22)`);
        gradSweep.addColorStop(1, `rgba(${pRgb},0)`);
        ctx.fillStyle = gradSweep;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, scale * 1.18, sweepA, sweepA + 0.65);
        ctx.closePath();
        ctx.fill();
      } else if (currentMode === "analyse" || currentMode === "review") {
        // Sweeping verification laser plane
        const laserY = cy + Math.sin(t * 2.2) * scale * 0.78;
        const laserGrad = ctx.createLinearGradient(
          cx - scale * 1.1,
          laserY,
          cx + scale * 1.1,
          laserY
        );
        laserGrad.addColorStop(0, `rgba(${pRgb},0)`);
        laserGrad.addColorStop(0.5, `rgba(${hRgb},0.55)`);
        laserGrad.addColorStop(1, `rgba(${pRgb},0)`);
        ctx.strokeStyle = laserGrad;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(cx - scale * 1.05, laserY);
        ctx.lineTo(cx + scale * 1.05, laserY);
        ctx.stroke();
      }

      // Precision orbital gyroscope ellipses for 3D silhouette clarity
      const orbitTilt = currentMode === "thinking" ? 0.62 : 0.34;
      ctx.strokeStyle = `rgba(${sRgb},0.18)`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(
        cx,
        cy,
        scale * 1.06,
        scale * 0.38,
        Math.sin(t * 0.35) * 0.2 + orbitTilt,
        0,
        Math.PI * 2
      );
      ctx.stroke();

      ctx.strokeStyle = `rgba(${pRgb},0.16)`;
      ctx.beginPath();
      ctx.ellipse(
        cx,
        cy,
        scale * 0.94,
        scale * 0.34,
        -orbitTilt - Math.cos(t * 0.35) * 0.16,
        0,
        Math.PI * 2
      );
      ctx.stroke();
      ctx.restore();

      // 4. Morph particles toward the active 3D geometry & project to screen
      const cosY = Math.cos(yaw);
      const sinY = Math.sin(yaw);
      const cosP = Math.cos(pitch);
      const sinP = Math.sin(pitch);
      const morphRate = Math.min(1, dt * 4.8);

      const projected: Array<{
        x: number;
        y: number;
        z: number;
        r: number;
        a: number;
        rgb: string;
        hot: boolean;
      }> = [];

      const synapseNodes: Array<{ x: number; y: number; z: number }> = [];

      for (let i = 0; i < particles.length; i++) {
        const pt = particles[i];
        const target = pt.targets[cfg.shape];

        // Smooth 3D spring morph between sculptures
        pt.x += (target.x - pt.x) * morphRate;
        pt.y += (target.y - pt.y) * morphRate;
        pt.z += (target.z - pt.z) * morphRate;

        let x = pt.x;
        let y = pt.y;
        let z = pt.z;

        // Organic live wave displacement per mode
        if (currentMode === "voice" || currentMode === "listening") {
          const wave = 1 + 0.13 * Math.sin(t * 8.5 + pt.phase * 0.8);
          x *= wave;
          z *= wave;
          y += Math.cos(t * 6.2 + pt.phase) * 0.05;
        } else if (currentMode === "thinking") {
          const swirl = 0.05 * Math.sin(t * 4.2 + pt.phase);
          x += swirl;
          z -= swirl;
        } else if (currentMode === "research") {
          y += Math.sin(t * 3.4 + pt.phase * 0.5) * 0.035;
        } else {
          const breathe = 1 + 0.032 * Math.sin(t * 2.2 + pt.phase * 0.25);
          x *= breathe;
          y *= breathe;
          z *= breathe;
        }

        // Rotate in 3D space
        const rx = x * cosY - z * sinY;
        const rz = x * sinY + z * cosY;
        const ry = y * cosP - rz * sinP;
        const rz2 = y * sinP + rz * cosP;

        const fov = 2.85;
        const persp = fov / (fov - rz2);
        const sx = cx + rx * scale * persp;
        const sy = cy + ry * scale * persp;

        const depth = Math.max(0.18, Math.min(1, (rz2 + 1.2) / 2.05));
        const isHot = i % 19 === 0 || (cfg.shape === "sphere" && i >= 330 && i < 365);
        const rgb = isHot ? hRgb : pt.band === 0 ? pRgb : pt.band === 1 ? sRgb : pRgb;

        if (i % 13 === 0 && rz2 > -0.15) {
          synapseNodes.push({ x: sx, y: sy, z: rz2 });
        }

        projected.push({
          x: sx,
          y: sy,
          z: rz2,
          r: Math.max(0.95, pt.size * persp * 0.85),
          a: Math.min(1, depth * (isHot ? 1.12 : 0.92)),
          rgb,
          hot: isHot,
        });
      }

      // 5. Crisp 3D neural mesh & energy links between front nodes
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.lineWidth = currentMode === "thinking" ? 1.05 : 0.78;
      const maxDist2 = currentMode === "thinking" ? 1900 : 1250;
      for (let i = 0; i < synapseNodes.length; i++) {
        const a = synapseNodes[i];
        for (let j = i + 1; j < synapseNodes.length; j++) {
          const b = synapseNodes[j];
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < maxDist2) {
            const strength = (1 - d2 / maxDist2) * (currentMode === "thinking" ? 0.45 : 0.28);
            ctx.strokeStyle = `rgba(${(i + j) % 2 === 0 ? pRgb : sRgb},${strength.toFixed(3)})`;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
          }
        }
      }

      // 6. Incandescent inner nucleus glow at center of the 3D agent
      const coreGlow = ctx.createRadialGradient(cx, cy, 1, cx, cy, scale * 0.34);
      coreGlow.addColorStop(0, `rgba(${hRgb},0.55)`);
      coreGlow.addColorStop(0.45, `rgba(${pRgb},0.22)`);
      coreGlow.addColorStop(1, `rgba(${pRgb},0)`);
      ctx.fillStyle = coreGlow;
      ctx.beginPath();
      ctx.arc(cx, cy, scale * 0.34, 0, Math.PI * 2);
      ctx.fill();

      // 7. Depth-sorted luminous particle pass with crisp specular bloom
      projected.sort((a, b) => a.z - b.z);
      for (const dot of projected) {
        if (dot.hot || dot.r > 2.15) {
          ctx.fillStyle = `rgba(${dot.rgb},${(dot.a * 0.26).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(dot.x, dot.y, dot.r * 2.6, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = `rgba(${dot.rgb},${dot.a.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(dot.x, dot.y, dot.r, 0, Math.PI * 2);
        ctx.fill();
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

  const info = MODE_CONFIG[mode];

  return (
    <div
      ref={wrapRef}
      data-testid="particle-agent"
      data-mode={mode}
      className={`particle-stage relative overflow-hidden rounded-xl ${className}`}
      style={{
        height,
        background: `radial-gradient(circle at 50% 46%, rgba(${info.primary.join(",")},0.16) 0%, rgba(13,16,22,0.98) 72%)`,
        border: `1px solid rgba(${info.primary.join(",")},0.24)`,
      }}
      aria-label={`Particle Agent status: ${caption || info.label}`}
    >
      <canvas
        ref={canvasRef}
        className="absolute inset-0 block h-full w-full"
        aria-hidden
      />
      <span className="particle-corner tl" aria-hidden="true" />
      <span className="particle-corner tr" aria-hidden="true" />
      <span className="particle-corner bl" aria-hidden="true" />
      <span className="particle-corner br" aria-hidden="true" />
      <div className="particle-hud-top" aria-hidden="true">
        <span style={{ color: `rgb(${info.primary.join(",")})` }}>
          <i
            className="particle-pulse-dot"
            style={{ background: `rgb(${info.primary.join(",")})` }}
          />
          {info.badge}
        </span>
        <span className="particle-hud-dim">{info.subtag}</span>
      </div>
      <div className="particle-hud-bottom">
        <span>{caption || info.label}</span>
      </div>
    </div>
  );
}
