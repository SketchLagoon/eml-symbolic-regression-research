import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

interface SpinnerProps {
  /** Tailwind size class, default size-4 (16px). */
  className?: string;
  /** Optional inline label rendered next to the spinner. */
  label?: string;
}

/**
 * Lightweight inline spinner. Pair with a label for "Loading runs…" style
 * affordances; use Skeleton components for content shape stand-ins.
 */
export function Spinner({ className, label }: SpinnerProps) {
  return (
    <span className="inline-flex items-center gap-2 text-muted-foreground">
      <Loader2
        className={cn("size-4 animate-spin", className)}
        aria-hidden="true"
      />
      {label && <span className="text-sm">{label}</span>}
    </span>
  );
}
