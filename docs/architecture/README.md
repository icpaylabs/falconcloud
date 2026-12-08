# FalconCloud — System Architecture (100% TypeScript, Zero `.mo`)

FalconCloud runs as a clean, self-hostable TypeScript monorepo using **Next.js + SQLite (Drizzle ORM) + `@icp-sdk/core`** — **zero Motoko (`.mo`) code** is needed either for FalconCloud itself or for the websites it deploys.

---

## 1. High-Level Topology

```text
┌────────────────────────────────────────────────────────────────────────────┐
│ Web Dashboard & API (Next.js App Router + shadcn/ui + SQLite/Drizzle)      │
│  • / (Instant GitHub URL Deploy Wizard)  • /projects (Deployed Sites)      │
│  • /deployments/[id] (Live SSE Logs + ICP QR Payment + Auto-Continue + URL)│
│  • /api/* (Projects, .env Vault, Trigger Build, Verify ICP Ledger, Domains)│
└───────────────────────────────┬──────────────────────┬─────────────────────┘
                                │ Internal Job / SSE   │ @icp-sdk/core
                                ▼                      ▼
┌─────────────────────────────────────────┐ ┌────────────────────────────────┐
│ Build Runner (apps/runner)              │ │ Internet Computer (On-Chain)   │
│  • Isolated Docker / Local Workspace    │ │  • ICP Ledger (icrc1_balance)  │
│  • GitHub clone + Stack Auto-Detector   │ │  • Cycles Minting / Creation   │
│  • Secret-leak scanner                  │ │  • Target ICP Asset Canister   │
│  • npm/pnpm/yarn/bun build -> out/dist  │ │    (create_batch/chunk/commit) │
│  • Calls packages/icp-deployer          │ │  • Live .icp0.io / Custom SSL  │
└─────────────────────────────────────────┘ └────────────────────────────────┘
```

---

## 2. Why Zero-`.mo` TypeScript Is Ideal for Phase 1
1. **1-Command Self-Hosting:** Anyone can clone FalconCloud and run `npm run dev` or `docker compose up` with Node.js + SQLite — no `moc`, no `mops`, no local replica needed just to run the dashboard.
2. **Direct On-Chain Control via `@icp-sdk/core`:** Node.js verifies ICP Ledger `icrc1_balance_of`, creates/funds canisters, and uploads built static files (`create_batch` → `create_chunk` → `commit_batch`) directly to ICP mainnet.
3. **100% On-Chain Output:** Every website deployed by FalconCloud still lives **100% on-chain** inside an ICP Asset Canister.

---

## 3. Phase 1 3NF SQLite Schema (Drizzle ORM — 8 Clean Tables)

1. **`projects`**: `id`, `name`, `slug`, `repo_url`, `branch`, `root_dir`, `framework`, `package_manager`, `install_cmd`, `build_cmd`, `output_dir`, `created_at`, `updated_at`
2. **`project_canisters`**: `id`, `project_id` (FK), `canister_id`, `canister_type`, `network`, `cycles_balance`, `last_checked_at`
3. **`env_vars`**: `id`, `project_id` (FK), `key`, `value_encrypted`, `is_public_prefix`, `updated_at`
4. **`deployments`**: `id`, `project_id` (FK), `commit_sha`, `branch`, `status`, `asset_count`, `total_bytes`, `manifest_hash`, `duration_ms`, `live_url`, `error_summary`, `created_at`, `completed_at`
5. **`deployment_logs`**: `id`, `deployment_id` (FK), `seq`, `phase`, `level`, `message`, `created_at`
6. **`payment_intents`**: `id`, `deployment_id` (FK, unique), `subaccount_hex` (unique), `account_id_hex` (unique), `expected_e8s`, `paid_e8s`, `cycles_quoted`, `status`, `expires_at`, `paid_at`, `created_at`
7. **`domains`**: `id`, `project_id` (FK), `hostname`, `verification_token`, `ssl_status`, `created_at`, `verified_at`
8. **`settings`**: `key` (PK), `value`, `is_secret`, `updated_at` (stores `operator_identity_pem` / `ledger_canister_id`, `icp_per_tcycles_rate`, `base_deploy_fee_e8s`, `runner_url`).
