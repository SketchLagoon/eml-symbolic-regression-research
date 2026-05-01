import { NextResponse } from "next/server";
import { listRunSummaries } from "@/lib/filesystem";

// Avoid caching since the bench_reports/ filesystem is mutable.
export const dynamic = "force-dynamic";

export async function GET() {
  const runs = await listRunSummaries();
  return NextResponse.json(runs);
}
