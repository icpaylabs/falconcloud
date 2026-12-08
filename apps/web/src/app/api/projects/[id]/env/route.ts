import { NextResponse } from "next/server";
import {
  and,
  decryptSecret,
  encryptSecret,
  envVars,
  eq,
  getDb,
  maskSecret,
  projects,
} from "@falconcloud/db";
import {
  isPublicEnvKey,
  parseEnvText,
  scanEnvVariables,
  type EnvEntry,
} from "@falconcloud/stack-detector";
import { generateId } from "@/lib/server";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { db } = getDb();
    const project = db.select().from(projects).where(eq(projects.id, id)).get();
    if (!project) {
      return NextResponse.json(
        { ok: false, error: "Project not found" },
        { status: 404 }
      );
    }

    const rows = db
      .select()
      .from(envVars)
      .where(eq(envVars.projectId, id))
      .all();

    const decrypted: EnvEntry[] = [];
    const maskedRows = rows.map((row) => {
      let plain = "";
      try {
        plain = decryptSecret(row.valueEncrypted);
      } catch {
        plain = "";
      }
      decrypted.push({ key: row.key, value: plain });
      return {
        id: row.id,
        key: row.key,
        maskedValue: maskSecret(plain),
        isPublicPrefix: row.isPublicPrefix,
        updatedAt: row.updatedAt,
      };
    });

    const scan = scanEnvVariables(decrypted);

    return NextResponse.json({
      ok: true,
      envVars: maskedRows,
      findings: scan.findings,
      hasCriticalLeaks: scan.hasCriticalLeaks,
    });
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
    const body = (await req.json()) as {
      rawEnv?: string;
      entries?: EnvEntry[];
      replaceAll?: boolean;
    };

    const { db } = getDb();
    const project = db.select().from(projects).where(eq(projects.id, id)).get();
    if (!project) {
      return NextResponse.json(
        { ok: false, error: "Project not found" },
        { status: 404 }
      );
    }

    const parsed: EnvEntry[] = [
      ...(body.rawEnv ? parseEnvText(body.rawEnv) : []),
      ...(body.entries ?? []).filter((e) => e.key && e.key.trim().length > 0),
    ];

    if (body.replaceAll) {
      db.delete(envVars).where(eq(envVars.projectId, id)).run();
    }

    const now = new Date();
    for (const entry of parsed) {
      const key = entry.key.trim();
      const encrypted = encryptSecret(entry.value ?? "");
      const isPublic = isPublicEnvKey(key);

      const existing = db
        .select()
        .from(envVars)
        .where(and(eq(envVars.projectId, id), eq(envVars.key, key)))
        .get();

      if (existing) {
        db.update(envVars)
          .set({
            valueEncrypted: encrypted,
            isPublicPrefix: isPublic,
            updatedAt: now,
          })
          .where(eq(envVars.id, existing.id))
          .run();
      } else {
        db.insert(envVars)
          .values({
            id: generateId("env"),
            projectId: id,
            key,
            valueEncrypted: encrypted,
            isPublicPrefix: isPublic,
            updatedAt: now,
          })
          .run();
      }
    }

    // Re-read and scan
    const allRows = db
      .select()
      .from(envVars)
      .where(eq(envVars.projectId, id))
      .all();

    const decrypted = allRows.map((row) => ({
      key: row.key,
      value: decryptSecret(row.valueEncrypted),
    }));
    const scan = scanEnvVariables(decrypted);

    return NextResponse.json({
      ok: true,
      savedCount: parsed.length,
      envVars: allRows.map((r, idx) => ({
        id: r.id,
        key: r.key,
        maskedValue: maskSecret(decrypted[idx].value),
        isPublicPrefix: r.isPublicPrefix,
        updatedAt: r.updatedAt,
      })),
      findings: scan.findings,
      hasCriticalLeaks: scan.hasCriticalLeaks,
    });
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
    const key = url.searchParams.get("key");
    const envId = url.searchParams.get("envId");

    if (!key && !envId) {
      return NextResponse.json(
        { ok: false, error: "Provide ?key= or ?envId= to delete" },
        { status: 400 }
      );
    }

    const { db } = getDb();
    if (envId) {
      db.delete(envVars)
        .where(and(eq(envVars.projectId, id), eq(envVars.id, envId)))
        .run();
    } else if (key) {
      db.delete(envVars)
        .where(and(eq(envVars.projectId, id), eq(envVars.key, key)))
        .run();
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
