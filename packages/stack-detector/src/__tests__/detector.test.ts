import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  detectMotokoBackend,
  detectStack,
  parseEnvText,
  scanEnvVariables,
} from "../index.js";

const tempDirs: string[] = [];

function createTempProject(files: Record<string, string>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "falconcloud-detect-"));
  tempDirs.push(dir);
  for (const [relPath, content] of Object.entries(files)) {
    const full = path.join(dir, relPath);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content, "utf8");
  }
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe("detectStack", () => {
  it("detects Next.js with static export enabled and pnpm lockfile", () => {
    const dir = createTempProject({
      "package.json": JSON.stringify({
        name: "my-next-app",
        engines: { node: ">=20" },
        scripts: { build: "next build" },
        dependencies: { next: "15.2.0", react: "19.0.0" },
      }),
      "pnpm-lock.yaml": "lockfileVersion: '9.0'\n",
      "next.config.ts": `export default { output: "export" };\n`,
    });

    const result = detectStack(dir);
    expect(result.framework).toBe("nextjs");
    expect(result.packageManager).toBe("pnpm");
    expect(result.nodeVersion).toBe(">=20");
    expect(result.outputDir).toBe("out");
    expect(result.hasNextStaticExport).toBe(true);
    expect(result.isStaticCompatible).toBe(true);
    expect(result.warnings).toHaveLength(0);
  });

  it("flags Next.js missing output: export, API routes, and use server actions", () => {
    const dir = createTempProject({
      "package.json": JSON.stringify({
        name: "ssr-next-app",
        scripts: { build: "next build" },
        dependencies: { next: "15.2.0" },
      }),
      "package-lock.json": "{}",
      "next.config.mjs": `export default { reactStrictMode: true };\n`,
      "src/app/api/hello/route.ts": `export async function GET() { return Response.json({ ok: true }); }\n`,
      "src/app/actions.ts": `"use server";\nexport async function save() {}\n`,
    });

    const result = detectStack(dir);
    expect(result.framework).toBe("nextjs");
    expect(result.packageManager).toBe("npm");
    expect(result.hasNextStaticExport).toBe(false);
    expect(result.hasApiRoutes).toBe(true);
    expect(result.hasServerActions).toBe(true);
    expect(result.isStaticCompatible).toBe(false);
    expect(result.warnings.map((w) => w.code)).toContain("NEXT_MISSING_STATIC_EXPORT");
    expect(result.warnings.map((w) => w.code)).toContain("NEXT_API_ROUTES_DETECTED");
    expect(result.warnings.map((w) => w.code)).toContain("NEXT_SERVER_ACTIONS_DETECTED");
  });

  it("detects Vite with yarn lockfile", () => {
    const dir = createTempProject({
      "package.json": JSON.stringify({
        name: "vite-app",
        scripts: { build: "vite build" },
        devDependencies: { vite: "^6.0.0" },
      }),
      "yarn.lock": "# yarn lockfile v1\n",
    });

    const result = detectStack(dir);
    expect(result.framework).toBe("vite");
    expect(result.packageManager).toBe("yarn");
    expect(result.outputDir).toBe("dist");
    expect(result.isStaticCompatible).toBe(true);
  });

  it("detects Astro with bun lockfile", () => {
    const dir = createTempProject({
      "package.json": JSON.stringify({
        name: "astro-blog",
        scripts: { build: "astro build" },
        dependencies: { astro: "^5.0.0" },
      }),
      "bun.lock": "",
    });

    const result = detectStack(dir);
    expect(result.framework).toBe("astro");
    expect(result.packageManager).toBe("bun");
    expect(result.outputDir).toBe("dist");
    expect(result.isStaticCompatible).toBe(true);
  });

  it("detects plain Static HTML without package.json", () => {
    const dir = createTempProject({
      "index.html": "<!doctype html><html><body>Hello ICP</body></html>",
    });

    const result = detectStack(dir);
    expect(result.framework).toBe("static");
    expect(result.packageManager).toBe("none");
    expect(result.outputDir).toBe(".");
    expect(result.isStaticCompatible).toBe(true);
  });

  it("detects Vite and Next.js from config files (vite.config.ts / next.config.ts)", () => {
    const viteDir = createTempProject({
      "package.json": JSON.stringify({ name: "vite-config-only", scripts: { build: "vite build" } }),
      "vite.config.ts": "export default {};\n",
    });
    const viteResult = detectStack(viteDir);
    expect(viteResult.framework).toBe("vite");
    expect(viteResult.outputDir).toBe("dist");

    const nextDir = createTempProject({
      "package.json": JSON.stringify({ name: "next-config-only", scripts: { build: "next build" } }),
      "next.config.ts": `export default { output: "export" };\n`,
    });
    const nextResult = detectStack(nextDir);
    expect(nextResult.framework).toBe("nextjs");
    expect(nextResult.outputDir).toBe("out");
    expect(nextResult.hasNextStaticExport).toBe(true);
  });

  it("detects Motoko backend via dfx.json and backend/src/main.mo", () => {
    const dfxDir = createTempProject({
      "dfx.json": JSON.stringify({
        canisters: {
          backend: { type: "motoko", main: "backend/src/main.mo" },
        },
      }),
      "mops.toml": "[dependencies]\ncore = \"2.0.0\"\n",
      "backend/src/main.mo": "actor Main {};\n",
    });
    const dfxRes = detectMotokoBackend(dfxDir);
    expect(dfxRes).toEqual({
      detected: true,
      backendDir: "backend",
      entryFile: "backend/src/main.mo",
      hasIcpYaml: false,
      hasFalconYaml: false,
      hasDfxJson: true,
      hasMopsToml: true,
      canisterName: "backend",
    });

    const moOnlyDir = createTempProject({
      "backend/src/main.mo": "actor Main {};\n",
    });
    const moRes = detectMotokoBackend(moOnlyDir);
    expect(moRes?.detected).toBe(true);
    expect(moRes?.backendDir).toBe("backend");
    expect(moRes?.entryFile).toBe("backend/src/main.mo");
  });
});

describe("envScanner", () => {
  it("parses raw .env text and flags critical public secret leaks and server-only secrets", () => {
    const parsed = parseEnvText(`
      # App config
      NEXT_PUBLIC_APP_URL="https://example.com"
      NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY=eyJhbGciOiJIUzI1NiJ9.secret
      STRIPE_SECRET_KEY=sk_live_1234567890abcdef12345678
      DATABASE_URL=postgres://user:pass@host/db
    `);

    expect(parsed).toHaveLength(4);

    const scan = scanEnvVariables(parsed);
    expect(scan.hasCriticalLeaks).toBe(true);

    const critical = scan.findings.filter((f) => f.severity === "critical");
    expect(critical.map((c) => c.key)).toEqual(["NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY"]);

    const warnings = scan.findings.filter((f) => f.severity === "warning");
    expect(warnings.map((w) => w.key)).toContain("STRIPE_SECRET_KEY");
    expect(warnings.map((w) => w.key)).toContain("DATABASE_URL");
  });
});
