import {
  sqliteTable,
  text,
  integer,
  uniqueIndex,
  index,
} from "drizzle-orm/sqlite-core";

export const DEPLOYMENT_STATUSES = [
  "queued",
  "cloning",
  "installing",
  "building",
  "awaiting_payment",
  "verifying_payment",
  "provisioning_canister",
  "uploading_assets",
  "committing",
  "live",
  "failed",
  "expired",
  "cancelled",
] as const;

export type DeploymentStatus = (typeof DEPLOYMENT_STATUSES)[number];

export const PAYMENT_INTENT_STATUSES = [
  "awaiting_payment",
  "verifying",
  "paid",
  "expired",
] as const;

export type PaymentIntentStatus = (typeof PAYMENT_INTENT_STATUSES)[number];

export const DEPLOY_TARGETS = ["fullstack", "frontend", "backend"] as const;
export type DeployTarget = (typeof DEPLOY_TARGETS)[number];

export const projects = sqliteTable(
  "projects",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    slug: text("slug").notNull().unique(),
    repoUrl: text("repo_url").notNull(),
    branch: text("branch").notNull().default("main"),
    rootDir: text("root_dir").notNull().default("."),
    deployTarget: text("deploy_target")
      .$type<DeployTarget>()
      .notNull()
      .default("frontend"),
    framework: text("framework").notNull().default("unknown"),
    packageManager: text("package_manager").notNull().default("npm"),
    installCmd: text("install_cmd").notNull().default("npm install"),
    buildCmd: text("build_cmd").notNull().default("npm run build"),
    outputDir: text("output_dir").notNull().default("dist"),
    backendDir: text("backend_dir").notNull().default("backend"),
    backendCanisterName: text("backend_canister_name").notNull().default("app"),
    backendEntryFile: text("backend_entry_file"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [index("idx_projects_slug").on(table.slug)]
);

export const projectCanisters = sqliteTable(
  "project_canisters",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    canisterId: text("canister_id").notNull(),
    canisterType: text("canister_type").notNull().default("asset"),
    network: text("network").notNull().default("ic"),
    cyclesBalance: text("cycles_balance").notNull().default("0"),
    lastCheckedAt: integer("last_checked_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("idx_project_canisters_project").on(table.projectId),
    uniqueIndex("uq_project_canisters_canister_network").on(
      table.canisterId,
      table.network
    ),
  ]
);

export const envVars = sqliteTable(
  "env_vars",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    valueEncrypted: text("value_encrypted").notNull(),
    isPublicPrefix: integer("is_public_prefix", { mode: "boolean" })
      .notNull()
      .default(false),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    uniqueIndex("uq_env_vars_project_key").on(table.projectId, table.key),
    index("idx_env_vars_project").on(table.projectId),
  ]
);

export const deployments = sqliteTable(
  "deployments",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    commitSha: text("commit_sha"),
    branch: text("branch").notNull().default("main"),
    status: text("status").$type<DeploymentStatus>().notNull().default("queued"),
    assetCount: integer("asset_count").notNull().default(0),
    totalBytes: integer("total_bytes").notNull().default(0),
    manifestHash: text("manifest_hash"),
    durationMs: integer("duration_ms"),
    liveUrl: text("live_url"),
    errorSummary: text("error_summary"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    completedAt: integer("completed_at", { mode: "timestamp_ms" }),
  },
  (table) => [
    index("idx_deployments_project").on(table.projectId),
    index("idx_deployments_status").on(table.status),
  ]
);

export const deploymentLogs = sqliteTable(
  "deployment_logs",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    deploymentId: text("deployment_id")
      .notNull()
      .references(() => deployments.id, { onDelete: "cascade" }),
    seq: integer("seq").notNull(),
    phase: text("phase").notNull(),
    level: text("level").notNull().default("info"),
    message: text("message").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("idx_deployment_logs_deployment_seq").on(table.deploymentId, table.seq),
  ]
);

export const paymentIntents = sqliteTable(
  "payment_intents",
  {
    id: text("id").primaryKey(),
    deploymentId: text("deployment_id")
      .notNull()
      .unique()
      .references(() => deployments.id, { onDelete: "cascade" }),
    subaccountHex: text("subaccount_hex").notNull().unique(),
    accountIdHex: text("account_id_hex").notNull().unique(),
    expectedE8s: text("expected_e8s").notNull(),
    paidE8s: text("paid_e8s").notNull().default("0"),
    cyclesQuoted: text("cycles_quoted").notNull(),
    status: text("status")
      .$type<PaymentIntentStatus>()
      .notNull()
      .default("awaiting_payment"),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    paidAt: integer("paid_at", { mode: "timestamp_ms" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("idx_payment_intents_deployment").on(table.deploymentId),
    index("idx_payment_intents_status").on(table.status),
  ]
);

export const domains = sqliteTable(
  "domains",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    hostname: text("hostname").notNull().unique(),
    verificationToken: text("verification_token").notNull(),
    sslStatus: text("ssl_status").notNull().default("pending"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    verifiedAt: integer("verified_at", { mode: "timestamp_ms" }),
  },
  (table) => [index("idx_domains_project").on(table.projectId)]
);

export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  isSecret: integer("is_secret", { mode: "boolean" }).notNull().default(false),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

export type Project = typeof projects.$inferSelect;
export type NewProject = typeof projects.$inferInsert;
export type ProjectCanister = typeof projectCanisters.$inferSelect;
export type EnvVar = typeof envVars.$inferSelect;
export type Deployment = typeof deployments.$inferSelect;
export type DeploymentLog = typeof deploymentLogs.$inferSelect;
export type PaymentIntent = typeof paymentIntents.$inferSelect;
export type Domain = typeof domains.$inferSelect;
export type Setting = typeof settings.$inferSelect;
