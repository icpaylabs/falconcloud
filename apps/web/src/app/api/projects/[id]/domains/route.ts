import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { and, desc, domains, eq, getDb, projectCanisters, projects } from "@falconcloud/db";
import { generateId, getOperatorSettings } from "@/lib/server";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { db } = getDb();
    const list = db
      .select()
      .from(domains)
      .where(eq(domains.projectId, id))
      .orderBy(desc(domains.createdAt))
      .all();

    return NextResponse.json({ ok: true, domains: list });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = (await req.json()) as { hostname?: string };
    const hostname = body.hostname
      ?.trim()
      .toLowerCase()
      .replace(/^https?:\/\//, "")
      .replace(/\/.*$/, "");

    if (!hostname || !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(hostname)) {
      return NextResponse.json(
        { ok: false, error: "Provide a valid domain hostname (e.g. app.example.com)" },
        { status: 400 }
      );
    }

    const { db } = getDb();
    const project = db.select().from(projects).where(eq(projects.id, id)).get();
    if (!project) {
      return NextResponse.json(
        { ok: false, error: "Project not found" },
        { status: 404 }
      );
    }

    const record = {
      id: generateId("dom"),
      projectId: id,
      hostname,
      verificationToken: `fc-icp-${crypto.randomBytes(12).toString("hex")}`,
      sslStatus: "pending",
      createdAt: new Date(),
      verifiedAt: null,
    };

    db.insert(domains).values(record).run();

    return NextResponse.json({ ok: true, domain: record }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = (await req.json()) as {
      domainId?: string;
      action?: "sync_well_known" | "check_dns" | "validate" | "register" | "status";
      sslStatus?: string;
    };
    if (!body.domainId) {
      return NextResponse.json(
        { ok: false, error: "domainId is required" },
        { status: 400 }
      );
    }

    const { db } = getDb();
    const targetDomain = db
      .select()
      .from(domains)
      .where(and(eq(domains.projectId, id), eq(domains.id, body.domainId)))
      .get();

    if (!targetDomain) {
      return NextResponse.json(
        { ok: false, error: "Domain not found" },
        { status: 404 }
      );
    }

    const projectCanister = db
      .select()
      .from(projectCanisters)
      .where(eq(projectCanisters.projectId, id))
      .get();
    const allDomains = db
      .select()
      .from(domains)
      .where(eq(domains.projectId, id))
      .all();

    if (body.action) {
      const op = getOperatorSettings();
      const runnerUrl = op.runner_url.replace(/\/$/, "");
      const runnerRes = await fetch(`${runnerUrl}/domains/manage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: body.action,
          hostname: targetDomain.hostname,
          canisterId: projectCanister?.canisterId,
          domains: allDomains.map((d) => d.hostname),
          network: projectCanister?.network ?? "mainnet",
        }),
      });
      const runnerData = (await runnerRes.json()) as {
        ok?: boolean;
        alreadyRegistered?: boolean;
        error?: string;
        allReady?: boolean;
        checks?: Record<string, unknown>;
        boundaryResponse?: {
          status?: string;
          message?: string;
          data?: {
            validation_status?: string;
            registration_status?: string;
          };
        };
      };

      let nextStatus = targetDomain.sslStatus;
      let nextVerifiedAt = targetDomain.verifiedAt;
      if (
        (body.action === "register" && runnerData.alreadyRegistered) ||
        runnerData.boundaryResponse?.data?.registration_status === "registered"
      ) {
        nextStatus = "active";
        nextVerifiedAt = new Date();
      } else if (body.action === "register" && runnerData.ok) {
        nextStatus = "issuing";
      }

      if (nextStatus !== targetDomain.sslStatus) {
        db.update(domains)
          .set({ sslStatus: nextStatus, verifiedAt: nextVerifiedAt })
          .where(and(eq(domains.projectId, id), eq(domains.id, body.domainId)))
          .run();
      }

      const updated = db
        .select()
        .from(domains)
        .where(eq(domains.id, body.domainId))
        .get();

      return NextResponse.json(
        { ...runnerData, domain: updated },
        { status: runnerRes.ok ? 200 : runnerRes.status }
      );
    }

    const nextStatus = body.sslStatus ?? "active";
    db.update(domains)
      .set({
        sslStatus: nextStatus,
        verifiedAt: nextStatus === "active" ? new Date() : null,
      })
      .where(and(eq(domains.projectId, id), eq(domains.id, body.domainId)))
      .run();

    const updated = db
      .select()
      .from(domains)
      .where(eq(domains.id, body.domainId))
      .get();

    return NextResponse.json({ ok: true, domain: updated });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const url = new URL(req.url);
    const domainId = url.searchParams.get("domainId");
    if (!domainId) {
      return NextResponse.json(
        { ok: false, error: "domainId query param is required" },
        { status: 400 }
      );
    }

    const { db } = getDb();
    db.delete(domains)
      .where(and(eq(domains.projectId, id), eq(domains.id, domainId)))
      .run();

    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
