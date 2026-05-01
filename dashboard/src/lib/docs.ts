/**
 * Single source of truth for the docs route. Reads bench_reports/docs/
 * AND bench_reports/experiments/ once at module load to derive:
 *
 *   - DOC_SLUGS: top-level docs slugs (docs/00_overview etc.)
 *   - DOC_ENTRIES: ordered list of {slug, title, description} parsed
 *     from bench_reports/docs/INDEX.md, used by the sidebar's top section
 *   - EXPERIMENT_GROUPS: ordered list of {name, title, files: [...]} for
 *     each experiment subdirectory, used by the sidebar's experiments
 *     section
 *   - EXPERIMENT_FILE_PATHS: Set of "experiments/<exp>/<file>.md" paths,
 *     used by the link resolver to detect known cross-experiment links
 *
 * The filesystem read happens once, at build time during SSG.
 */
import fs from "node:fs";
import path from "node:path";

const BENCH_DIR = path.resolve(process.cwd(), "..", "bench_reports");
const DOCS_DIR = path.join(BENCH_DIR, "docs");
const EXPERIMENTS_DIR = path.join(BENCH_DIR, "experiments");

// Top-level docs allowlist: NN_lowercase.md or INDEX.md.
const DOC_FILE_REGEX = /^(\d{2}_[a-z0-9_]+|INDEX)\.md$/;

// Experiment file allowlist: SPEC.md, OUTCOME.md, RUNS.md, DIAGNOSTIC.md,
// CALIBRATION.md (the file types the campaign uses inside each
// experiment subdirectory).
const EXPERIMENT_FILE_REGEX = /^(SPEC|OUTCOME|RUNS|DIAGNOSTIC|CALIBRATION)\.md$/;

// =============================================================================
// Top-level docs
// =============================================================================

function listDocSlugs(): string[] {
  let names: string[];
  try {
    names = fs.readdirSync(DOCS_DIR);
  } catch {
    return [];
  }
  return names
    .filter((n) => DOC_FILE_REGEX.test(n))
    .map((n) => n.replace(/\.md$/, ""))
    .sort();
}

export const DOC_SLUGS: ReadonlySet<string> = new Set(listDocSlugs());

export interface DocEntry {
  slug: string;
  title: string;
  description?: string;
  ordinal: number | null;
}

function parseIndexTable(): DocEntry[] {
  const indexPath = path.join(DOCS_DIR, "INDEX.md");
  let text: string;
  try {
    text = fs.readFileSync(indexPath, "utf8");
  } catch {
    return [];
  }
  const entries: DocEntry[] = [];
  const rowRegex = /^\|\s*(\d{2})\s*\|\s*\[([^\]]+)\]\(([^)]+\.md)\)\s*\|\s*([^|]*)\s*\|/;
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(rowRegex);
    if (!m) continue;
    const [, ord, title, href, desc] = m;
    const slug = href.replace(/\.md$/, "");
    if (!DOC_SLUGS.has(slug)) continue;
    entries.push({
      slug,
      title: title.trim(),
      description: desc.trim() || undefined,
      ordinal: parseInt(ord, 10),
    });
  }
  return entries;
}

const indexed = parseIndexTable();
const indexedSlugs = new Set(indexed.map((e) => e.slug));
const fallbacks: DocEntry[] = [];
for (const slug of DOC_SLUGS) {
  if (slug === "INDEX") continue;
  if (indexedSlugs.has(slug)) continue;
  const m = slug.match(/^(\d{2})_(.+)$/);
  fallbacks.push({
    slug,
    title: m ? m[2].replace(/_/g, " ") : slug,
    ordinal: m ? parseInt(m[1], 10) : null,
  });
}

const indexEntry: DocEntry | null = DOC_SLUGS.has("INDEX")
  ? { slug: "INDEX", title: "Index", ordinal: null }
  : null;

export const DOC_ENTRIES: readonly DocEntry[] = (
  indexEntry ? [indexEntry] : []
).concat([...indexed, ...fallbacks].sort((a, b) => {
  if (a.ordinal != null && b.ordinal != null) return a.ordinal - b.ordinal;
  if (a.ordinal != null) return -1;
  if (b.ordinal != null) return 1;
  return a.slug.localeCompare(b.slug);
}));

// =============================================================================
// Experiments
// =============================================================================

export interface ExperimentFile {
  /** File basename without `.md`, e.g. "SPEC", "OUTCOME", "DIAGNOSTIC". */
  name: string;
  /** Display label, e.g. "Spec", "Outcome", "Diagnostic". */
  label: string;
  /**
   * Path relative to bench_reports/, e.g.
   * "experiments/ablation_01_active_bypass_lam5/SPEC".
   * (Does not include the .md extension.)
   */
  pathNoExt: string;
}

export interface ExperimentGroup {
  /** Directory name, e.g. "ablation_01_active_bypass_lam5". */
  name: string;
  /** Human-friendly title parsed from the primary file's H1. */
  title: string;
  /** Files inside the experiment dir, in canonical read order. */
  files: ExperimentFile[];
}

// Canonical read order within an experiment:
//   ablations:    SPEC → OUTCOME → RUNS
//   diagnostics:  DIAGNOSTIC → RUNS
//   calibration:  CALIBRATION
const FILE_ORDER: Record<string, number> = {
  SPEC: 1,
  OUTCOME: 2,
  DIAGNOSTIC: 2,
  CALIBRATION: 2,
  RUNS: 3,
};

function fileLabel(name: string): string {
  return name.charAt(0).toUpperCase() + name.slice(1).toLowerCase();
}

function extractH1(filePath: string): string | null {
  try {
    const text = fs.readFileSync(filePath, "utf8");
    for (const line of text.split(/\r?\n/)) {
      const m = line.match(/^#\s+(.+?)\s*$/);
      if (m) return m[1].trim();
    }
  } catch {
    // ignore
  }
  return null;
}

/** Strip suffixes like " — outcome", " — spec" etc. to get a clean group title. */
function cleanExperimentTitle(h1: string): string {
  return h1
    .replace(/\s*[—\-]\s*(outcome|spec|diagnostic|calibration|runs)\s*$/i, "")
    .trim();
}

function listExperimentGroups(): ExperimentGroup[] {
  let names: string[];
  try {
    names = fs.readdirSync(EXPERIMENTS_DIR);
  } catch {
    return [];
  }
  const groups: ExperimentGroup[] = [];
  for (const name of names.sort()) {
    const dir = path.join(EXPERIMENTS_DIR, name);
    let stat: fs.Stats;
    try {
      stat = fs.statSync(dir);
    } catch {
      continue;
    }
    if (!stat.isDirectory()) continue;

    let fileNames: string[];
    try {
      fileNames = fs.readdirSync(dir);
    } catch {
      continue;
    }

    const mdFiles = fileNames
      .filter((f) => EXPERIMENT_FILE_REGEX.test(f))
      .sort((a, b) => {
        const aOrder = FILE_ORDER[a.replace(/\.md$/, "")] ?? 99;
        const bOrder = FILE_ORDER[b.replace(/\.md$/, "")] ?? 99;
        return aOrder - bOrder;
      });

    if (mdFiles.length === 0) continue;

    // Primary file for title parsing: prefer OUTCOME > DIAGNOSTIC > CALIBRATION > SPEC > RUNS.
    const PRIMARY_PRIORITY = ["OUTCOME.md", "DIAGNOSTIC.md", "CALIBRATION.md", "SPEC.md", "RUNS.md"];
    const primary = PRIMARY_PRIORITY.find((p) => mdFiles.includes(p));
    let title = name.replace(/_/g, " ");
    if (primary) {
      const h1 = extractH1(path.join(dir, primary));
      if (h1) title = cleanExperimentTitle(h1);
    }

    const files: ExperimentFile[] = mdFiles.map((f) => {
      const base = f.replace(/\.md$/, "");
      return {
        name: base,
        label: fileLabel(base),
        pathNoExt: `experiments/${name}/${base}`,
      };
    });

    groups.push({ name, title, files });
  }
  return groups;
}

export const EXPERIMENT_GROUPS: readonly ExperimentGroup[] = listExperimentGroups();

/** Set of "experiments/<exp>/<file>.md" paths for the link resolver. */
export const EXPERIMENT_FILE_PATHS: ReadonlySet<string> = new Set(
  EXPERIMENT_GROUPS.flatMap((g) => g.files.map((f) => `${f.pathNoExt}.md`)),
);

// =============================================================================
// Static-params helpers
// =============================================================================

/** Slug arrays for generateStaticParams across both top-level docs and experiments. */
export function listStaticParams(): { slug: string[] }[] {
  const out: { slug: string[] }[] = [];
  for (const e of DOC_ENTRIES) {
    if (e.slug === "INDEX") out.push({ slug: [] });
    else out.push({ slug: [e.slug] });
  }
  for (const g of EXPERIMENT_GROUPS) {
    for (const f of g.files) {
      out.push({ slug: ["experiments", g.name, f.name] });
    }
  }
  return out;
}
