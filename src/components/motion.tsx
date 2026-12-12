"use client";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { cn } from "@/lib/utils";

// Small motion helpers for the portfolio views. They honour prefers-reduced-motion.
const reduced = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const ease = (t: number) => 1 - Math.pow(1 - t, 3);

// Counts from the previous value to the new one. Display only: callers format the exact value.
export function AnimatedNumber({ value, format, duration = 900, className }: { value: number; format: (n: number) => string; duration?: number; className?: string }) {
  const [shown, setShown] = useState(value);
  const from = useRef(0);
  useEffect(() => {
    if (reduced()) { setShown(value); from.current = value; return; }
    const start = performance.now(), a = from.current;
    let frame = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      setShown(a + (value - a) * ease(t));
      if (t < 1) frame = requestAnimationFrame(tick); else from.current = value;
    };
    frame = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(frame); from.current = value; };
  }, [value, duration]);
  return <span className={cn("metric-value", className)}>{format(shown)}</span>;
}

// Stock tickers end in a lowercase "c" (NVDAc); USDC and WETH keep their names.
const tokenKey = (asset: string) => asset.replace(/c$/, "").toLowerCase();
export const tokenVar = (asset: string) => `var(--token-${tokenKey(asset)})`;
export const tokenClass = (asset: string) => `token-${tokenKey(asset)}`;

// Ring chart: segments draw in, and the hovered/focused legend item is highlighted.
export function Donut({ segments, active, size = 188, children, label }: { segments: { key: string; value: number }[]; active?: string | null; size?: number; children?: React.ReactNode; label: string }) {
  const [ready, setReady] = useState(false);
  useEffect(() => { const f = requestAnimationFrame(() => setReady(true)); return () => cancelAnimationFrame(f); }, []);
  const r = 70, c = 2 * Math.PI * r, total = segments.reduce((s, x) => s + Math.max(0, x.value), 0) || 1, gap = segments.length > 1 ? 3 : 0;
  let offset = 0;
  return (
    <div className="relative grid place-items-center" style={{ width: size, height: size }}>
      <svg viewBox="0 0 180 180" className="donut size-full -rotate-90" role="img" aria-label={label} data-active={active ? "" : undefined}>
        <circle cx="90" cy="90" r={r} fill="none" stroke="var(--color-muted)" strokeWidth="12" />
        {segments.filter((s) => s.value > 0).map((s) => {
          const len = Math.max(0, (s.value / total) * c - gap), dash = ready ? `${len} ${c}` : `0 ${c}`;
          const el = <circle key={s.key} className="donut-seg" data-on={active === s.key ? "" : undefined} cx="90" cy="90" r={r} fill="none" stroke={tokenVar(s.key)} strokeWidth="12" strokeLinecap="round" strokeDasharray={dash} strokeDashoffset={-offset} />;
          offset += (s.value / total) * c;
          return el;
        })}
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">{children}</div>
    </div>
  );
}

// Horizontal bar: solid part (free) + hatched part (locked), with an optional target tick.
export function Bar({ asset, free, locked = 0, target, index = 0 }: { asset: string; free: number; locked?: number; target?: number; index?: number }) {
  const clamp = (n: number) => Math.max(0, Math.min(100, n));
  const style = (left: number, width: number): CSSProperties => ({ left: `${clamp(left)}%`, width: `${clamp(width)}%`, backgroundColor: tokenVar(asset), ["--i" as string]: index });
  return (
    <div className="bar-track" aria-hidden="true">
      <div className="bar-fill grow-x" style={style(0, free)} />
      {locked > 0 && <div className="bar-fill bar-locked grow-x" style={style(free, locked)} />}
      {target !== undefined && <div className="target-tick fade-in" style={{ left: `calc(${clamp(target)}% - 1px)`, ["--i" as string]: index + 4 }} />}
    </div>
  );
}

export const stagger = (i: number): CSSProperties => ({ ["--i" as string]: i });
