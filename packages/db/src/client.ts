import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import Database from "better-sqlite3";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import * as schema from "./schema.js";
import { isEncryptionKeyConfigured } from "./crypto.js";

const INITIAL_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  repo_url TEXT NOT NULL,
  branch TEXT NOT NULL DEFAULT 'main',
  root_dir TEXT NOT NULL DEFAULT '.',
  framework TEXT NOT NULL DEFAULT 'unknown',
  package_manager TEXT NOT NULL DEFAULT 'npm',
  install_cmd TEXT NOT NULL DEFAULT 'npm install',
  build_cmd TEXT NOT NULL DEFAULT 'npm run build',
  output_dir TEXT NOT NULL DEFAULT 'dist',
  deploy_target TEXT NOT NULL DEFAULT 'frontend',
  backend_dir TEXT NOT NULL DEFAULT 'backend',
  backend_canister_name TEXT NOT NULL DEFAULT 'app',
  backend_entry_file TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_projects_slug ON projects(slug);

CREATE TABLE IF NOT EXISTS project_canisters (
  id TEXT PRIMARY KEY NOT NULL,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  canister_id TEXT NOT NULL,
  canister_type TEXT NOT NULL DEFAULT 'asset',
  network TEXT NOT NULL DEFAULT 'ic',
  cycles_balance TEXT NOT NULL DEFAULT '0',
  last_checked_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_project_canisters_project ON project_canisters(project_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_project_canisters_canister_network ON project_canisters(canister_id, network);

CREATE TABLE IF NOT EXISTS env_vars (
  id TEXT PRIMARY KEY NOT NULL,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  value_encrypted TEXT NOT NULL,
  is_public_prefix INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_env_vars_project_key ON env_vars(project_id, key);
CREATE INDEX IF NOT EXISTS idx_env_vars_project ON env_vars(project_id);

CREATE TABLE IF NOT EXISTS deployments (
  id TEXT PRIMARY KEY NOT NULL,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  commit_sha TEXT,
  branch TEXT NOT NULL DEFAULT 'main',
  status TEXT NOT NULL DEFAULT 'queued',
  asset_count INTEGER NOT NULL DEFAULT 0,
  total_bytes INTEGER NOT NULL DEFAULT 0,
  manifest_hash TEXT,
  duration_ms INTEGER,
  live_url TEXT,
  error_summary TEXT,
  created_at INTEGER NOT NULL,
  completed_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_deployments_project ON deployments(project_id);
CREATE INDEX IF NOT EXISTS idx_deployments_status ON deployments(status);

CREATE TABLE IF NOT EXISTS deployment_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
  deployment_id TEXT NOT NULL REFERENCES deployments(id) ON DELETE CASCADE,
  seq INTEGER NOT NULL,
  phase TEXT NOT NULL,
  level TEXT NOT NULL DEFAULT 'info',
  message TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_deployment_logs_deployment_seq ON deployment_logs(deployment_id, seq);

CREATE TABLE IF NOT EXISTS payment_intents (
  id TEXT PRIMARY KEY NOT NULL,
  deployment_id TEXT NOT NULL UNIQUE REFERENCES deployments(id) ON DELETE CASCADE,
  subaccount_hex TEXT NOT NULL UNIQUE,
  account_id_hex TEXT NOT NULL UNIQUE,
  expected_e8s TEXT NOT NULL,
  paid_e8s TEXT NOT NULL DEFAULT '0',
  cycles_quoted TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'awaiting_payment',
  expires_at INTEGER NOT NULL,
  paid_at INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_payment_intents_deployment ON payment_intents(deployment_id);
CREATE INDEX IF NOT EXISTS idx_payment_intents_status ON payment_intents(status);

CREATE TABLE IF NOT EXISTS domains (
  id TEXT PRIMARY KEY NOT NULL,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  hostname TEXT NOT NULL UNIQUE,
  verification_token TEXT NOT NULL,
  ssl_status TEXT NOT NULL DEFAULT 'pending',
  created_at INTEGER NOT NULL,
  verified_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_domains_project ON domains(project_id);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT NOT NULL,
  is_secret INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);
`;

export type FalconDb = BetterSQLite3Database<typeof schema>;

export interface DbContext {
  db: FalconDb;
  sqlite: Database.Database;
  dbPath: string;
}

function detectDefaultOperatorPrincipal(): string {
  if (process.env.OPERATOR_PRINCIPAL && process.env.OPERATOR_PRINCIPAL.trim()) {
    return process.env.OPERATOR_PRINCIPAL.trim();
  }
  for (const [cmd, args] of [
    ["icp", ["identity", "principal"]],
    ["dfx", ["identity", "get-principal"]],
  ] as const) {
    try {
      const out = execFileSync(cmd, [...args], {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
        timeout: 3000,
      }).trim();
      if (out && out !== "2vxsx-fae" && /^[a-z0-9-]+$/.test(out)) {
        return out;
      }
    } catch {
      // CLI not installed
    }
  }
  return "2vxsx-fae";
}

const DEFAULT_SETTINGS: Array<{ key: string; value: string; isSecret: number }> = [
  {
    key: "ledger_canister_id",
    value: process.env.ICP_LEDGER_CANISTER_ID ?? "ryjl3-tyaaa-aaaaa-aaaba-cai",
    isSecret: 0,
  },
  {
    key: "ic_host",
    value: process.env.IC_HOST ?? "https://icp-api.io",
    isSecret: 0,
  },
  {
    key: "icp_per_tcycles_rate",
    value: process.env.ICP_PER_TCYCLES_RATE ?? "0.20",
    isSecret: 0,
  },
  {
    key: "base_deploy_fee_e8s",
    value: process.env.BASE_DEPLOY_FEE_E8S ?? "25000000",
    isSecret: 0,
  },
  {
    key: "runner_url",
    value: process.env.RUNNER_URL ?? "http://127.0.0.1:4001",
    isSecret: 0,
  },
  {
    key: "operator_principal",
    value: detectDefaultOperatorPrincipal(),
    isSecret: 0,
  },
  {
    key: "encryption_key_status",
    value: isEncryptionKeyConfigured() ? "configured" : "dev_fallback",
    isSecret: 0,
  },
];

export function resolveDatabasePath(): string {
  const envUrl = process.env.DATABASE_URL;
  if (envUrl && envUrl.trim().length > 0) {
    const cleaned = envUrl.replace(/^file:/, "");
    return path.isAbsolute(cleaned)
      ? cleaned
      : path.resolve(process.cwd(), cleaned);
  }
  return path.resolve(process.cwd(), "data", "falconcloud.db");
}

export function initializeDatabase(sqlite: Database.Database): void {
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  sqlite.exec(INITIAL_SCHEMA_SQL);

  // Safe idempotent column migrations for existing SQLite databases
  const projectCols = sqlite
    .prepare(`PRAGMA table_info(projects)`)
    .all() as Array<{ name: string }>;
  const existingColNames = new Set(projectCols.map((c) => c.name));
  const missingProjectCols: Array<[string, string]> = [
    ["deploy_target", "TEXT NOT NULL DEFAULT 'frontend'"],
    ["backend_dir", "TEXT NOT NULL DEFAULT 'backend'"],
    ["backend_canister_name", "TEXT NOT NULL DEFAULT 'app'"],
    ["backend_entry_file", "TEXT"],
  ];
  for (const [col, def] of missingProjectCols) {
    if (!existingColNames.has(col)) {
      sqlite.exec(`ALTER TABLE projects ADD COLUMN ${col} ${def}`);
    }
  }

  const now = Date.now();
  const insertSetting = sqlite.prepare(
    `INSERT OR IGNORE INTO settings (key, value, is_secret, updated_at) VALUES (?, ?, ?, ?)`
  );
  const updateEncStatus = sqlite.prepare(
    `UPDATE settings SET value = ?, updated_at = ? WHERE key = 'encryption_key_status'`
  );

  const seed = sqlite.transaction(() => {
    for (const item of DEFAULT_SETTINGS) {
      insertSetting.run(item.key, item.value, item.isSecret, now);
    }
    updateEncStatus.run(
      isEncryptionKeyConfigured() ? "configured" : "dev_fallback",
      now
    );
  });
  seed();
}

const globalForDb = globalThis as unknown as {
  __falconcloudDb?: DbContext;
};

export function getDb(customPath?: string): DbContext {
  if (!customPath && globalForDb.__falconcloudDb) {
    return globalForDb.__falconcloudDb;
  }

  const dbPath = customPath ?? resolveDatabasePath();
  if (dbPath !== ":memory:") {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const sqlite = new Database(dbPath);
  initializeDatabase(sqlite);
  const db = drizzle(sqlite, { schema });
  const ctx: DbContext = { db, sqlite, dbPath };

  if (!customPath) {
    globalForDb.__falconcloudDb = ctx;
  }
  return ctx;
}
