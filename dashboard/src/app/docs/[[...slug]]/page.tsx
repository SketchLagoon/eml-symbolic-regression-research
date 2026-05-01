/**
 * Catch-all docs route. Three URL shapes:
 *
 *   /docs                                          → bench_reports/docs/INDEX.md
 *   /docs/<slug>                                   → bench_reports/docs/<slug>.md
 *   /docs/experiments/<exp>/<file>                 → bench_reports/experiments/<exp>/<file>.md
 *
 * Slugs and experiment files come from lib/docs.ts which scans the
 * bench_reports/ tree at build time. Anything not enumerated returns 404.
 *
 * The dynamic import paths use the `@docs/*` and `@experiments/*` tsconfig
 * aliases. With turbopack.root expanded one level up (next.config.ts), the
 * bundler picks up files outside the dashboard project root.
 */
import { notFound } from "next/navigation";
import {
  DOC_SLUGS,
  EXPERIMENT_FILE_PATHS,
  listStaticParams,
} from "@/lib/docs";
import { makeDocsAnchor } from "@/mdx-components";

interface Params {
  slug?: string[];
}

interface PageProps {
  params: Promise<Params>;
}

export function generateStaticParams() {
  return listStaticParams();
}

export const dynamicParams = false;

export default async function DocPage({ params }: PageProps) {
  const { slug } = await params;
  const segments = slug ?? [];

  // ── Top-level doc: /docs or /docs/<slug>
  if (segments.length <= 1) {
    const docSlug = segments[0] ?? "INDEX";
    if (!DOC_SLUGS.has(docSlug)) notFound();

    const { default: Doc } = await import(`@docs/${docSlug}.md`);
    const components = { a: makeDocsAnchor("docs") };

    return (
      <article className="docs-prose max-w-none">
        <Doc components={components} />
      </article>
    );
  }

  // ── Experiment file: /docs/experiments/<exp>/<file>
  if (segments[0] === "experiments" && segments.length === 3) {
    const expName = segments[1];
    const fileName = segments[2];
    const fullPath = `experiments/${expName}/${fileName}.md`;
    if (!EXPERIMENT_FILE_PATHS.has(fullPath)) notFound();

    const { default: Doc } = await import(
      `@experiments/${expName}/${fileName}.md`
    );
    const components = { a: makeDocsAnchor(`experiments/${expName}`) };

    return (
      <article className="docs-prose max-w-none">
        <Doc components={components} />
      </article>
    );
  }

  notFound();
}
