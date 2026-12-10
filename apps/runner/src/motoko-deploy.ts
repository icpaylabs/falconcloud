import fs from "node:fs";
import path from "node:path";
import { runProcess } from "./process.js";

export interface MotokoCompileResult {
  wasmPath: string;
  didPath: string | null;
  canisterName: string;
}

export async function compileMotokoBackend(opts: {
  repoDir: string;
  canisterName: string;
  entryFile: string | null;
  hasFalconYaml: boolean;
  hasIcpYaml: boolean;
  hasMopsToml: boolean;
  onLine?: (line: string, isErr: boolean) => void;
}): Promise<MotokoCompileResult> {
  const { repoDir, canisterName, entryFile, hasFalconYaml, hasIcpYaml, hasMopsToml, onLine } = opts;

  if (hasFalconYaml) {
    onLine?.("Running Motoko code audit (falcon a:c:m)...", false);
    const auditRes = await runProcess("falcon", ["a:c:m"], { cwd: repoDir, onLine });
    if (auditRes.code !== 0) {
      throw new Error(
        `Motoko code audit failed (falcon a:c:m): ${auditRes.stderr.trim() || auditRes.stdout.trim()}`
      );
    }

    onLine?.("Running Motoko unit tests & compiler check (falcon b:test --local)...", false);
    const testRes = await runProcess("falcon", ["b:test", "--local"], { cwd: repoDir, onLine });
    if (testRes.code !== 0) {
      throw new Error(
        `Motoko tests/compile failed (falcon b:test --local): ${testRes.stderr.trim() || testRes.stdout.trim()}`
      );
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

  if (hasIcpYaml) {
    onLine?.(`Compiling Motoko backend via icp build ${canisterName}...`, false);
    const res = await runProcess("icp", ["build", canisterName], {
      cwd: repoDir,
      onLine,
    });
    if (res.code === 0) {
      const wasm = findBuiltWasm(repoDir, canisterName);
      if (wasm) return wasm;
    }
  }

  if (hasMopsToml) {
    onLine?.("Resolving Motoko dependencies via mops install...", false);
    await runProcess("mops", ["install"], { cwd: repoDir, onLine });
  }

  if (entryFile) {
    const absEntry = path.resolve(repoDir, entryFile);
    if (fs.existsSync(absEntry)) {
      const outDir = path.join(repoDir, ".falconcloud-build");
      fs.mkdirSync(outDir, { recursive: true });
      const wasmPath = path.join(outDir, `${canisterName}.wasm`);
      const didPath = path.join(outDir, `${canisterName}.did`);
      onLine?.(`Compiling ${entryFile} with moc...`, false);
      const mocRes = await runProcess(
        "moc",
        [absEntry, "-o", wasmPath, "--idl"],
        { cwd: repoDir, onLine }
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
      ["canister", "create", "--cycles", "1.25t", ...netArgs],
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
  onLine?.(`Installing Motoko WASM (${mode}) to ${canisterId}...`, false);
  const installRes = await runProcess(
    "icp",
    ["canister", "install", canisterId, "--wasm", wasmPath, "--mode", mode, ...netArgs],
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
  const candidates = [
    path.join(repoDir, ".icp", "cache", "artifacts", canisterName, `${canisterName}.wasm`),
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
