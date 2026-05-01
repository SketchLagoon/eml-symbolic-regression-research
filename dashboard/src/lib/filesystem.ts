/**
 * Filesystem helpers for reading bench_reports/ artifacts.
 *
 * The dashboard reads JSON files only (.pt and .m artifacts are ignored).
 * Wall-clock time is parsed from the per-run stdout log because it isn't in
 * the metrics JSON.
 *
 * All file reads handle missing files gracefully — return null/empty rather
 * than throwing, so the UI can render "—" for missing data.
 */
import { promises as fs } from "fs";
import path from "path";
import type {
  ActiveRun,
  RunDetail,
  RunMetrics,
  RunSummary,
} from "./types";

const REPO_ROOT = path.resolve(process.cwd(), "..");
const BENCH_DIR = path.join(REPO_ROOT, "bench_reports");
const ARCHIVE_SUBDIR = "_archive_buggy_runs";
const ACTIVE_FILE = path.join(BENCH_DIR, "_active", "current_run.json");
const MANIFEST_FILE = path.join(BENCH_DIR, "experiments.json");

const BASELINE_GROUP = "Baseline";
const ARCHIVE_GROUP = "Archive";
const UNCATEGORIZED_GROUP = "Uncategorized";

/** Directory naming convention for "official" baselines that ship with the
 *  validated apparatus. Matched as a prefix; `grid_d4_stage1_perseed` and
 *  `grid_d4_stage1_perseed_run2` both count as baseline-shaped. */
const BASELINE_PREFIXES = [
  "grid_d2_stage1_perseed",
  "grid_d3_stage1_perseed",
  "grid_d4_stage1_perseed",
  "grid_d5_stage1_perseed",
  "grid_d6_stage1_perseed",
];

function isBaselineId(id: string): boolean {
  return BASELINE_PREFIXES.some((p) => id === p || id.startsWith(p + "_"));
}

/** Two manifest schemas are accepted:
 *
 *  Simple (run id → experiment name):
 *    { "grid_d3_temp_anneal_v1_perseed": "temp_anneal_v1", ... }
 *
 *  Rich (group name → metadata):
 *    {
 *      "groups": {
 *        "temp_anneal_v1": {
 *          "description": "Temperature annealing ablation",
 *          "runs": ["grid_d3_temp_anneal_v1_perseed"]
 *        }
 *      }
 *    }
 *
 *  The rich form supports a per-group description that surfaces in the run
 *  list. Both forms can coexist — the loader merges them.
 */
interface RichManifest {
  groups?: Record<string, { description?: string; runs?: string[] }>;
}

interface ManifestData {
  /** runId → experimentName */
  byRun: Record<string, string>;
  /** experimentName → description (optional) */
  descriptions: Record<string, string>;
}

async function loadManifest(): Promise<ManifestData> {
  const out: ManifestData = { byRun: {}, descriptions: {} };
  let text: string;
  try {
    text = await fs.readFile(MANIFEST_FILE, "utf8");
  } catch {
    return out;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return out;
  }
  if (!parsed || typeof parsed !== "object") return out;
  const obj = parsed as Record<string, unknown> & RichManifest;
  // Rich form
  if (obj.groups && typeof obj.groups === "object") {
    for (const [groupName, meta] of Object.entries(obj.groups)) {
      if (meta && typeof meta === "object") {
        if (typeof meta.description === "string") {
          out.descriptions[groupName] = meta.description;
        }
        if (Array.isArray(meta.runs)) {
          for (const r of meta.runs) {
            if (typeof r === "string") out.byRun[r] = groupName;
          }
        }
      }
    }
  }
  // Simple form: any string-valued top-level key (excluding "groups") is treated
  // as runId → experimentName. Values that aren't strings are skipped.
  for (const [k, v] of Object.entries(obj)) {
    if (k === "groups") continue;
    if (typeof v === "string") out.byRun[k] = v;
  }
  return out;
}

/** Derive the experiment group for a run. Order of precedence:
 *   1. Manifest override (`experiments.json`)
 *   2. Archive subdir → "Archive"
 *   3. Hardcoded baseline pattern → "Baseline"
 *   4. Naming convention `grid_dN_<exp>_perseed...` → exp
 *   5. Fallback → "Uncategorized"
 */
function deriveExperiment(
  id: string,
  isArchive: boolean,
  manifest: ManifestData,
): string {
  if (manifest.byRun[id]) return manifest.byRun[id];
  if (isArchive) return ARCHIVE_GROUP;
  if (isBaselineId(id)) return BASELINE_GROUP;
  // Naming convention: capture the segment between `grid_dN_` and `_perseed`.
  // E.g., `grid_d3_temp_anneal_v1_perseed` → "temp_anneal_v1".
  const m = id.match(/^grid_d\d+_(.+?)_perseed/);
  if (m) {
    const name = m[1];
    // Treat the legacy "stage1" suffix as Baseline even if not in the prefix
    // list (e.g., a future `grid_d7_stage1_perseed`).
    return name === "stage1" ? BASELINE_GROUP : name;
  }
  return UNCATEGORIZED_GROUP;
}

/** Convert a directory name into a more readable display name. */
function deriveDisplayName(id: string): string {
  // grid_d4_stage1_perseed → "d4 stage 1"
  // grid_d4_stage1_perseed_run2 → "d4 stage 1 (run 2)"
  let m = id.match(/^grid_(d\d+)_(\w+?)_perseed(?:_run(\d+))?$/);
  if (m) {
    const depth = m[1];
    const stage = m[2].replace(/_/g, " ");
    const run = m[3];
    return run ? `${depth} ${stage} (run ${run})` : `${depth} ${stage}`;
  }
  m = id.match(/^grid_(d\d+)_(.+)$/);
  if (m) return `${m[1]} ${m[2].replace(/_/g, " ")}`;
  return id;
}

async function dirMtime(p: string): Promise<number> {
  try {
    const s = await fs.stat(p);
    return s.mtimeMs;
  } catch {
    return 0;
  }
}

/** Find the metrics JSON inside a run directory (filename has a timestamp). */
async function findMetricsFile(runDir: string): Promise<string | null> {
  try {
    const entries = await fs.readdir(runDir);
    const candidates = entries.filter(
      (e) => e.endsWith(".json") && e.includes("metrics"),
    );
    if (candidates.length === 0) return null;
    // If multiple, pick the latest by name (timestamp suffix is sortable).
    candidates.sort();
    return path.join(runDir, candidates[candidates.length - 1]);
  } catch {
    return null;
  }
}

/** Find the stdout log inside a run directory. */
async function findStdoutLog(runDir: string): Promise<string | null> {
  try {
    const entries = await fs.readdir(runDir);
    const candidates = entries.filter(
      (e) => e.includes("stdout") && e.endsWith(".log"),
    );
    if (candidates.length === 0) return null;
    candidates.sort();
    return path.join(runDir, candidates[candidates.length - 1]);
  } catch {
    return null;
  }
}

/** Parse `Elapsed: H:MM:SS.fff` from a stdout log. */
async function parseWallSecondsFromLog(logPath: string): Promise<number | null> {
  try {
    const content = await fs.readFile(logPath, "utf8");
    // Last "Elapsed:" line wins (in case of multiple)
    const matches = [...content.matchAll(/Elapsed:\s+(\d+):(\d+):(\d+(?:\.\d+)?)/g)];
    if (matches.length === 0) return null;
    const m = matches[matches.length - 1];
    const h = Number(m[1]);
    const min = Number(m[2]);
    const s = Number(m[3]);
    return h * 3600 + min * 60 + s;
  } catch {
    return null;
  }
}

/** Read a metrics JSON file, returning null on any failure. */
async function readMetrics(metricsPath: string): Promise<RunMetrics | null> {
  try {
    const text = await fs.readFile(metricsPath, "utf8");
    return JSON.parse(text) as RunMetrics;
  } catch {
    return null;
  }
}

/**
 * Discover all candidate run directories: top-level `grid_*_perseed` plus
 * top-level `_archive_buggy_runs/grid_*` (and any other archived dirs with
 * a metrics file).
 */
async function listRunDirs(): Promise<
  { id: string; absPath: string; isArchive: boolean }[]
> {
  const out: { id: string; absPath: string; isArchive: boolean }[] = [];
  let topLevel: string[] = [];
  try {
    topLevel = await fs.readdir(BENCH_DIR);
  } catch {
    return out;
  }
  for (const name of topLevel) {
    const abs = path.join(BENCH_DIR, name);
    let stat;
    try {
      stat = await fs.stat(abs);
    } catch {
      continue;
    }
    if (!stat.isDirectory()) continue;
    if (name.startsWith("_archive")) {
      // Recurse one level for archived runs
      try {
        const sub = await fs.readdir(abs);
        for (const s of sub) {
          const subAbs = path.join(abs, s);
          const subStat = await fs.stat(subAbs);
          if (!subStat.isDirectory()) continue;
          const m = await findMetricsFile(subAbs);
          if (m) {
            out.push({ id: `${name}/${s}`, absPath: subAbs, isArchive: true });
          }
        }
      } catch {
        /* skip */
      }
    } else if (name.startsWith("grid_")) {
      const m = await findMetricsFile(abs);
      if (m) out.push({ id: name, absPath: abs, isArchive: false });
    }
  }
  return out;
}

/** Build a RunSummary for a single discovered run. Returns null if the metrics file is unreadable. */
async function buildSummary(
  id: string,
  absPath: string,
  isArchive: boolean,
  manifest: ManifestData,
): Promise<RunSummary | null> {
  const metricsFile = await findMetricsFile(absPath);
  if (!metricsFile) return null;
  const m = await readMetrics(metricsFile);
  if (!m) return null;
  const log = await findStdoutLog(absPath);
  const wall = log ? await parseWallSecondsFromLog(log) : null;
  const total = m.n_total ?? m.runs.length;
  const fit = m.n_fit_success ?? m.runs.filter((r) => r.fit_success).length;
  const mtime = await dirMtime(absPath);
  const experiment = deriveExperiment(id, isArchive, manifest);
  return {
    id,
    display_name: deriveDisplayName(id.split("/").pop() ?? id),
    depth: m.depth,
    target_fn: m.target_fn,
    total_tuples: total,
    fit_success_total: fit,
    fit_success_pct: total > 0 ? (100 * fit) / total : 0,
    wall_seconds: wall,
    is_archive: isArchive,
    is_baseline: experiment === BASELINE_GROUP,
    experiment,
    experiment_description: manifest.descriptions[experiment],
    mtime,
  };
}

/** Public: list all discovered runs. */
export async function listRunSummaries(): Promise<RunSummary[]> {
  const [dirs, manifest] = await Promise.all([listRunDirs(), loadManifest()]);
  const summaries: RunSummary[] = [];
  for (const d of dirs) {
    const s = await buildSummary(d.id, d.absPath, d.isArchive, manifest);
    if (s) summaries.push(s);
  }
  // Within-experiment ordering: depth ascending for baseline + archive (so the
  // d2 → d6 progression is obvious), mtime descending for everything else (so
  // the most recently launched ablation surfaces at the top of its group).
  return summaries.sort((a, b) => {
    if (a.experiment !== b.experiment) {
      // Group ordering happens in the UI layer (experiment-aware grouping
      // in RunList). For this flat list, leave experiments adjacent so the
      // grouping is cheap.
      return a.experiment.localeCompare(b.experiment);
    }
    if (a.experiment === BASELINE_GROUP || a.experiment === ARCHIVE_GROUP) {
      if (a.depth !== b.depth) return a.depth - b.depth;
      return a.id.localeCompare(b.id);
    }
    return b.mtime - a.mtime;
  });
}

/** Public: load a single run's full detail by id. */
export async function loadRunDetail(id: string): Promise<RunDetail | null> {
  const isArchive = id.startsWith(ARCHIVE_SUBDIR + "/");
  const absPath = isArchive
    ? path.join(BENCH_DIR, id)
    : path.join(BENCH_DIR, id);
  const metricsFile = await findMetricsFile(absPath);
  if (!metricsFile) return null;
  const m = await readMetrics(metricsFile);
  if (!m) return null;
  const log = await findStdoutLog(absPath);
  const wall = log ? await parseWallSecondsFromLog(log) : null;
  const lastSeg = id.split("/").pop() ?? id;

  // Per-strategy aggregation
  const per_strategy: Record<string, { fit: number; total: number }> = {};
  for (const r of m.runs) {
    const s = (per_strategy[r.strategy] ??= { fit: 0, total: 0 });
    s.total += 1;
    if (r.fit_success) s.fit += 1;
  }

  return {
    ...m,
    id,
    display_name: deriveDisplayName(lastSeg),
    is_archive: isArchive,
    is_baseline: !isArchive && isBaselineId(id),
    wall_seconds: wall,
    per_strategy,
  };
}

/** Public: read active run JSON if present, else null. */
export async function readActiveRun(): Promise<ActiveRun | null> {
  try {
    const text = await fs.readFile(ACTIVE_FILE, "utf8");
    return JSON.parse(text) as ActiveRun;
  } catch {
    return null;
  }
}

/** Public for tests/diagnostics: BENCH_DIR resolution. */
export function getBenchDir(): string {
  return BENCH_DIR;
}
