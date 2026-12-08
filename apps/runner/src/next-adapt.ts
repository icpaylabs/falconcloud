import fs from "node:fs";
import path from "node:path";

export function autoAdaptNextForStaticExport(projectDir: string): string[] {
  const actions: string[] = [];
  const candidates = [
    "next.config.ts",
    "next.config.mjs",
    "next.config.js",
    "next.config.cjs",
  ];

  let foundConfig: string | null = null;
  for (const name of candidates) {
    if (fs.existsSync(path.join(projectDir, name))) {
      foundConfig = name;
      break;
    }
  }

  if (!foundConfig) {
    fs.writeFileSync(
      path.join(projectDir, "next.config.mjs"),
      `export default { output: "export", trailingSlash: true, images: { unoptimized: true } };\n`,
      "utf8"
    );
    actions.push('Created next.config.mjs with output: "export", trailingSlash: true & images.unoptimized: true');
  } else {
    const configPath = path.join(projectDir, foundConfig);
    const content = fs.readFileSync(configPath, "utf8");
    const hasExport = /output\s*:\s*["'`]export["'`]/.test(content);
    if (!hasExport) {
      const ext = path.extname(foundConfig);
      const origName = `_falcon_orig_next.config${ext}`;
      fs.renameSync(configPath, path.join(projectDir, origName));

      if (ext === ".cjs" || (ext === ".js" && content.includes("module.exports"))) {
        fs.writeFileSync(
          configPath,
          `const orig = require("./${origName}");
const base = orig && orig.default ? orig.default : orig;
const wrap = (cfg) => {
  const { rewrites: _rw, redirects: _rd, headers: _hd, ...rest } = cfg || {};
  const exp = rest.experimental ? { ...rest.experimental, inlineCss: false } : undefined;
  return {
    ...rest,
    ...(exp ? { experimental: exp } : {}),
    output: "export",
    trailingSlash: true,
    images: { ...(rest.images || {}), unoptimized: true },
  };
};
module.exports = typeof base === "function"
  ? async (...args) => wrap(await base(...args))
  : wrap(base);
`,
          "utf8"
        );
      } else {
        const importSpecifier = ext === ".ts" ? "./_falcon_orig_next.config" : `./${origName}`;
        fs.writeFileSync(
          configPath,
          `// @ts-nocheck
import orig from "${importSpecifier}";
const rawOrig = orig;
const wrap = (cfg) => {
  const { rewrites: _rw, redirects: _rd, headers: _hd, ...rest } = cfg || {};
  const exp = rest.experimental ? { ...rest.experimental, inlineCss: false } : undefined;
  return {
    ...rest,
    ...(exp ? { experimental: exp } : {}),
    output: "export",
    trailingSlash: true,
    images: { ...(rest.images || {}), unoptimized: true },
  };
};
const exported = typeof rawOrig === "function"
  ? async (...args) => wrap(await rawOrig(...args))
  : wrap(rawOrig);
export default exported;
`,
          "utf8"
        );
      }
      actions.push(`Auto-injected output: "export", trailingSlash: true, images.unoptimized & disabled inlineCss into ${foundConfig}`);
    }
  }

  const apiDirs = [
    path.join(projectDir, "app", "api"),
    path.join(projectDir, "src", "app", "api"),
    path.join(projectDir, "pages", "api"),
    path.join(projectDir, "src", "pages", "api"),
  ];
  for (const apiDir of apiDirs) {
    if (fs.existsSync(apiDir)) {
      const rel = path.relative(projectDir, apiDir);
      fs.rmSync(apiDir, { recursive: true, force: true });
      actions.push(`Excluded server-only ${rel}/ in ephemeral sandbox for static ICP export`);
    }
  }

  const appRoots = [
    path.join(projectDir, "app"),
    path.join(projectDir, "src", "app"),
  ].filter((d) => fs.existsSync(d));

  function walkAppDir(dir: string, dynamicParams: string[]): void {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        const nextParams = [...dynamicParams];
        const dynMatch = entry.name.match(/^\[(?:\.\.\.)?([^\]]+)\]$/);
        if (dynMatch) nextParams.push(dynMatch[1]);
        walkAppDir(fullPath, nextParams);
      } else if (entry.isFile() && /\.(tsx|ts|jsx|js)$/.test(entry.name)) {
        let content = fs.readFileSync(fullPath, "utf8");
        let modified = false;

        if (/export\s+const\s+dynamic\s*=\s*["']force-dynamic["']/.test(content)) {
          content = content.replace(
            /export\s+const\s+dynamic\s*=\s*["']force-dynamic["']/g,
            'export const dynamic = "force-static"'
          );
          modified = true;
          actions.push(`Converted force-dynamic -> force-static in ${path.relative(projectDir, fullPath)}`);
        }

        const isMetadataOrRouteFile =
          /^(robots|sitemap|manifest|opengraph-image|twitter-image|icon|apple-icon|route)\.(tsx|ts|jsx|js)$/.test(
            entry.name
          );
        if (isMetadataOrRouteFile && !/export\s+const\s+(dynamic|revalidate)\s*=/.test(content)) {
          content = `${content}\nexport const dynamic = "force-static";\n`;
          modified = true;
          actions.push(`Added export const dynamic = "force-static" to ${path.relative(projectDir, fullPath)}`);
        }

        if (modified) fs.writeFileSync(fullPath, content, "utf8");

        const isPageFile = /^page\.(tsx|ts|jsx|js)$/.test(entry.name);
        if (isPageFile && dynamicParams.length > 0 && !/generateStaticParams/.test(content)) {
          const isClient = /^\s*["']use client["']/.test(content);
          const rel = path.relative(projectDir, fullPath);
          const placeholderObj = Object.fromEntries(dynamicParams.map((p) => [p, "_"]));
          if (isClient) {
            const clientFile = `_falcon_client_page${path.extname(entry.name)}`;
            fs.renameSync(fullPath, path.join(dir, clientFile));
            fs.writeFileSync(
              fullPath,
              `import ClientPage from "./_falcon_client_page";
export function generateStaticParams() {
  return [${JSON.stringify(placeholderObj)}];
}
export default function Page() {
  return <ClientPage />;
}
`,
              "utf8"
            );
            actions.push(`Wrapped client dynamic route ${rel} with generateStaticParams()`);
          } else {
            fs.writeFileSync(
              fullPath,
              `${content}\nexport async function generateStaticParams() { return [${JSON.stringify(placeholderObj)}]; }\n`,
              "utf8"
            );
            actions.push(`Injected generateStaticParams() into dynamic route ${rel}`);
          }
        }
      }
    }
  }

  for (const appRoot of appRoots) walkAppDir(appRoot, []);
  return actions;
}
