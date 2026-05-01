/**
 * Single source of truth for the docs route. Reads bench_reports/docs/
 * once at module load to derive:
 *   - DOC_SLUGS: Set of valid slugs (used by both the link transformer
 *     in mdx-components.tsx and the dynamic route's generateStaticParams)
 *   - DOC_ENTRIES: ordered list of {slug, title, description} parsed
 *     from bench_reports/docs/INDEX.md, used by the sidebar.
 *
 * The filesystem read happens once, at build time during SSG. There is
 * no runtime FS cost on rendered pages.
 */
import fs from "node:fs";
import path from "node:path";

const DOCS_DIR = path.resolve(process.cwd(), "..", "bench_reports", "docs");

// Strict filename allowlist: NN_lowercase_with_underscores.md or INDEX.md.
// Anything else in the directory is ignored (drafts, scratch files, etc.).
const SLUG_REGEX = /^(\d{2}_[a-z0-9_]+|INDEX)\.md$/;

function listSlugsFromDir(): string[] {
  let names: string[];
  try {
    names = fs.readdirSync(DOCS_DIR);
  } catch {
    return [];
  }
  return names
    .filter((n) => SLUG_REGEX.test(n))
    .map((n) => n.replace(/\.md$/, ""))
    .sort();
}

export const DOC_SLUGS: ReadonlySet<string> = new Set(listSlugsFromDir());

export interface DocEntry {
  /** Filename slug without `.md`, e.g. `00_overview` or `INDEX`. */
  slug: string;
  /** Display title for the sidebar. */
  title: string;
  /** Optional short description from the INDEX table. */
  description?: string;
  /** Two-digit ordinal if filename starts with one, otherwise null. */
  ordinal: number | null;
}

/**
 * Parse INDEX.md's `## Documents` table into an ordered list of entries.
 * Defensive: rows that don't match the expected table shape are skipped
 * rather than crashing the build.
 */
function parseIndexTable(): DocEntry[] {
  const indexPath = path.join(DOCS_DIR, "INDEX.md");
  let text: string;
  try {
    text = fs.readFileSync(indexPath, "utf8");
  } catch {
    return [];
  }
  const entries: DocEntry[] = [];
  // Match the markdown row shape: | NN | [Title](slug.md) | description |
  const rowRegex = /^\|\s*(\d{2})\s*\|\s*\[([^\]]+)\]\(([^)]+\.md)\)\s*\|\s*([^|]*)\s*\|/;
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(rowRegex);
    if (!m) continue;
    const [, ord, title, href, desc] = m;
    const slug = href.replace(/\.md$/, "");
    if (!DOC_SLUGS.has(slug)) continue; // ignore stale rows referring to missing files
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

// Hard-floor: any slug present in the directory but missing from INDEX.md
// still gets a sidebar entry, with a placeholder title derived from the slug.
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

// INDEX entry always sits at the top of the sidebar.
const indexEntry: DocEntry | null = DOC_SLUGS.has("INDEX")
  ? { slug: "INDEX", title: "Index", ordinal: null }
  : null;

export const DOC_ENTRIES: readonly DocEntry[] = (
  indexEntry ? [indexEntry] : []
).concat([...indexed, ...fallbacks].sort((a, b) => {
  // ordinals first (ascending); slug-only entries fall to the end
  if (a.ordinal != null && b.ordinal != null) return a.ordinal - b.ordinal;
  if (a.ordinal != null) return -1;
  if (b.ordinal != null) return 1;
  return a.slug.localeCompare(b.slug);
}));

/** Slugs as plain strings, ordered for SSG (used by generateStaticParams). */
export function listSlugsForStaticParams(): string[] {
  return DOC_ENTRIES.map((e) => e.slug);
}
