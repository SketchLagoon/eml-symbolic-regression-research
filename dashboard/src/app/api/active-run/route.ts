import { NextResponse } from "next/server";
import { readActiveRun } from "@/lib/filesystem";
import type { ActiveRunResponse } from "@/lib/types";

export const dynamic = "force-dynamic";

const STALE_THRESHOLD_MS = 30_000;

export async function GET() {
  const active = await readActiveRun();
  let isStale = false;
  if (active) {
    const last = new Date(active.last_updated).getTime();
    if (Number.isFinite(last)) {
      isStale = Date.now() - last > STALE_THRESHOLD_MS;
    }
  }
  const payload: ActiveRunResponse = { active, is_stale: isStale };
  return NextResponse.json(payload);
}
