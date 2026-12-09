import { NextResponse } from "next/server";
import {
  and,
  asc,
  deploymentLogs,
  deployments,
  eq,
  getDb,
  gt,
} from "@falconcloud/db";

const TERMINAL_STATUSES = new Set(["live", "failed", "expired", "cancelled"]);

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const url = new URL(req.url);
  const afterSeqParam = Number(url.searchParams.get("afterSeq") ?? "0");
  const wantStream =
    url.searchParams.get("stream") === "1" ||
    (req.headers.get("accept") ?? "").includes("text/event-stream");

  const { db } = getDb();

  if (!wantStream) {
    const logs = db
      .select()
      .from(deploymentLogs)
      .where(
        and(
          eq(deploymentLogs.deploymentId, id),
          gt(deploymentLogs.seq, Number.isFinite(afterSeqParam) ? afterSeqParam : 0)
        )
      )
      .orderBy(asc(deploymentLogs.seq))
      .all();

    const deployment = db
      .select({ status: deployments.status })
      .from(deployments)
      .where(eq(deployments.id, id))
      .get();

    return NextResponse.json({
      ok: true,
      logs,
      status: deployment?.status ?? "unknown",
    });
  }

  const encoder = new TextEncoder();
  let lastSeq = Number.isFinite(afterSeqParam) ? afterSeqParam : 0;
  let lastStatus = "";
  let closed = false;

  const stream = new ReadableStream({
    start(controller) {
      const sendEvent = (event: string, data: unknown) => {
        if (closed) return;
        controller.enqueue(
          encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
        );
      };

      const flush = () => {
        if (closed) return;
        const rows = db
          .select()
          .from(deploymentLogs)
          .where(
            and(eq(deploymentLogs.deploymentId, id), gt(deploymentLogs.seq, lastSeq))
          )
          .orderBy(asc(deploymentLogs.seq))
          .all();

        for (const row of rows) {
          lastSeq = row.seq;
          sendEvent("log", row);
        }

        const dep = db
          .select({ status: deployments.status })
          .from(deployments)
          .where(eq(deployments.id, id))
          .get();

        if (dep) {
          if (dep.status !== lastStatus) {
            lastStatus = dep.status;
            sendEvent("status", { status: dep.status });
          }
          if (TERMINAL_STATUSES.has(dep.status) && rows.length === 0) {
            clearInterval(timer);
            closed = true;
            controller.close();
          }
        }
      };

      sendEvent("connected", { deploymentId: id });
      flush();

      const timer = setInterval(flush, 750);

      req.signal.addEventListener("abort", () => {
        clearInterval(timer);
        if (!closed) {
          closed = true;
          try {
            controller.close();
          } catch {
            // already closed
          }
        }
      });
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
