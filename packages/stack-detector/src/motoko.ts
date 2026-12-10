import fs from "node:fs";
import path from "node:path";
import type { MotokoBackendDetection } from "./types.js";

interface DfxCanisterEntry {
  type?: string;
  main?: string;
}

interface DfxJsonShape {
  canisters?: Record<string, DfxCanisterEntry>;
}

const ENTRY_CANDIDATES = [
  "backend/src/main.mo",
  "backend/main.mo",
  "src/main.mo",
  "main.mo",
] as const;

export function detectMotokoBackend(repoRootDir: string): MotokoBackendDetection | null {
  const hasIcpYaml = fs.existsSync(path.join(repoRootDir, "icp.yaml"));
  const hasFalconYaml = fs.existsSync(path.join(repoRootDir, "falcon.yaml"));
  const dfxPath = path.join(repoRootDir, "dfx.json");
  const hasDfxJson = fs.existsSync(dfxPath);

  if (hasDfxJson) {
    try {
      const dfx = JSON.parse(fs.readFileSync(dfxPath, "utf8")) as DfxJsonShape;
      for (const [name, cfg] of Object.entries(dfx.canisters ?? {})) {
        if (cfg?.type === "motoko") {
          const mainFile = cfg.main ?? null;
          const backendDir = mainFile?.includes("/") ? mainFile.split("/")[0] : ".";
          const hasMopsToml =
            fs.existsSync(path.join(repoRootDir, "mops.toml")) ||
            fs.existsSync(path.join(repoRootDir, backendDir, "mops.toml"));

          return {
            detected: true,
            backendDir,
            entryFile: mainFile,
            hasIcpYaml,
            hasFalconYaml,
            hasDfxJson: true,
            hasMopsToml,
            canisterName: name,
          };
        }
      }
    } catch {
      // ignore invalid dfx.json
    }
  }

  for (const relEntry of ENTRY_CANDIDATES) {
    if (fs.existsSync(path.join(repoRootDir, relEntry))) {
      const backendDir = relEntry.startsWith("backend/") ? "backend" : ".";
      const hasMopsToml =
        fs.existsSync(path.join(repoRootDir, "mops.toml")) ||
        fs.existsSync(path.join(repoRootDir, backendDir, "mops.toml"));

      return {
        detected: true,
        backendDir,
        entryFile: relEntry,
        hasIcpYaml,
        hasFalconYaml,
        hasDfxJson,
        hasMopsToml,
        canisterName: "backend",
      };
    }
  }

  return null;
}
