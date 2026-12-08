import { NextResponse } from "next/server";
import {
  deployments,
  desc,
  eq,
  getDb,
  paymentIntents,
  projects,
} from "@falconcloud/db";

export async function GET() {
  try {
    const { db } = getDb();
    const rows = db
      .select({
        deployment: deployments,
        project: projects,
      })
      .from(deployments)
      .innerJoin(projects, eq(deployments.projectId, projects.id))
      .orderBy(desc(deployments.createdAt))
      .limit(25)
      .all();

    const list = rows.map(({ deployment, project }) => {
      const paymentIntent =
        db
          .select()
          .from(paymentIntents)
          .where(eq(paymentIntents.deploymentId, deployment.id))
          .get() ?? null;

      return {
        ...deployment,
        projectName: project.name,
        projectSlug: project.slug,
        framework: project.framework,
        repoUrl: project.repoUrl,
        paymentIntent,
      };
    });

    return NextResponse.json({ ok: true, deployments: list });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
