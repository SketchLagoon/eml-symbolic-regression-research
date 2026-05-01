/**
 * Global MDX component overrides for the docs route.
 *
 * Required by @next/mdx when using the App Router (file convention).
 * The most important override here is <a> → DocsAnchor, which rewrites
 * markdown link hrefs at render time so that the same source markdown
 * can render correctly both on GitHub (raw view) and inside this app.
 *
 * Branch-name assumption: GitHub URLs below assume `master`. If either
 * remote ever renames its default branch (to `main`, etc.), update the
 * REPO_BASE constants below — both in lockstep.
 */
import type { MDXComponents } from "mdx/types";
import Link from "next/link";
import type { ReactNode } from "react";
import { DOC_SLUGS } from "@/lib/docs";

const RESEARCH_REPO_BASE =
  "https://github.com/SketchLagoon/eml-symbolic-regression-research/blob/master";
const SR_REPO_BASE =
  "https://github.com/SketchLagoon/SymbolicRegressionPackage/blob/master";

interface DocsAnchorProps {
  href?: string;
  children?: ReactNode;
}

function DocsAnchor({ href, children, ...rest }: DocsAnchorProps) {
  if (!href) {
    return <a {...rest}>{children}</a>;
  }

  // External / mailto / in-page anchor — passthrough.
  if (/^(https?:|mailto:|#)/.test(href)) {
    return (
      <a href={href} target={href.startsWith("http") ? "_blank" : undefined} rel={href.startsWith("http") ? "noreferrer" : undefined} {...rest}>
        {children}
      </a>
    );
  }

  // Cross-doc link: handles only simple `slug.md` or `slug.md#anchor`.
  // Subdirectory paths (e.g. `subdir/slug.md`) are not handled — fine for
  // the current flat docs/ structure; revisit if docs/ grows nested folders.
  const crossDoc = href.match(/^([A-Za-z0-9_]+)\.md(#.*)?$/);
  if (crossDoc && DOC_SLUGS.has(crossDoc[1])) {
    const target = `/docs/${crossDoc[1]}${crossDoc[2] ?? ""}`;
    return (
      <Link href={target} {...rest}>
        {children}
      </Link>
    );
  }

  // Out-of-tree to sibling SymbolicRegressionPackage repo.
  // Match `../../SymbolicRegressionPackage/...` (the one extra `..` came
  // from the docs/ subdirectory inside bench_reports/).
  if (href.startsWith("../../SymbolicRegressionPackage/")) {
    const remote = `${SR_REPO_BASE}/${href.slice("../../SymbolicRegressionPackage/".length)}`;
    return (
      <a href={remote} target="_blank" rel="noreferrer" {...rest}>
        {children}
      </a>
    );
  }

  // Out-of-tree within the research repo: `../tools/foo.py`,
  // `../infrastructure/bar.py`, `../experiments/...`, `../grid_*/`, etc.
  // Resolve relative to bench_reports/docs/ → bench_reports/<rest>.
  if (href.startsWith("../")) {
    const remote = `${RESEARCH_REPO_BASE}/bench_reports/${href.slice(3)}`;
    return (
      <a href={remote} target="_blank" rel="noreferrer" {...rest}>
        {children}
      </a>
    );
  }

  // Fallback: pass through unchanged.
  // Note: this branch does NOT specifically handle `./relative` or other
  // non-`../` relative paths; if those start appearing in the docs, add a
  // case for them.
  return (
    <a href={href} {...rest}>
      {children}
    </a>
  );
}

const components: MDXComponents = {
  a: DocsAnchor,
};

export function useMDXComponents(): MDXComponents {
  return components;
}
