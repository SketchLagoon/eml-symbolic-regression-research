# Repo issues — latent bugs and intent-mismatches worth tracking

Each entry: a real defect that doesn't currently break runs but would
mislead a future reader or, if reactivated, produce wrong behavior.
Not blocking on any current work; captured here so we don't lose them.

---

## 1. `lam_sparse` is the wrong sign relative to its name

**File**: `SymbolicRegressionPackage/EML_toolkit/EmL_training/PyTorch_v17_batched/tree_prototype_torch_v17_batched.py`
**Surfaced**: 2026-04-29 during ablation design for the constant-collapse
failure mode (see [`05_failure_modes.md`](05_failure_modes.md)).

### What's wrong

In `compute_losses_batched` (line ~251):

```python
sparse = (1.0 - gate_probs).mean(dim=(1, 2))
total  = ... + lam_sparse * sparse
```

`gate_probs = sigmoid(blend_logits)`. By the trainer's bypass convention
(used in `forward` and verified against `hard_project_inplace_batched`),
**HIGH `gate_probs` means the gate is bypassed** — the EML op's input
on that side is replaced with the constant `1+0i` regardless of the
child subtree's value.

So:

- `sparse = mean(1 - gate_probs)` is HIGH when most gates are *using*
  their children (active connections) and LOW when most gates are
  bypassed.
- A positive `lam_sparse` adds `lam_sparse * sparse` to the loss →
  minimizing the loss minimizes `sparse` → maximizes `gate_probs` →
  **encourages bypass**.

In other words: a positive `lam_sparse` actively pushes the optimizer
*toward* the constant-collapse failure mode (which is exactly the
maximum-bypass configuration that produces the trivial expressions
`e` or `e − log(exp(e)) = 0`).

The variable name "sparse" suggests the opposite intent — typically
"sparsity penalty" means "penalize dense connectivity" → in this
context that *would* be "encourage bypass," which is what the math
actually does. So the math and the naming are *consistent with each
other*, but **both are inverted relative to what the trainer needs**:
to escape the dominant failure mode (~80% of failures at d3) we want
to penalize bypass, not encourage it.

### Why it doesn't break runs today

`lam_sparse` is hardcoded to `0.0` at the call site
(`train_seed_batch`, line 837), and there is no `--lam-sparse` CLI
flag. So the term is dead code in current runs.

### Why it still matters

1. A future reader trying to "tune the sparsity penalty" would set
   `lam_sparse > 0` and get behavior opposite to their expectation,
   wasting time before they read the source.
2. If a paper author or contributor reactivates `lam_sparse` based on
   the v16 reference (which may have used it differently), they'd
   amplify the failure mode rather than fix it.
3. The naming will confuse anyone trying to relate v17's penalties to
   the eventual canonical bypass-penalty term.

### Recommended fix (when ablation lands)

When the new `lam_anti_bypass` term lands (see
[`05_failure_modes.md`](05_failure_modes.md) Observation 4 hypothesis), either:

- **Remove `lam_sparse` entirely** if it's truly unused in any
  research artifact. Cleanest.
- **Or keep it but rename to `lam_pro_bypass`** with a docstring
  explicitly noting its direction, so the contrast with
  `lam_anti_bypass` is unambiguous.

Don't reuse the `lam_sparse` slot for the new penalty — the naming
debt would persist.

### Status

Captured; not blocking. To be resolved alongside the ablation work.
