import { ActiveRunBanner } from "@/components/ActiveRunBanner";
import { RunList } from "@/components/RunList";
import { Layers } from "lucide-react";

export default function HomePage() {
  return (
    <div className="space-y-8">
      <ActiveRunBanner />
      <div>
        <div className="flex items-center gap-3 mb-2">
          <Layers className="h-7 w-7 text-foreground shrink-0" aria-hidden="true" />
          <h1 className="text-2xl font-semibold tracking-tight">Campaign runs</h1>
        </div>
        <p className="text-sm text-muted-foreground mb-6">
          Discovered from <code>bench_reports/</code>. Click a run to inspect, or
          use Compare to diff two runs.
        </p>
        <RunList />
      </div>
    </div>
  );
}
