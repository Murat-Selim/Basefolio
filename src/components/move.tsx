import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { cn } from "@/lib/utils";

// Signed change: the sign and arrow carry the direction, colour only supports it.
export function MovePct({ bps, className }: { bps: number; className?: string }) {
  const Icon = bps > 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={cn("inline-flex items-center gap-0.5 font-medium whitespace-nowrap tabular-nums", bps > 0 ? "text-success" : bps < 0 ? "text-destructive" : "text-muted-foreground", className)}>
      {bps !== 0 && <Icon className="size-3.5" aria-hidden="true" />}{bps > 0 ? "+" : bps < 0 ? "−" : ""}{(Math.abs(bps) / 100).toFixed(2)}%
    </span>
  );
}
export const sessionDay = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
