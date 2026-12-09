import { NextResponse } from "next/server";
import { fetchLiveIcpCyclesRate } from "@falconcloud/icp-deployer";
import { getOperatorSettings } from "@/lib/server";

let cachedRate: {
  tcyclesPerIcp: number;
  icpPerTcycles: number;
  xdrPermyriadPerIcp: string;
  source: string;
  expiresAt: number;
} | null = null;

const RATE_TTL_MS = 60_000;

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const force = url.searchParams.get("refresh") === "1";

    if (!force && cachedRate && Date.now() < cachedRate.expiresAt) {
      return NextResponse.json({
        ok: true,
        tcyclesPerIcp: cachedRate.tcyclesPerIcp,
        icpPerTcycles: cachedRate.icpPerTcycles,
        xdrPermyriadPerIcp: cachedRate.xdrPermyriadPerIcp,
        source: cachedRate.source,
      });
    }

    const op = getOperatorSettings();
    const rate = await fetchLiveIcpCyclesRate({ host: op.ic_host });

    cachedRate = {
      tcyclesPerIcp: rate.tcyclesPerIcp,
      icpPerTcycles: rate.icpPerTcycles,
      xdrPermyriadPerIcp: rate.xdrPermyriadPerIcp.toString(),
      source: rate.source,
      expiresAt: Date.now() + RATE_TTL_MS,
    };

    return NextResponse.json({
      ok: true,
      tcyclesPerIcp: cachedRate.tcyclesPerIcp,
      icpPerTcycles: cachedRate.icpPerTcycles,
      xdrPermyriadPerIcp: cachedRate.xdrPermyriadPerIcp,
      source: cachedRate.source,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 502 });
  }
}
