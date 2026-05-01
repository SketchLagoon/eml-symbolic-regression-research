/**
 * Docs sub-layout. Renders inside the global layout from
 * dashboard/src/app/layout.tsx (which provides the EML Campaign header,
 * theme, fonts, etc.) and adds a left-rail sidebar plus a content
 * column for the MDX article.
 */
import { DOC_ENTRIES, EXPERIMENT_GROUPS } from "@/lib/docs";
import { DocsSidebar } from "@/components/docs-sidebar";

export default function DocsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="grid grid-cols-[240px_1fr] gap-8">
      <aside className="border-r border-border pr-4 sticky top-4 self-start max-h-[calc(100vh-2rem)] overflow-y-auto">
        <DocsSidebar
          topLevel={DOC_ENTRIES}
          experiments={EXPERIMENT_GROUPS}
        />
      </aside>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
