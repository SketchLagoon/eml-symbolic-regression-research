"""Step 5: termination behavior characterization.

Consumes a v17 main_batched metrics JSON file produced by a 64-seed batched
run. Reports:
  - terminal-iter histogram across the 64 seeds
  - first-converged -> last-converged spread (in iters and as % of budget)
  - "straggler tax": fraction of total batch wall-clock spent on the longest-
    running 5% of seeds
  - recommendation: keep 95% threshold or tighten to 90%

Usage:
    python v17_termination_analysis.py <path/to/metrics.json>
"""
from __future__ import annotations

import json
import statistics
import sys
from pathlib import Path


def histogram_text(values, bins=10, width=40):
    if not values:
        return "<empty>"
    lo, hi = min(values), max(values)
    if lo == hi:
        return f"  [{lo}, {lo}]: {len(values)} seeds (single bin)"
    edge = [lo + (hi - lo) * i / bins for i in range(bins + 1)]
    counts = [0] * bins
    for v in values:
        idx = min(int((v - lo) / (hi - lo) * bins), bins - 1)
        counts[idx] += 1
    lines = []
    max_c = max(counts) if counts else 0
    for i, c in enumerate(counts):
        bar = "#" * int(c / max(max_c, 1) * width)
        lines.append(f"  [{int(edge[i]):>5} - {int(edge[i + 1]):>5}]  {c:>3} | {bar}")
    return "\n".join(lines)


def main(argv):
    if len(argv) < 2:
        print("usage: v17_termination_analysis.py <metrics.json>")
        return 1
    path = Path(argv[1])
    if not path.exists():
        print(f"file not found: {path}")
        return 1

    with open(path) as fh:
        m = json.load(fh)

    runs = m["runs"]
    n = len(runs)
    total_iters = m["search_iters"] + m["hardening_iters"]

    print(f"Loaded {path}")
    print(f"  campaign:    {m['n_seeds']} seeds * {m['n_strategies']} strategies = {m['n_total']} runs")
    print(f"  batch_seeds: {m['batch_seeds']}  ({m['n_batches']} batches)")
    print(f"  total iters: {total_iters} (search {m['search_iters']} + hardening {m['hardening_iters']})")
    print()

    # Convert null -> total_iters for "did not converge"
    terminal_iter = []
    for r in runs:
        ci = r.get("converged_at_iter")
        if ci is None:
            terminal_iter.append(total_iters)  # ran to budget
        else:
            terminal_iter.append(ci)

    n_conv = sum(1 for r in runs if r.get("converged_at_iter") is not None)
    n_unconv = n - n_conv
    print(f"converged: {n_conv}/{n}  ({n_conv / n:.1%})")
    print(f"hit budget: {n_unconv}/{n}")
    print()

    # Iter stats across ALL seeds (converged or budget-capped)
    print(f"terminal-iter stats (converged seeds; budget-capped seeds count as {total_iters}):")
    print(f"  min:    {min(terminal_iter):>5}")
    print(f"  max:    {max(terminal_iter):>5}")
    print(f"  median: {int(statistics.median(terminal_iter)):>5}")
    print(f"  mean:   {int(statistics.mean(terminal_iter)):>5}")
    if len(terminal_iter) > 1:
        print(f"  stdev:  {int(statistics.stdev(terminal_iter)):>5}")
    print()

    print("histogram (terminal_iter):")
    print(histogram_text(terminal_iter, bins=10, width=40))
    print()

    # Convergence-only stats (excluding budget-cap stragglers)
    conv_iters = [r["converged_at_iter"] for r in runs if r.get("converged_at_iter") is not None]
    if conv_iters:
        print(f"converged-only stats (excluding {n_unconv} budget-capped):")
        print(f"  earliest:   {min(conv_iters):>5}")
        print(f"  latest:     {max(conv_iters):>5}")
        print(f"  median:     {int(statistics.median(conv_iters)):>5}")
        spread = max(conv_iters) - min(conv_iters)
        print(f"  spread:     {spread:>5}  ({spread / total_iters:.1%} of budget)")
        print()

    # Straggler tax
    # Approximation: each seed contributes equal compute per iter to the batch,
    # so the batch wall-clock = total_iters * cost_per_step (capped at iter
    # where the batch terminates — either 95% threshold OR all done OR budget
    # exhausted). Per-seed "useful" iters = its terminal_iter. The straggler
    # tax = (longest 5% mean - shortest 95% mean) as a fraction of longest.
    sorted_term = sorted(terminal_iter)
    p95_idx = int(0.95 * n)
    bulk = sorted_term[:p95_idx]
    stragglers = sorted_term[p95_idx:]
    if bulk and stragglers:
        bulk_mean = statistics.mean(bulk)
        straggler_mean = statistics.mean(stragglers)
        # If we'd terminated at the 95th percentile iter:
        early_iter = sorted_term[p95_idx - 1] if p95_idx > 0 else sorted_term[-1]
        actual_iter = max(sorted_term)
        wasted = actual_iter - early_iter
        wasted_pct = wasted / actual_iter
        print(f"straggler tax analysis:")
        print(f"  bulk (95% fastest)  mean terminal_iter: {int(bulk_mean):>5}")
        print(f"  stragglers (5% slowest) mean terminal_iter: {int(straggler_mean):>5}")
        print(f"  iter to reach 95% done:  {early_iter}")
        print(f"  iter to reach 100% done: {actual_iter}")
        print(f"  wasted iters on stragglers: {wasted}  ({wasted_pct:.1%} of total batch)")
        print()
        if wasted_pct < 0.10:
            rec = "KEEP 95% threshold — straggler tax < 10%"
        elif wasted_pct < 0.30:
            rec = "BORDERLINE — consider tightening to 90% if compute is precious"
        else:
            rec = "TIGHTEN to 90% — straggler tax >= 30%"
        print(f"  recommendation: {rec}")

    # Per-seed summary of termination
    print()
    print("per-seed terminal-iter (sorted by terminal iter):")
    pairs = sorted(zip(runs, terminal_iter), key=lambda x: x[1])
    for r, ti in pairs[:10]:
        marker = "C" if r.get("converged_at_iter") is not None else "B"
        print(f"  seed={r['seed']:>4}  strategy={r['strategy']:<11}  "
              f"terminal_iter={ti:>5}  {marker}  "
              f"snap_rmse={r['snap_rmse']:.3e}")
    if len(pairs) > 20:
        print(f"  ... ({len(pairs) - 20} more)")
        for r, ti in pairs[-10:]:
            marker = "C" if r.get("converged_at_iter") is not None else "B"
            print(f"  seed={r['seed']:>4}  strategy={r['strategy']:<11}  "
                  f"terminal_iter={ti:>5}  {marker}  "
                  f"snap_rmse={r['snap_rmse']:.3e}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
