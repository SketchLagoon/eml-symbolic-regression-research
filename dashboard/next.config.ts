import type { NextConfig } from "next";
import createMDX from "@next/mdx";
import path from "node:path";

const nextConfig: NextConfig = {
  // Allow .md and .mdx files to act as routes / be importable as components.
  pageExtensions: ["js", "jsx", "ts", "tsx", "md", "mdx"],
  // Expand Turbopack's root upward so it can bundle bench_reports/docs/*.md
  // (which lives one level up from the dashboard project). The @docs/*
  // tsconfig alias points there; without this option Turbopack refuses to
  // resolve modules outside the project root.
  turbopack: {
    root: path.resolve(process.cwd(), ".."),
  },
};

const withMDX = createMDX({
  // By default @next/mdx only handles .mdx; campaign docs are .md.
  extension: /\.(md|mdx)$/,
});

export default withMDX(nextConfig);
