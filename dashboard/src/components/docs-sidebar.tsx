"use client";

/**
 * Sidebar navigation for the /docs route. Reads the ordered DOC_ENTRIES
 * list (built from bench_reports/docs/INDEX.md by lib/docs.ts) and
 * renders one link per entry, highlighting the current page via
 * usePathname().
 *
 * The component itself is a client component only because it needs the
 * pathname for active-state styling. The entries are computed at build
 * time on the server and passed in via props.
 */
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { DocEntry } from "@/lib/docs";

export function DocsSidebar({ entries }: { entries: readonly DocEntry[] }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Docs sidebar" className="text-sm">
      <div className="px-3 pb-3 text-xs uppercase tracking-wider text-muted-foreground font-mono">
        Docs
      </div>
      <ul className="flex flex-col gap-px">
        {entries.map((entry) => {
          const href =
            entry.slug === "INDEX" ? "/docs" : `/docs/${entry.slug}`;
          const active = pathname === href;
          return (
            <li key={entry.slug}>
              <Link
                href={href}
                className={
                  "block px-3 py-1.5 rounded-md transition-colors " +
                  (active
                    ? "bg-accent text-accent-foreground font-medium"
                    : "text-muted-foreground hover:text-foreground hover:bg-accent/50")
                }
              >
                {entry.ordinal != null && (
                  <span className="font-mono text-xs mr-2 opacity-60">
                    {String(entry.ordinal).padStart(2, "0")}
                  </span>
                )}
                {entry.title}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
