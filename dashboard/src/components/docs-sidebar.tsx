"use client";

/**
 * Sidebar navigation for the /docs route. Two sections:
 *
 *   1. Top-level docs (DOC_ENTRIES) — Index + 00 through 07
 *   2. Experiments (EXPERIMENT_GROUPS) — each as a collapsible <details>
 *      group; the group containing the current page auto-expands.
 *
 * Active-state styling uses usePathname(). Entries are computed at build
 * time on the server (see lib/docs.ts) and passed in via props.
 *
 * Collapse behavior: the `open` prop on <details> is set from the React
 * render based on pathname. The user can manually toggle a group; on
 * navigation, the newly-active group will be re-opened by React on the
 * next render. Groups not containing the current page render closed.
 */
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { DocEntry, ExperimentGroup } from "@/lib/docs";

interface SidebarProps {
  topLevel: readonly DocEntry[];
  experiments: readonly ExperimentGroup[];
}

export function DocsSidebar({ topLevel, experiments }: SidebarProps) {
  const pathname = usePathname();

  const itemClass = (active: boolean) =>
    "block px-3 py-1.5 rounded-md transition-colors " +
    (active
      ? "bg-accent text-accent-foreground font-medium"
      : "text-muted-foreground hover:text-foreground hover:bg-accent/50");

  return (
    <nav aria-label="Docs sidebar" className="text-sm">
      {/* ── Top-level docs ─────────────────────────────────────── */}
      <div className="px-3 pb-2 text-xs uppercase tracking-wider text-muted-foreground font-mono">
        Docs
      </div>
      <ul className="flex flex-col gap-px">
        {topLevel.map((entry) => {
          const href =
            entry.slug === "INDEX" ? "/docs" : `/docs/${entry.slug}`;
          const active = pathname === href;
          return (
            <li key={entry.slug}>
              <Link href={href} className={itemClass(active)}>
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

      {/* ── Experiments ────────────────────────────────────────── */}
      {experiments.length > 0 && (
        <>
          <div className="mt-6 px-3 pb-2 text-xs uppercase tracking-wider text-muted-foreground font-mono">
            Experiments
          </div>
          <ul className="flex flex-col gap-0.5">
            {experiments.map((group) => {
              const groupPrefix = `/docs/experiments/${group.name}`;
              const containsActive = pathname?.startsWith(groupPrefix) ?? false;
              return (
                <li key={group.name}>
                  <details open={containsActive} className="group">
                    <summary
                      className={
                        "list-none flex items-start gap-1.5 px-3 py-1 rounded-md " +
                        "cursor-pointer select-none " +
                        "text-xs font-semibold leading-tight " +
                        "text-foreground/85 hover:text-foreground hover:bg-accent/50 " +
                        "transition-colors"
                      }
                    >
                      {/* Custom chevron (rotates when <details> is open). */}
                      <span
                        aria-hidden="true"
                        className="mt-px inline-block transition-transform duration-150 group-open:rotate-90 text-muted-foreground"
                      >
                        ▸
                      </span>
                      <span className="flex-1">{group.title}</span>
                    </summary>
                    <ul className="flex flex-col gap-px mt-0.5 pl-5">
                      {group.files.map((file) => {
                        const href = `${groupPrefix}/${file.name}`;
                        const active = pathname === href;
                        return (
                          <li key={file.name}>
                            <Link
                              href={href}
                              className={itemClass(active) + " text-xs"}
                            >
                              {file.label}
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  </details>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </nav>
  );
}
