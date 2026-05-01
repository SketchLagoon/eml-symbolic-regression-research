"use client";

import { useRouter } from "next/navigation";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { fmtFitRatio, fmtDepth } from "@/lib/format";
import type { RunSummary } from "@/lib/types";

interface Props {
  open: boolean;
  sourceRun: RunSummary | null;
  runs: RunSummary[];
  onClose: () => void;
}

export function RunPickerModal({ open, sourceRun, runs, onClose }: Props) {
  const router = useRouter();

  function pick(targetId: string) {
    if (!sourceRun) return;
    const a = encodeURIComponent(sourceRun.id);
    const b = encodeURIComponent(targetId);
    router.push(`/compare/${a}/${b}`);
    onClose();
  }

  // Prefer same-depth, same-target candidates first; secondarily prefer
  // candidates from a different experiment (cross-experiment compares are
  // the typical analysis flow).
  const candidates = sourceRun
    ? runs
        .filter((r) => r.id !== sourceRun.id)
        .sort((a, b) => {
          const aMatch =
            a.depth === sourceRun.depth && a.target_fn === sourceRun.target_fn ? 0 : 1;
          const bMatch =
            b.depth === sourceRun.depth && b.target_fn === sourceRun.target_fn ? 0 : 1;
          if (aMatch !== bMatch) return aMatch - bMatch;
          // Push archived runs to the bottom of the suggestion list.
          if (a.is_archive !== b.is_archive) return a.is_archive ? 1 : -1;
          // Within same-config matches, prefer cross-experiment first.
          const aCross =
            a.experiment !== sourceRun.experiment ? 0 : 1;
          const bCross =
            b.experiment !== sourceRun.experiment ? 0 : 1;
          if (aCross !== bCross) return aCross - bCross;
          return a.id.localeCompare(b.id);
        })
    : [];

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Pick a run to compare against</DialogTitle>
          <DialogDescription>
            {sourceRun ? (
              <>
                Comparing{" "}
                <span className="font-mono">{sourceRun.display_name}</span> with…
              </>
            ) : (
              "No source selected"
            )}
          </DialogDescription>
        </DialogHeader>
        <div className="max-h-96 overflow-y-auto space-y-1">
          {candidates.map((r) => {
            const sameConfig =
              sourceRun &&
              r.depth === sourceRun.depth &&
              r.target_fn === sourceRun.target_fn;
            return (
              <button
                key={r.id}
                type="button"
                onClick={() => pick(r.id)}
                className="w-full text-left rounded-md px-3 py-2 hover:bg-accent flex items-center gap-3 transition-colors"
              >
                <span className="flex-1 font-mono text-sm truncate">
                  {r.display_name}
                  <span className="ml-2 text-xs text-muted-foreground">
                    [{r.experiment}]
                  </span>
                  {!sameConfig && (
                    <span className="ml-2 text-xs text-muted-foreground">
                      ({fmtDepth(r.depth)} {r.target_fn})
                    </span>
                  )}
                  {r.is_archive && (
                    <span className="ml-2 text-xs text-destructive">archived</span>
                  )}
                </span>
                <span className="font-mono text-xs text-muted-foreground tabular-nums">
                  {fmtFitRatio(r.fit_success_total, r.total_tuples)}
                </span>
                {/* Decorative arrow indicator. NOT a separate <button> — the
                 * entire row is the click target, and a nested <button> inside
                 * a <button> is invalid HTML and triggers a hydration error. */}
                <span className="text-muted-foreground" aria-hidden="true">
                  →
                </span>
              </button>
            );
          })}
          {candidates.length === 0 && (
            <p className="text-sm text-muted-foreground px-3 py-4">
              No other runs available.
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
