/**
 * Catch-all docs route.
 *
 * - /docs              → renders bench_reports/docs/INDEX.md
 * - /docs/00_overview  → renders bench_reports/docs/00_overview.md
 *   (etc., one per slug discovered by lib/docs.ts)
 *
 * The dynamic import path uses the `@docs/*` tsconfig alias which Next.js
 * (both Turbopack dev and webpack build) resolves to bench_reports/docs/.
 * This keeps bench_reports/docs/ as the single source of truth — no copies
 * or symlinks inside the dashboard tree.
 */
import { notFound } from "next/navigation";
import { DOC_SLUGS, listSlugsForStaticParams } from "@/lib/docs";

interface Params {
  slug?: string[];
}

interface PageProps {
  params: Promise<Params>;
}

export function generateStaticParams() {
  // INDEX is rendered at the bare /docs path, so it gets an empty `slug`
  // array; the rest each get a single-segment slug.
  const all = listSlugsForStaticParams();
  return all.map((slug) =>
    slug === "INDEX" ? { slug: [] } : { slug: [slug] },
  );
}

// Anything not in generateStaticParams 404s rather than falling through to
// runtime resolution.
export const dynamicParams = false;

export default async function DocPage({ params }: PageProps) {
  const { slug } = await params;
  const segment = slug?.[0] ?? "INDEX";

  if (!DOC_SLUGS.has(segment)) {
    notFound();
  }

  // Static-prefix dynamic import so the bundler can analyze it. The
  // `@docs/${segment}.md` shape gives webpack/Turbopack a single chunk per
  // doc.
  const { default: Doc } = await import(`@docs/${segment}.md`);

  return (
    <article className="docs-prose max-w-none">
      <Doc />
    </article>
  );
}
