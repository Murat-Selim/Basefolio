"use client";
import { useState, type KeyboardEvent, type PointerEvent } from "react";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { AnimatedNumber } from "@/components/motion";
import { money, toNum, usd } from "@/components/wallet-holdings";
import { changeOver, daysBetween, type Change, type DayValue } from "@/lib/history";
import { cn } from "@/lib/utils";

const ranges = [["7", "7 days"], ["30", "30 days"], ["all", "All"]] as const;
const shortDay = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const longDay = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

function ChangeText({ change, label }: { change: Change; label: string }) {
  const delta = BigInt(change.delta), up = delta > 0n, Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <p className="flex flex-wrap items-center gap-x-1.5 text-sm">
      {delta === 0n ? <span className="font-medium">No change</span> : (
        <span className={cn("inline-flex items-center gap-1 font-medium", up ? "text-success" : "text-destructive")}>
          <Icon className="size-4" aria-hidden="true" />{up ? "+" : "−"}{usd(up ? delta : -delta)}{change.bps !== null && ` (${(Math.abs(change.bps) / 100).toFixed(2)}%)`}
        </span>
      )}
      <span className="text-muted-foreground">{label}</span>
    </p>
  );
}

// Three or four round tick values that cover the data.
export function ticksFor(min: number, max: number): number[] {
  const span = max - min || Math.max(Math.abs(max) * 0.02, 1), rough = span / 2, mag = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= rough)!;
  const from = Math.floor(min / step) * step, out = [from];
  while (out.at(-1)! < max || out.length < 2) out.push(from + out.length * step);
  return out;
}
const tickText = (n: number, step: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD", ...(step < 1 ? { minimumFractionDigits: 2 } : { maximumFractionDigits: 0 }) });

function Chart({ days }: { days: DayValue[] }) {
  const [at, setAt] = useState<number | null>(null);
  const values = days.map((d) => toNum(d[1])), ticks = ticksFor(Math.min(...values), Math.max(...values)), low = ticks[0], high = ticks.at(-1)!;
  const span = daysBetween(days[0][0], days.at(-1)![0]);
  // Positions follow real dates, so a missing day shows as a longer line, not as a point.
  const pts = days.map((d, i) => ({ day: d[0], value: d[1], x: (daysBetween(days[0][0], d[0]) / span) * 100, y: 100 - ((values[i] - low) / (high - low)) * 100 }));
  const line = pts.map((p, i) => `${i ? "L" : "M"}${p.x} ${p.y}`).join(""), end = pts.at(-1)!, on = at === null ? null : pts[Math.min(at, pts.length - 1)], dot = on ?? end;
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect(), x = ((e.clientX - box.left) / box.width) * 100;
    setAt(pts.reduce((best, p, i) => (Math.abs(p.x - x) < Math.abs(pts[best].x - x) ? i : best), 0));
  };
  const key = (e: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (e.key === "Escape") setAt(null);
    if (step) { e.preventDefault(); setAt((i) => Math.max(0, Math.min(pts.length - 1, (i ?? pts.length - 1) + step))); }
  };
  return (
    <div className="grid grid-cols-[auto_1fr] gap-x-3 pr-1.5 text-[11px] text-muted-foreground">
      <div className="relative" aria-hidden="true">
        <span className="invisible">{tickText(high, ticks[1] - low)}</span>
        {ticks.map((t) => <span key={t} className="absolute right-0 -translate-y-1/2 tabular-nums" style={{ top: `${100 - ((t - low) / (high - low)) * 100}%` }}>{tickText(t, ticks[1] - low)}</span>)}
      </div>
      <div className="relative h-52 touch-pan-y rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring" tabIndex={0} role="group"
        aria-label={`Wallet value from ${longDay(days[0][0])} to ${longDay(end.day)}. Use the left and right arrow keys to read each day.`}
        onPointerMove={move} onPointerDown={move} onPointerLeave={() => setAt(null)} onKeyDown={key} onBlur={() => setAt(null)}>
        {ticks.map((t) => <span key={t} className="absolute inset-x-0 border-t border-border" style={{ top: `${100 - ((t - low) / (high - low)) * 100}%` }} />)}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible" aria-hidden="true">
          <path d={`${line}L100 100L0 100Z`} fill="var(--color-ring)" fillOpacity="0.1" />
          <path d={line} fill="none" stroke="var(--color-ring)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        </svg>
        {on && <span className="absolute inset-y-0 w-px bg-muted-foreground/60" style={{ left: `${on.x}%` }} />}
        <span className="absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-ring ring-2 ring-card" style={{ left: `${dot.x}%`, top: `${dot.y}%` }} />
        {on && (
          <div className={cn("pointer-events-none absolute top-1 z-10 rounded-lg border border-border bg-background px-2.5 py-1.5 shadow-lg", on.x > 50 ? "-translate-x-full" : "")} style={{ left: `calc(${on.x}% + ${on.x > 50 ? "-10px" : "10px"})` }}>
            <p className="metric-value text-sm whitespace-nowrap text-foreground">{usd(on.value)}</p><p className="whitespace-nowrap">{longDay(on.day)}</p>
          </div>
        )}
        <span className="sr-only" aria-live="polite">{on ? `${longDay(on.day)}: ${usd(on.value)}` : ""}</span>
      </div>
      <span />
      <div className="flex justify-between pt-2" aria-hidden="true"><span>{shortDay(days[0][0])}</span><span>{shortDay(end.day)}</span></div>
    </div>
  );
}

export function ValueHistory({ days }: { days: DayValue[] }) {
  const [range, setRange] = useState<string>("30");
  const last = days.at(-1);
  if (!last) return null;
  const change = changeOver(days), yesterday = change && daysBetween(change.since, last[0]) === 1;
  const shown = range === "all" ? days : days.filter((d) => daysBetween(d[0], last[0]) <= Number(range));
  return (
    <Card className="rise">
      <CardHeader>
        <CardTitle>Value over time</CardTitle>
        {days.length > 1 && (
          <CardAction>
            <ToggleGroup type="single" size="sm" value={range} onValueChange={(v) => v && setRange(v)} aria-label="Time range">
              {ranges.map(([k, label]) => <ToggleGroupItem key={k} value={k}>{label}</ToggleGroupItem>)}
            </ToggleGroup>
          </CardAction>
        )}
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <div>
          <AnimatedNumber className="text-3xl" value={toNum(last[1])} format={money} />
          {change ? <ChangeText change={change} label={yesterday ? "since yesterday" : `since ${longDay(change.since)}`} />
            : <p className="text-sm text-muted-foreground">Today&apos;s value is saved. The chart starts with the next day&apos;s value.</p>}
        </div>
        {shown.length > 1 ? <Chart key={range} days={shown} /> : days.length > 1 && <p className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">Only one value in this range. Choose a longer one.</p>}
        {days.length > 1 && (
          <div className="flex flex-col gap-2 text-xs text-muted-foreground">
            <p>Deposits and withdrawals count as change, so this is not profit or loss.</p>
            <details>
              <summary className="w-fit cursor-pointer font-medium text-foreground">Show as a table</summary>
              <div className="mt-2 max-h-56 overflow-y-auto rounded-lg border border-border" tabIndex={0} role="group" aria-label="Saved values">
                <table className="w-full tabular-nums"><thead className="sr-only"><tr><th>Day</th><th>Net value</th></tr></thead>
                  <tbody>{[...shown].reverse().map((d) => <tr key={d[0]} className="border-b border-border last:border-0"><td className="px-3 py-1.5">{longDay(d[0])}</td><td className="px-3 py-1.5 text-right text-foreground">{usd(d[1])}</td></tr>)}</tbody></table>
              </div>
            </details>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
