"use client";

import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";

export type GlyphMoundVariant = "glyph" | "dots";

export interface GlyphMoundVoiceInputProps {
  /** "glyph": the mound is drawn in shimmering monospace characters. "dots": a dot matrix whose dot size follows the level. */
  variant?: GlyphMoundVariant;
  /** The words the input "hears". They fly out of the mound and land in order. Split on ordinary spaces only, so a no-break space keeps two words together. */
  phrase?: string;
  /** Shown while the field is empty. */
  placeholder?: string;
  /** Shown from the tap until the first word lands. */
  listeningLabel?: string;
  /** Loop the whole take (tap, dictate, think, clear) without interaction. */
  autoPlay?: boolean;
  /** Height of the stage the card is centred in. */
  height?: string | number;
  /** Optional override for the inner card height. */
  cardHeight?: number;
  /** Optional accent RGB string such as "213,248,107" or default white "244,244,244". */
  grainColor?: string;
  /** External live voice state so the mound reacts to real microphone or agent processing. */
  externalPhase?: "idle" | "listening" | "thinking";
  /** Disable triggering new takes while disconnected or busy. */
  disabled?: boolean;
  /** Compact inline mode without outer full-height backdrop. */
  inline?: boolean;
  /** Optional custom button handler (e.g. start real browser mic when supported). */
  onMicPress?: () => boolean | void;
  className?: string;
  /** Called once a take finishes, with the full transcript. */
  onTranscript?: (text: string) => void;
}

type Phase = "idle" | "listening" | "thinking" | "done" | "clearing";

export const T = {
  firstWord: 0.75,
  perWord: 0.16,
  flight: 0.52,
  resolve: 0.42,
  thinkAfter: 0.25,
  think: 1.15,
  hold: 2.4,
  clearStagger: 0.02,
  clearDur: 0.35,
  emptyGap: 0.35,
  restBeforeTap: 0.8,
};

export interface Timeline {
  preClear: boolean;
  tap: number;
  spawns: number[];
  fall: number;
  think: number;
  done: number;
  clear: number;
  placeholder: number;
  next: number;
}

export function clearSpan(words: number) {
  return Math.max(0, words - 1) * T.clearStagger + T.clearDur;
}

export function makeTimeline(
  words: number,
  tap: number,
  preClear: boolean,
  loop: boolean
): Timeline {
  const spawns = Array.from(
    { length: words },
    (_, i) => tap + T.firstWord + i * T.perWord
  );
  const last = spawns[spawns.length - 1] ?? tap + T.firstWord;
  const think = last + T.thinkAfter;
  const done = think + T.think;
  const clear = loop ? done + T.hold : Infinity;
  const placeholder = clear + clearSpan(words) + T.emptyGap;
  return {
    preClear,
    tap,
    spawns,
    fall: Math.max(tap + 0.2, think - 0.65),
    think,
    done,
    clear,
    placeholder,
    next: placeholder + T.restBeforeTap,
  };
}

export function phaseAt(tl: Timeline, t: number): Phase {
  if (t < tl.tap) return tl.preClear ? "clearing" : "idle";
  if (t < tl.think) return "listening";
  if (t < tl.done) return "thinking";
  if (t < tl.clear) return "done";
  if (t < tl.placeholder) return "clearing";
  return "idle";
}

export function stopEarly(tl: Timeline, t: number, loop: boolean): Timeline {
  if (t < tl.tap || t >= tl.think) return tl;
  const spawns = tl.spawns.map((s, i) => {
    if (s <= t) return s;
    const k = tl.spawns.slice(0, i).filter(x => x > t).length;
    return t + 0.05 + k * 0.06;
  });
  const last = spawns[spawns.length - 1] ?? t;
  const think = Math.max(t + 0.05, last + 0.12);
  const done = think + T.think;
  const clear = loop ? done + T.hold : Infinity;
  const placeholder = clear + clearSpan(spawns.length) + T.emptyGap;
  return {
    ...tl,
    spawns,
    fall: Math.min(tl.fall, t),
    think,
    done,
    clear,
    placeholder,
    next: placeholder + T.restBeforeTap,
  };
}

const hn = (a: number, b: number, c: number) => {
  const s = Math.sin(a * 12.9898 + b * 78.233 + c * 37.719) * 43758.5453;
  return s - Math.floor(s);
};
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (v: number) => {
  const x = clamp01(v);
  return x * x * (3 - 2 * x);
};

const TIER_FAINT = ".,:;~-=+'";
const TIER_LOW = "()/|1?ijltfrxvnuczj";
const TIER_MID = "JUYXCLQ0Zmwqpdbkhao";
const TIER_HIGH = "*#%&8$BMW@";

function pickChar(v: number) {
  const tier =
    v < 0.12
      ? TIER_FAINT
      : v < 0.38
        ? TIER_LOW
        : v < 0.62
          ? TIER_MID
          : TIER_HIGH;
  return tier[(Math.random() * tier.length) | 0];
}

interface Particle {
  word: number;
  born: number;
  dur: number;
  x0: number;
  y0: number;
  cx: number;
  cy: number;
  x1: number;
  y1: number;
  size: number;
}

export default function GlyphMoundVoiceInput({
  variant = "glyph",
  phrase = "What is the NEET\u00a0fee with scholarship for evening\u00a0batches?",
  placeholder = "Tap mound to dictate or simulate voice turn",
  listeningLabel = "Listening…",
  autoPlay = false,
  height = "auto",
  cardHeight = 114,
  grainColor = "213,248,107",
  externalPhase = "idle",
  disabled = false,
  inline = true,
  onMicPress,
  className = "",
  onTranscript,
}: GlyphMoundVoiceInputProps) {
  const words = useMemo(
    () =>
      phrase
        .trim()
        .split(/[ \t\r\n]+/)
        .filter(Boolean),
    [phrase]
  );

  const cardRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wordRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const idlePhRef = useRef<HTMLSpanElement>(null);
  const listenPhRef = useRef<HTMLSpanElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  const [phase, setPhase] = useState<Phase>("idle");
  const [seconds, setSeconds] = useState(0);

  const eng = useRef({
    clock: 0,
    tl: null as Timeline | null,
    t0: 0,
    spawned: 0,
    particles: [] as Particle[],
    chars: [] as string[],
    color: grainColor,
    dark: true,
    phase: "idle" as Phase,
    seconds: -1,
    reported: false,
    reduced: false,
    externalEnv: 0,
  });

  const propsRef = useRef({
    autoPlay,
    onTranscript,
    words,
    variant,
    externalPhase,
    grainColor,
  });
  propsRef.current = {
    autoPlay,
    onTranscript,
    words,
    variant,
    externalPhase,
    grainColor,
  };

  const begin = useCallback((preClear: boolean, tap: number) => {
    const e = eng.current;
    e.t0 = e.clock;
    e.tl = makeTimeline(
      propsRef.current.words.length,
      tap,
      preClear,
      propsRef.current.autoPlay
    );
    e.spawned = 0;
    e.particles = [];
    e.reported = false;
  }, []);

  useEffect(() => {
    if (autoPlay) begin(false, 0.35);
    else eng.current.tl = null;
  }, [autoPlay, words, begin]);

  const onPress = () => {
    if (disabled) return;
    if (onMicPress) {
      const handled = onMicPress();
      if (handled) return;
    }
    const e = eng.current;
    const t = e.clock - e.t0;
    const p = e.tl ? phaseAt(e.tl, t) : "idle";
    if (p === "listening" && e.tl) {
      e.tl = stopEarly(e.tl, t, propsRef.current.autoPlay);
      return;
    }
    if (p === "thinking") return;
    const hasText = p === "done" || p === "clearing";
    begin(
      hasText,
      hasText ? clearSpan(propsRef.current.words.length) + 0.18 : 0.08
    );
  };

  useEffect(() => {
    const card = cardRef.current;
    const canvas = canvasRef.current;
    if (!card || !canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const e = eng.current;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    e.reduced = mq.matches;
    const onMq = () => (e.reduced = mq.matches);
    mq.addEventListener?.("change", onMq);

    let w = 0;
    let h = 0;
    let dpr = 1;
    const resize = () => {
      const r = card.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      w = r.width;
      h = r.height;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = w + "px";
      canvas.style.height = h + "px";
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(card);

    let visible = true;
    const io = new IntersectionObserver(
      ([en]) => (visible = en.isIntersecting)
    );
    io.observe(card);

    let raf = 0;
    let last = performance.now();

    const moundCentre = (t: number) =>
      w * (0.5 + 0.035 * Math.sin(t * 0.9) + 0.02 * Math.sin(t * 2.3 + 1));

    const shape = (x: number, t: number, still: boolean) => {
      const c = still ? w * 0.5 : moundCentre(t);
      const dx = Math.abs(x - c) / (w * 0.34);
      const tri = dx < 1 ? (1 - dx) ** 1.15 : 0;
      const gau = Math.exp(-(((x - c) / (w * 0.16)) ** 2));
      const so = still ? w * 0.08 : w * 0.1 * Math.sin(t * 1.3 + 1);
      const sec = 0.3 * Math.exp(-(((x - c - so) / (w * 0.06)) ** 2));
      const so2 = still ? -w * 0.12 : -w * 0.14 * Math.sin(t * 0.7 + 2);
      const third = still
        ? 0
        : 0.22 *
          Math.max(0, Math.sin(t * 1.9)) *
          Math.exp(-(((x - c - so2) / (w * 0.05)) ** 2));
      const loud = still
        ? 1
        : 0.7 +
          0.22 *
            (0.5 + 0.5 * Math.sin(t * 8.3)) *
            (0.5 + 0.5 * Math.sin(t * 2.9 + 1)) +
          0.08 * Math.sin(t * 11.3 + x * 0.035);
      return ((0.6 * tri + 0.4 * gau + sec + third) / 1.05) * loud;
    };

    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (!visible || document.hidden) return;
      e.clock += dt;

      const {
        autoPlay: loop,
        words: ws,
        variant: v,
        onTranscript: report,
        externalPhase: ext,
        grainColor: gCol,
      } = propsRef.current;
      e.color = gCol;

      let tl = e.tl;
      let t = e.clock - e.t0;
      if (tl && loop && t >= tl.next) {
        begin(false, 0);
        tl = e.tl;
        t = 0;
      }

      const internalPh: Phase = tl ? phaseAt(tl, t) : "idle";
      const ph: Phase = ext !== "idle" ? ext : internalPh;

      if (ph !== e.phase) {
        e.phase = ph;
        setPhase(ph);
        if (internalPh === "done" && !e.reported) {
          e.reported = true;
          report?.(ws.join(" ").replace(/\u00a0/g, " "));
        }
      }
      const secs =
        tl && internalPh === "listening"
          ? Math.floor(Math.max(0, t - tl.tap))
          : ext === "listening"
            ? Math.floor(e.clock) % 60
            : 0;
      if (secs !== e.seconds) {
        e.seconds = secs;
        setSeconds(secs);
      }

      const reduced = e.reduced;

      // Smoothly ramp external envelope for real mic / thinking or calm ambient ridge
      const targetExt =
        ext === "listening" ? 0.95 : ext === "thinking" ? 0.42 : 0.22;
      e.externalEnv += (targetExt - e.externalEnv) * Math.min(1, dt * 6);

      const idleOp =
        ext !== "idle"
          ? 0
          : !tl
            ? 1
            : t < tl.tap
              ? tl.preClear
                ? 0
                : 1 - smooth((t - (tl.tap - 0.12)) / 0.12)
              : smooth((t - tl.placeholder) / 0.4);
      const firstSpawn = tl ? (tl.spawns[0] ?? tl.think) : 0;
      const listenOp =
        ext === "listening"
          ? 1
          : tl && t >= tl.tap && t < tl.think + 0.3
            ? smooth((t - tl.tap - 0.12) / 0.15) *
              (1 - smooth((t - firstSpawn - 0.05) / 0.3))
            : 0;
      if (idlePhRef.current) idlePhRef.current.style.opacity = String(idleOp);
      if (listenPhRef.current)
        listenPhRef.current.style.opacity = String(listenOp);

      for (let i = 0; i < ws.length; i++) {
        const el = wordRefs.current[i];
        if (!el) continue;
        let op = 0;
        let blur = 0;
        let lift = 0;
        if (tl && ext === "idle") {
          if (t < tl.tap) {
            if (tl.preClear) {
              const c = clamp01((t - i * T.clearStagger) / T.clearDur);
              op = 1 - c;
              blur = 6 * c;
            }
          } else if (t >= tl.clear) {
            const c = clamp01((t - tl.clear - i * T.clearStagger) / T.clearDur);
            op = 1 - smooth(c);
            blur = 6 * c;
            lift = -3 * smooth(c);
          } else {
            const land = tl.spawns[i] + (reduced ? 0 : T.flight);
            const p = clamp01((t - land + 0.1) / T.resolve);
            op = reduced ? smooth(p * 2) : p <= 0 ? 0 : 0.3 + 0.7 * smooth(p);
            blur = reduced ? 0 : 7 * (1 - smooth(p));
          }
        }
        el.style.opacity = op.toFixed(3);
        el.style.filter = blur > 0.05 ? `blur(${blur.toFixed(2)}px)` : "none";
        el.style.transform =
          lift < -0.05 ? `translateY(${lift.toFixed(2)}px)` : "";
      }

      if (buttonRef.current && tl && !reduced) {
        const k = Math.exp(-(((t - tl.tap) / 0.07) ** 2));
        buttonRef.current.style.transform =
          k > 0.01 ? `scale(${(1 - 0.08 * k).toFixed(3)})` : "";
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      if (w === 0) return;

      let env = e.externalEnv;
      if (tl && ext === "idle") {
        if (t >= tl.tap && t < tl.done)
          env = Math.max(
            0.22,
            smooth((t - tl.tap - 0.05) / 0.7) *
              (1 - 0.72 * smooth((t - tl.fall) / 0.9))
          );
        else if (t >= tl.done)
          env = Math.max(0.22, 0.3 * (1 - smooth((t - tl.done) / 0.6)));
      }

      const col = e.color;
      const still = reduced;
      const base = h - 5;
      const animT = e.clock;
      const maxMoundH = Math.min(54, h * 0.48);

      if (env > 0.005) {
        if (v === "glyph") {
          const cw = 5.2;
          const rh = 7.4;
          const cols = Math.floor((w - 8) / cw);
          const x0 = (w - cols * cw) / 2;
          const rows = 10;
          if (e.chars.length !== cols * rows)
            e.chars = new Array(cols * rows).fill("");
          ctx.font = `500 7.8px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          const c = still ? w * 0.5 : moundCentre(animT);
          for (let ci = 0; ci < cols; ci++) {
            const x = x0 + (ci + 0.5) * cw;
            const hp = env * maxMoundH * shape(x, animT, still);
            const floor = env * Math.exp(-(((x - c) / (w * 0.34)) ** 8));
            for (let r = 0; r < rows; r++) {
              const yc = r * rh + rh / 2;
              const d = hp - yc;
              let lv =
                d > 0 ? clamp01(d / (26 * Math.max(0.45, env)) + 0.28) : -1;
              if (r === 0 && floor > 0.16)
                lv = Math.max(lv, 0.16 + 0.3 * floor);
              let alpha: number;
              if (lv < 0) {
                if (d < -12 || still || Math.abs(x - c) > w * 0.35) continue;
                const idx = ci * rows + r;
                const seed =
                  Math.sin(idx * 12.9898 + Math.floor(animT * 9) * 78.233) *
                  43758.5453;
                if (seed - Math.floor(seed) > 0.09 * env) continue;
                lv = 0.05;
                alpha = 0.28 * env;
              } else {
                const n = still ? 0.7 : hn(ci, r, Math.floor(animT * 12));
                if (r > 0 && n < 0.1 * (1 - lv)) continue;
                lv = clamp01(lv * (0.75 + 0.4 * n));
                alpha = (0.2 + 0.76 * lv) * Math.min(1, env * 2.6);
              }
              const idx = ci * rows + r;
              if (!e.chars[idx] || (!still && Math.random() < 0.28))
                e.chars[idx] = pickChar(lv);
              ctx.fillStyle = `rgba(${col},${alpha.toFixed(3)})`;
              ctx.fillText(e.chars[idx], x, base - yc + 2);
            }
          }
        } else {
          const pitch = 5.0;
          const cols = Math.floor((w - 8) / pitch);
          const x0 = (w - cols * pitch) / 2;
          const rows = 14;
          const c = still ? w * 0.5 : moundCentre(animT);
          for (let ci = 0; ci < cols; ci++) {
            const x = x0 + (ci + 0.5) * pitch;
            const hp = env * maxMoundH * shape(x, animT, still);
            const floor = env * Math.exp(-(((x - c) / (w * 0.34)) ** 8));
            for (let r = 0; r < rows; r++) {
              const yc = r * pitch + pitch / 2;
              const d = hp - yc;
              let lv =
                d > 0 ? clamp01(d / (26 * Math.max(0.45, env)) + 0.14) : -1;
              if (r === 0 && floor > 0.16)
                lv = Math.max(
                  lv,
                  0.1 +
                    0.35 * floor * (0.6 + 0.4 * Math.sin(ci * 1.7 + animT * 6))
                );
              let rad: number;
              let alpha: number;
              if (lv < 0) {
                if (d < -10 || still || Math.abs(x - c) > w * 0.35) continue;
                const seed =
                  Math.sin(
                    (ci * rows + r) * 12.9898 + Math.floor(animT * 9) * 78.233
                  ) * 43758.5453;
                if (seed - Math.floor(seed) > 0.12 * env) continue;
                rad = 0.5;
                alpha = 0.3 * env;
              } else {
                const n = still ? 0.7 : hn(ci, r, Math.floor(animT * 12));
                if (r > 0 && n < 0.34 * (1 - lv)) continue;
                const q = clamp01(lv * (0.3 + 0.95 * n));
                rad = 0.45 + 1.6 * q ** 1.25;
                alpha = (0.28 + 0.7 * q) * Math.min(1, env * 2.6);
              }
              ctx.fillStyle = `rgba(${col},${alpha.toFixed(3)})`;
              ctx.beginPath();
              ctx.arc(x, base - yc + 2, rad, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }
      }

      if (!reduced && tl && ext === "idle") {
        while (e.spawned < ws.length && t >= tl.spawns[e.spawned]) {
          const i = e.spawned++;
          const el = wordRefs.current[i];
          if (!el) continue;
          const cr = card.getBoundingClientRect();
          const r = el.getBoundingClientRect();
          const tx = r.left - cr.left;
          const ty = r.top - cr.top + r.height / 2;
          const n = Math.min(24, 12 + Math.round(ws[i].length * 1.8));
          const c = moundCentre(animT);
          for (let k = 0; k < n; k++) {
            const sx = c + (Math.random() - 0.5) * w * 0.13;
            const sy = base - env * maxMoundH * shape(sx, animT, false) + 4;
            const x1 = tx + Math.random() * r.width;
            const y1 = ty + (Math.random() - 0.5) * r.height * 0.7;
            e.particles.push({
              word: i,
              born: tl.spawns[i] + Math.random() * 0.22,
              dur: 0.36 + Math.random() * 0.2,
              x0: sx,
              y0: sy,
              cx: (sx + x1) / 2 + (Math.random() - 0.3) * 44,
              cy: Math.min(sy, y1) - 6 - Math.random() * 20,
              x1,
              y1,
              size:
                v === "glyph"
                  ? 1.4 + Math.random() * 1.0
                  : 0.9 + Math.random() * 0.75,
            });
          }
        }

        const at = (p: Particle, u: number) => {
          const q = u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2;
          const a = 1 - q;
          return [
            a * a * p.x0 + 2 * a * q * p.cx + q * q * p.x1,
            a * a * p.y0 + 2 * a * q * p.cy + q * q * p.y1,
          ];
        };
        const keep: Particle[] = [];
        for (const p of e.particles) {
          const age = t - p.born;
          if (age < 0) {
            keep.push(p);
            continue;
          }
          const u = age / p.dur;
          if (u > 1.4) continue;
          keep.push(p);
          const fade = u <= 1 ? 1 : 1 - (u - 1) / 0.4;
          const [x, y] = at(p, Math.min(1, u));
          const jx = u > 1 ? (Math.random() - 0.5) * 1.5 : 0;
          const jy = u > 1 ? (Math.random() - 0.5) * 1.5 : 0;
          if (u > 0.04 && u < 1) {
            const [bx, by] = at(p, Math.max(0, u - 0.07));
            const g = ctx.createLinearGradient(bx, by, x, y);
            g.addColorStop(0, `rgba(${col},0)`);
            g.addColorStop(1, `rgba(${col},${(0.4 * fade).toFixed(3)})`);
            ctx.strokeStyle = g;
            ctx.lineWidth = p.size * 0.7;
            ctx.beginPath();
            ctx.moveTo(bx, by);
            ctx.lineTo(x, y);
            ctx.stroke();
          }
          ctx.fillStyle = `rgba(${col},${(0.92 * fade).toFixed(3)})`;
          if (v === "glyph")
            ctx.fillRect(
              x + jx - p.size / 2,
              y + jy - p.size / 2,
              p.size,
              p.size
            );
          else {
            ctx.beginPath();
            ctx.arc(x + jx, y + jy, p.size, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        e.particles = keep;
      }

      if ("filter" in ctx && env > 0.25) {
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = 0.42;
        ctx.filter = `blur(${(2.4 * dpr).toFixed(1)}px)`;
        ctx.drawImage(canvas, 0, 0);
        ctx.restore();
      }
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      mq.removeEventListener?.("change", onMq);
    };
  }, [begin]);

  const live = phase === "listening" || phase === "thinking";
  const statusRef = useRef("0:00");
  if (phase === "thinking") statusRef.current = "thinking";
  else if (phase === "listening")
    statusRef.current = `0:${String(Math.min(59, seconds)).padStart(2, "0")}`;
  const status = statusRef.current;
  const label =
    phase === "listening"
      ? "Stop voice mound dictation"
      : phase === "thinking"
        ? "Transcribing voice mound"
        : "Start voice mound dictation";

  const icon = (on: boolean) =>
    `absolute inset-0 grid place-items-center transition-[opacity,transform] motion-reduce:transition-none ${
      on
        ? "opacity-100 scale-100 duration-200 delay-[120ms]"
        : "opacity-0 scale-75 duration-[140ms] delay-0"
    }`;

  const card = (
    <div
      ref={cardRef}
      data-testid="glyph-mound-voice-input"
      className={`relative w-full overflow-hidden ${inline ? className : ""}`}
      style={{
        height: cardHeight,
        color: "#f4f4f4",
        borderRadius: 14,
        background:
          "linear-gradient(180deg, rgba(16,18,21,0.96) 0%, rgba(11,13,16,0.98) 100%)",
        boxShadow:
          "inset 0 1px 0 rgba(255,255,255,0.06), 0 0 0 1px rgba(213,248,107,0.12)",
      }}
    >
      <div
        className="absolute select-none"
        style={{
          left: 14,
          top: 12,
          right: 78,
          fontSize: 12.5,
          lineHeight: "17.5px",
          maxHeight: 56,
          overflow: "hidden",
        }}
        aria-live="polite"
      >
        <span
          ref={idlePhRef}
          aria-hidden={phase !== "idle"}
          className="pointer-events-none absolute left-0 top-0 whitespace-nowrap"
          style={{ opacity: 1, color: "#8a919c" }}
        >
          {placeholder}
        </span>
        <span
          ref={listenPhRef}
          aria-hidden
          className="pointer-events-none absolute left-0 top-0 whitespace-nowrap"
          style={{ opacity: 0, color: "#d5f86b" }}
        >
          {listeningLabel}
        </span>
        <p className="relative m-0" style={{ color: "rgba(244,244,244,0.93)" }}>
          {words.map((wd, i) => (
            <Fragment key={i}>
              <span
                ref={el => {
                  wordRefs.current[i] = el;
                }}
                className="inline-block"
                style={{ opacity: 0 }}
              >
                {wd}
              </span>
              {i < words.length - 1 ? " " : null}
            </Fragment>
          ))}
        </p>
      </div>

      <canvas
        ref={canvasRef}
        aria-hidden
        className="pointer-events-none absolute left-0 top-0"
      />

      <div
        className={`absolute flex items-center gap-[5px] transition-opacity duration-300 motion-reduce:transition-none ${
          live ? "opacity-100" : "opacity-0"
        }`}
        style={{
          right: 14,
          top: 12,
          height: 18,
          fontSize: 10,
          color: "#9aa2ae",
          fontVariantNumeric: "tabular-nums",
          fontFamily:
            "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
        }}
        aria-hidden={!live}
      >
        <span
          className={`block rounded-full ${status === "thinking" ? "gmv-pulse motion-reduce:animate-none" : ""}`}
          style={{ background: "#d5f86b", width: 5, height: 5 }}
        />
        <span>{status}</span>
      </div>

      <button
        ref={buttonRef}
        type="button"
        onClick={onPress}
        disabled={disabled}
        aria-label={label}
        title={label}
        className="absolute grid place-items-center rounded-full outline-none transition-[background-color,opacity] duration-200 focus-visible:ring-2 focus-visible:ring-[#d5f86b]/60 active:scale-95 disabled:opacity-45 motion-reduce:transition-none"
        style={{
          right: 12,
          bottom: 14,
          width: 36,
          height: 36,
          background: live
            ? "rgba(213,248,107,0.22)"
            : "rgba(255,255,255,0.09)",
          border: live
            ? "1px solid rgba(213,248,107,0.55)"
            : "1px solid rgba(255,255,255,0.12)",
          color: live ? "#d5f86b" : "#f4f4f4",
        }}
      >
        <span className={icon(!live)}>
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden
          >
            <rect x="9" y="2.5" width="6" height="12" rx="3" />
            <path d="M5 11a7 7 0 0 0 14 0" />
            <path d="M12 18v3.5" />
          </svg>
        </span>
        <span className={icon(phase === "listening")}>
          <span
            className="block"
            style={{
              background: "#d5f86b",
              width: 10,
              height: 10,
              borderRadius: 2.5,
            }}
          />
        </span>
        <span className={icon(phase === "thinking")}>
          <span className="flex gap-[3px]">
            {[0, 1, 2].map(d => (
              <span
                key={d}
                className="block rounded-full"
                style={{ background: "#85d9e7", width: 3.5, height: 3.5 }}
              />
            ))}
          </span>
        </span>
      </button>

      <style>{`
        @keyframes gmv-pulse { 0%, 100% { opacity: 1 } 50% { opacity: 0.3 } }
        .gmv-pulse { animation: gmv-pulse 1.1s ease-in-out infinite; }
        @media (prefers-reduced-motion: reduce) { .gmv-pulse { animation: none; } }
      `}</style>
    </div>
  );

  if (inline) return card;

  return (
    <div
      className={`relative flex w-full items-center justify-center px-4 ${className}`}
      style={
        {
          width: "100%",
          height,
          minHeight: 160,
          background: "#0b0b0b",
          colorScheme: "dark",
        } as CSSProperties
      }
    >
      <div style={{ width: "100%", maxWidth: 440 }}>{card}</div>
    </div>
  );
}
