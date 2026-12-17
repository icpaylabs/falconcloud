import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { runProcess } from "./process.js";

export interface MotokoCompileResult {
  wasmPath: string;
  didPath: string | null;
  canisterName: string;
}

function resolveMocBinary(mopsDir: string): string {
  if (fs.existsSync(path.join(mopsDir, "mops.toml"))) {
    try {
      const mopsMoc = execFileSync("mops", ["toolchain", "bin", "moc"], {
        cwd: mopsDir,
        encoding: "utf8",
        timeout: 4000,
      }).trim();
      if (mopsMoc && fs.existsSync(mopsMoc)) return mopsMoc;
    } catch {
      // fallback to dfx cache
    }
  }
  try {
    const cacheDir = execFileSync("dfx", ["cache", "show"], {
      encoding: "utf8",
      timeout: 4000,
    }).trim();
    const cachedMoc = path.join(cacheDir, "moc");
    if (fs.existsSync(cachedMoc)) return cachedMoc;
  } catch {
    // fallback to PATH
  }
  return "moc";
}

function resolveMopsArgs(mopsDir: string): string[] {
  if (!fs.existsSync(path.join(mopsDir, "mops.toml"))) return [];
  try {
    const out = execFileSync("mops", ["sources"], {
      cwd: mopsDir,
      encoding: "utf8",
      timeout: 8000,
    }).trim();
    return out ? out.split(/\s+/) : [];
  } catch {
    return [];
  }
}

export async function compileMotokoBackend(opts: {
  repoDir: string;
  backendDir?: string;
  canisterName: string;
  entryFile: string | null;
  hasFalconYaml: boolean;
  hasIcpYaml: boolean;
  hasMopsToml: boolean;
  onLine?: (line: string, isErr: boolean) => void;
}): Promise<MotokoCompileResult> {
  const {
    repoDir,
    backendDir = "backend",
    canisterName,
    entryFile,
    hasFalconYaml,
    hasIcpYaml,
    hasMopsToml,
    onLine,
  } = opts;

  const mopsDir = fs.existsSync(path.join(repoDir, "mops.toml"))
    ? repoDir
    : fs.existsSync(path.join(repoDir, backendDir, "mops.toml"))
      ? path.join(repoDir, backendDir)
      : repoDir;

  if (hasMopsToml && fs.existsSync(path.join(mopsDir, "mops.toml"))) {
    onLine?.(`Resolving Motoko dependencies via mops install (${path.relative(repoDir, mopsDir) || "."})...`, false);
    await runProcess("mops", ["install"], { cwd: mopsDir, onLine });
  }

  if (hasIcpYaml) {
    onLine?.("Compiling Motoko backend via icp build...", false);
    const res = await runProcess("icp", ["build"], {
      cwd: repoDir,
      onLine,
    });
    if (res.code === 0) {
      const wasm = findBuiltWasm(repoDir, canisterName);
      if (wasm) return wasm;
    }
  }

  if (hasFalconYaml) {
    onLine?.("Running advisory Motoko audit (falcon a:c:m)...", false);
    const auditRes = await runProcess("falcon", ["a:c:m"], { cwd: repoDir, onLine });
    if (auditRes.code !== 0) {
      onLine?.("Motoko style audit reported warnings; continuing to compile...", true);
    }

    onLine?.("Compiling Motoko backend via falcon b:build...", false);
    const res = await runProcess("falcon", ["b:build", "--local"], {
      cwd: repoDir,
      onLine,
    });
    if (res.code === 0) {
      const wasm = findBuiltWasm(repoDir, canisterName);
      if (wasm) return wasm;
    }
  }

  if (fs.existsSync(path.join(repoDir, "dfx.json"))) {
    onLine?.(`Compiling Motoko backend via dfx build ${canisterName}...`, false);
    const res = await runProcess("dfx", ["build", canisterName], {
      cwd: repoDir,
      onLine,
    });
    if (res.code === 0) {
      const wasm = findBuiltWasm(repoDir, canisterName);
      if (wasm) return wasm;
    }
  }

  if (entryFile) {
    const absEntry = path.resolve(repoDir, entryFile);
    if (fs.existsSync(absEntry)) {
      const outDir = path.join(repoDir, ".falconcloud-build");
      fs.mkdirSync(outDir, { recursive: true });
      const wasmPath = path.join(outDir, `${canisterName}.wasm`);
      const didPath = path.join(outDir, `${canisterName}.did`);
      const mocBin = resolveMocBinary(mopsDir);
      const mopsArgs = resolveMopsArgs(mopsDir);
      const pkgDir = path.join(mopsDir, "pkg");
      const pkgArgs = fs.existsSync(pkgDir) ? ["--package", "pkg", pkgDir] : [];
      onLine?.(`Compiling ${entryFile} with ${path.basename(mocBin)}...`, false);
      const mocRes = await runProcess(
        mocBin,
        [absEntry, ...mopsArgs, ...pkgArgs, "-o", wasmPath, "--idl"],
        { cwd: mopsDir, onLine }
      );
      if (mocRes.code === 0 && fs.existsSync(wasmPath)) {
        return {
          wasmPath,
          didPath: fs.existsSync(didPath) ? didPath : null,
          canisterName,
        };
      }
    }
  }

  throw new Error(
    `Failed to compile Motoko backend (${canisterName}). Ensure icp.yaml or mops.toml + main.mo builds cleanly.`
  );
}

export async function deployMotokoBackendCanister(opts: {
  cwd: string;
  wasmPath: string;
  existingCanisterId?: string;
  network?: string;
  onLine?: (line: string, isErr: boolean) => void;
}): Promise<{ canisterId: string }> {
  const { cwd, wasmPath, existingCanisterId, network = "https://icp-api.io", onLine } = opts;
  const netArgs = ["-n", network, "-k", "mainnet"];

  let canisterId = existingCanisterId?.trim() || "";
  if (!canisterId) {
    onLine?.("Creating Motoko Backend Canister on ICP Mainnet...", false);
    const createRes = await runProcess(
      "icp",
      ["canister", "create", "--detached", "--cycles", "1.25t", ...netArgs],
      { cwd, onLine }
    );
    const match = createRes.stdout.match(/([a-z0-9]{5}-[a-z0-9]{5}-[a-z0-9]{5}-[a-z0-9]{5}-cai)/i);
    if (createRes.code !== 0 || !match) {
      throw new Error(
        `Backend canister creation failed: ${createRes.stderr.trim() || createRes.stdout.trim()}`
      );
    }
    canisterId = match[1];
    onLine?.(`Created Motoko Backend Canister: ${canisterId}`, false);
  }

  if (existingCanisterId) {
    onLine?.(`Taking safety snapshot before upgrading ${canisterId}...`, false);
    await runProcess(
      "icp",
      ["canister", "snapshot", "create", canisterId, ...netArgs],
      { cwd, onLine }
    );
  }

  const mode = existingCanisterId ? "upgrade" : "install";
  const persistArgs = existingCanisterId ? ["--wasm-memory-persistence", "keep"] : [];
  onLine?.(`Installing Motoko WASM (${mode}) to ${canisterId}...`, false);
  const installRes = await runProcess(
    "icp",
    ["canister", "install", canisterId, "--wasm", wasmPath, "--mode", mode, ...persistArgs, ...netArgs],
    { cwd, onLine }
  );
  if (installRes.code !== 0) {
    throw new Error(
      `Backend WASM ${mode} failed: ${installRes.stderr.trim() || installRes.stdout.trim()}`
    );
  }

  return { canisterId };
}

function findBuiltWasm(repoDir: string, canisterName: string): MotokoCompileResult | null {
  const icpArtifactsDir = path.join(repoDir, ".icp", "cache", "artifacts");
  if (fs.existsSync(icpArtifactsDir)) {
    const preferred = path.join(icpArtifactsDir, canisterName);
    if (fs.existsSync(preferred) && fs.statSync(preferred).isFile()) {
      return { wasmPath: preferred, didPath: null, canisterName };
    }
    const entries = fs.readdirSync(icpArtifactsDir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name.startsWith(".")) continue;
      const full = path.join(icpArtifactsDir, entry.name);
      if (entry.isFile()) {
        return { wasmPath: full, didPath: null, canisterName: entry.name };
      }
      if (entry.isDirectory()) {
        const nested = path.join(full, `${entry.name}.wasm`);
        if (fs.existsSync(nested)) {
          const did = nested.replace(/\.wasm$/, ".did");
          return {
            wasmPath: nested,
            didPath: fs.existsSync(did) ? did : null,
            canisterName: entry.name,
          };
        }
      }
    }
  }

  const candidates = [
    path.join(repoDir, ".dfx", "local", "canisters", canisterName, `${canisterName}.wasm`),
    path.join(repoDir, ".dfx", "ic", "canisters", canisterName, `${canisterName}.wasm`),
  ];
  for (const wasmPath of candidates) {
    if (fs.existsSync(wasmPath)) {
      const didPath = wasmPath.replace(/\.wasm$/, ".did");
      return {
        wasmPath,
        didPath: fs.existsSync(didPath) ? didPath : null,
        canisterName,
      };
    }
  }
  return null;
}
