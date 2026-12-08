-- FalconCloud Phase 1 3NF SQLite Schema (8 Tables)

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
