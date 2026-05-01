/**
 * Global MDX component overrides for the docs route.
 *
 * Required by @next/mdx when using the App Router.
 *
 * The `<a>` override (DocsAnchor) needs to know the source markdown
 * file's location to resolve relative hrefs correctly. Each call site
 * in app/docs/[[...slug]]/page.tsx passes a `sourceDir`-bound version
 * via the MDX `components` prop. The default exported here assumes
 * sourceDir = "docs" (top-level docs case) and serves as a fallback
 * for any rendering path that doesn't override.
 */
import type { MDXComponents } from "mdx/types";
import Link from "next/link";
import type { ReactNode } from "react";
import { DOC_SLUGS, EXPERIMENT_FILE_PATHS } from "@/lib/docs";
import { makeLinkResolver } from "@/lib/link-resolver";

const resolveLink = makeLinkResolver({
  docSlugs: DOC_SLUGS,
  experimentFilePaths: EXPERIMENT_FILE_PATHS,
});

interface DocsAnchorProps {
  href?: string;
  children?: ReactNode;
  // Spread-compatible — DocsAnchor is rendered in place of <a>, so any
  // attributes the markdown emits (className, title, etc.) come through.
  [key: string]: unknown;
}

export function makeDocsAnchor(sourceDir: string) {
  return function DocsAnchor({ href, children, ...rest }: DocsAnchorProps) {
    if (!href) return <a {...rest}>{children}</a>;

    const resolved = resolveLink(sourceDir, href);

    switch (resolved.kind) {
      case "internal":
        return (
          <Link href={resolved.href} {...rest}>
            {children}
          </Link>
        );
      case "external":
        return (
          <a href={resolved.href} target="_blank" rel="noreferrer" {...rest}>
            {children}
          </a>
        );
      case "github-research":
      case "github-sr":
        return (
          <a href={resolved.href} target="_blank" rel="noreferrer" {...rest}>
            {children}
          </a>
        );
      case "passthrough":
      default:
        return (
          <a href={resolved.href} {...rest}>
            {children}
          </a>
        );
    }
  };
}

// Default fallback: assumes the doc renders from bench_reports/docs/.
const DefaultDocsAnchor = makeDocsAnchor("docs");

const components: MDXComponents = {
  a: DefaultDocsAnchor,
};

export function useMDXComponents(): MDXComponents {
  return components;
}
