import fs from "node:fs";
import path from "node:path";

export interface IcAssetRule {
  match: string;
  headers?: Record<string, string>;
  ignore?: boolean;
  allow_raw_access?: boolean;
}

interface VercelJson {
  headers?: Array<{
    source: string;
    headers: Array<{ key: string; value: string }>;
  }>;
  rewrites?: Array<{ source: string; destination: string }>;
}

function toGlobPattern(source: string): string {
  const cleaned = source.replace(/^\/+/, "");
  if (!cleaned || cleaned === "(.*)" || cleaned === ":path*") return "**/*";
  return cleaned.replace(/:\w+\*/g, "**/*").replace(/:\w+/g, "*");
}

export function translatePlatformConfigsToIcAssets(
  projectDir: string,
  repoDir: string
): IcAssetRule[] {
  const rules: IcAssetRule[] = [];
  const searchDirs = projectDir === repoDir ? [projectDir] : [projectDir, repoDir];

  for (const dir of searchDirs) {
    const vercelPath = path.join(dir, "vercel.json");
    if (fs.existsSync(vercelPath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(vercelPath, "utf8")) as VercelJson;
        for (const entry of parsed.headers ?? []) {
          const headerMap: Record<string, string> = {};
          for (const h of entry.headers ?? []) {
            if (h.key && h.value) headerMap[h.key] = h.value;
          }
          if (Object.keys(headerMap).length > 0) {
            rules.push({
              match: toGlobPattern(entry.source),
              headers: headerMap,
            });
          }
        }
      } catch {
        // ignore invalid vercel.json
      }
    }

    const netlifyPath = path.join(dir, "netlify.toml");
    if (fs.existsSync(netlifyPath)) {
      try {
        const toml = fs.readFileSync(netlifyPath, "utf8");
        const headerBlocks = toml.split(/\[\[headers\]\]/).slice(1);
        for (const block of headerBlocks) {
          const forMatch = block.match(/for\s*=\s*["']([^"']+)["']/);
          if (!forMatch) continue;
          const headerMap: Record<string, string> = {};
          const kvMatches = block.matchAll(/^\s*([A-Za-z0-9-]+)\s*=\s*["']([^"']+)["']/gm);
          for (const m of kvMatches) {
            if (m[1] !== "for") headerMap[m[1]] = m[2];
          }
          if (Object.keys(headerMap).length > 0) {
            rules.push({
              match: toGlobPattern(forMatch[1]),
              headers: headerMap,
            });
          }
        }
      } catch {
        // ignore invalid netlify.toml
      }
    }
  }

  return rules;
}

export function applyTranslatedIcAssets(
  artifactDir: string,
  projectDir: string,
  repoDir: string
): number {
  const translated = translatePlatformConfigsToIcAssets(projectDir, repoDir);
  if (translated.length === 0) return 0;

  const icAssetsPath = path.join(artifactDir, ".ic-assets.json5");
  let existing: IcAssetRule[] = [];
  if (fs.existsSync(icAssetsPath)) {
    try {
      const raw = fs.readFileSync(icAssetsPath, "utf8");
      const parsed = JSON.parse(raw) as IcAssetRule[];
      if (Array.isArray(parsed)) existing = parsed;
    } catch {
      existing = [];
    }
  }

  const merged = [...existing, ...translated];
  fs.writeFileSync(icAssetsPath, `${JSON.stringify(merged, null, 2)}\n`, "utf8");
  return translated.length;
}
