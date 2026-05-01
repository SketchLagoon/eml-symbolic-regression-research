/**
 * Path-aware resolver for markdown link hrefs.
 *
 * Given the current source file's directory inside `bench_reports/` and a
 * link href, returns a tagged result describing how the link should be
 * rendered: internal (next/link to /docs/...), GitHub link to one of the
 * two remotes, or passed through unchanged.
 *
 * Branch-name assumption: GitHub URLs assume `master`. Update the constants
 * below if either remote ever renames its default branch.
 */

export const RESEARCH_REPO_BASE =
  "https://github.com/SketchLagoon/eml-symbolic-regression-research/blob/master";
export const SR_REPO_BASE =
  "https://github.com/SketchLagoon/SymbolicRegressionPackage/blob/master";

export type ResolvedLink =
  | { kind: "internal"; href: string }
  | { kind: "external"; href: string }
  | { kind: "github-research"; href: string }
  | { kind: "github-sr"; href: string }
  | { kind: "passthrough"; href: string };

/**
 * Resolve a relative path. `from` is the directory the link is written
 * from (relative to bench_reports/, e.g. "docs" or
 * "experiments/ablation_01_active_bypass_lam5"). `to` is the link href
 * (e.g. "../../docs/05_failure_modes.md" or "OUTCOME.md").
 *
 * Returns the resolved path relative to bench_reports/. May start with
 * "../" if the resolved path escapes bench_reports/ (e.g. "../"-prefixed
 * paths point at the sibling SymbolicRegressionPackage repo).
 */
function resolveRelative(from: string, to: string): string {
  const fromParts = from.split("/").filter(Boolean);
  const toParts = to.split("/");
  let escapedAbove = 0;

  for (const part of toParts) {
    if (part === "..") {
      if (fromParts.length > 0) fromParts.pop();
      else escapedAbove += 1;
    } else if (part === "." || part === "") {
      // skip
    } else {
      fromParts.push(part);
    }
  }

  const prefix = "../".repeat(escapedAbove);
  return prefix + fromParts.join("/");
}

const KNOWN_DOC_SLUGS = (slugs: ReadonlySet<string>): ((path: string) => boolean) =>
  (path: string) => {
    if (path.startsWith("docs/") && path.endsWith(".md")) {
      const slug = path.slice("docs/".length, -3);
      return slugs.has(slug);
    }
    return false;
  };

const KNOWN_EXPERIMENT_FILES = (paths: ReadonlySet<string>) =>
  (path: string) => paths.has(path);

interface ResolverConfig {
  docSlugs: ReadonlySet<string>;
  experimentFilePaths: ReadonlySet<string>;
}

export function makeLinkResolver(config: ResolverConfig) {
  const isKnownDoc = KNOWN_DOC_SLUGS(config.docSlugs);
  const isKnownExperimentFile = KNOWN_EXPERIMENT_FILES(config.experimentFilePaths);

  return function resolveLink(sourceDir: string, href: string): ResolvedLink {
    if (!href) return { kind: "passthrough", href: "" };

    // External URLs / mailto / in-page anchors → passthrough (or external).
    if (/^https?:/.test(href)) return { kind: "external", href };
    if (/^(mailto:|#)/.test(href)) return { kind: "passthrough", href };

    // Strip and re-attach any anchor/query suffix so resolution works on
    // the path part only.
    const hashSplit = href.indexOf("#");
    const querySplit = href.indexOf("?");
    const splitAt = [hashSplit, querySplit].filter((i) => i >= 0).sort()[0] ?? -1;
    const pathPart = splitAt >= 0 ? href.slice(0, splitAt) : href;
    const suffix = splitAt >= 0 ? href.slice(splitAt) : "";

    const resolved = resolveRelative(sourceDir, pathPart);

    // Sibling SymbolicRegressionPackage repo — resolved path starts with
    // "../SymbolicRegressionPackage/" (one level above bench_reports).
    if (resolved.startsWith("../SymbolicRegressionPackage/")) {
      const inside = resolved.slice("../SymbolicRegressionPackage/".length);
      return {
        kind: "github-sr",
        href: `${SR_REPO_BASE}/${inside}${suffix}`,
      };
    }

    // Anything else escaping bench_reports/ — treat as broken-ish, leave
    // alone. Could happen if a doc references something genuinely out of
    // both repos.
    if (resolved.startsWith("../")) {
      return { kind: "passthrough", href };
    }

    // Internal markdown link: cross-doc within bench_reports/docs/ or
    // bench_reports/experiments/<exp>/<file>.
    if (resolved.endsWith(".md")) {
      if (isKnownDoc(resolved)) {
        // Strip leading "docs/" because top-level docs URLs omit it.
        const noExt = resolved.replace(/\.md$/, "");
        const urlPath = noExt.startsWith("docs/")
          ? noExt.slice("docs/".length)
          : noExt;
        return { kind: "internal", href: `/docs/${urlPath}${suffix}` };
      }
      if (isKnownExperimentFile(resolved)) {
        const noExt = resolved.replace(/\.md$/, "");
        return { kind: "internal", href: `/docs/${noExt}${suffix}` };
      }
      // Unknown md path — fall through to GitHub link.
    }

    // Non-md or unknown md file inside bench_reports/ → research repo.
    return {
      kind: "github-research",
      href: `${RESEARCH_REPO_BASE}/bench_reports/${resolved}${suffix}`,
    };
  };
}
