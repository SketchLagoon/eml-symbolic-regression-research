import type { NextConfig } from "next";
import createMDX from "@next/mdx";
import path from "node:path";
import { createRequire } from "node:module";

// @next/mdx's loader resolves plugin packages relative to the markdown
// file's directory by default. Because the campaign docs live outside the
// dashboard tree (../bench_reports/docs/, ../bench_reports/experiments/),
// `require.resolve('remark-gfm', { paths: [bench_reports/docs] })` fails
// — there's no node_modules at that level. Resolving the absolute path to
// remark-gfm here, from inside the dashboard, sidesteps the issue: the
// loader sees an absolute path and skips its package-name resolution.
const require = createRequire(import.meta.url);
const remarkGfmPath = require.resolve("remark-gfm");

const nextConfig: NextConfig = {
  // Allow .md and .mdx files to act as routes / be importable as components.
  pageExtensions: ["js", "jsx", "ts", "tsx", "md", "mdx"],
  // Expand Turbopack's root upward so it can bundle bench_reports/docs/*.md
  // and bench_reports/experiments/*/*.md (which live one level up from the
  // dashboard project). The @docs/* and @experiments/* tsconfig aliases
  // point there; without this option Turbopack refuses to resolve modules
  // outside the project root.
  turbopack: {
    root: path.resolve(process.cwd(), ".."),
  },
};

const withMDX = createMDX({
  // By default @next/mdx only handles .mdx; campaign docs are .md.
  extension: /\.(md|mdx)$/,
  options: {
    // GFM (GitHub-Flavored Markdown) enables tables, strikethrough,
    // task lists, and autolinks — all used in the campaign docs.
    // Plugins must be passed as string names (not imported functions)
    // because Turbopack runs loaders in Rust and cannot serialize JS
    // function references — see Next.js MDX guide "Using Plugins with
    // Turbopack."
    remarkPlugins: [remarkGfmPath],
  },
});

export default withMDX(nextConfig);
