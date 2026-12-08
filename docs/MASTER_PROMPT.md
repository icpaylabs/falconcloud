# Master Prompt: Build FalconCloud (Open-Source, Zero-`.mo`, GitHub → ICP On-Chain Deployer)

Copy and paste the entire prompt inside the code block below into your AI coding assistant inside `~/projects/falconcloud` to build **FalconCloud Phase 1**.

---

```markdown
You are a principal full-stack TypeScript, Internet Computer & Next.js architect building **"FalconCloud"** — an **open-source, self-hostable** **"GitHub Repo → Auto-Detect Stack → .env Vault → Live Build Progress → ICP QR Payment → Auto-Continue On-Chain Deploy → Live URL"** deployer.

**Hard Architecture Rules:**
1. **ZERO `.mo` (Motoko) Code:** Build FalconCloud 100% in **TypeScript / Node.js** (`Next.js App Router` + `SQLite / Drizzle ORM` + `@icp-sdk/core` + `apps/runner`). Do NOT write any `.mo` files. If `backend/` contains template `.mo` files, ignore or remove `backend/` so the repo stays a pure, ultra-clean TypeScript monorepo.
2. **Open-Source Phase 1 (Zero SaaS Bloat):** Do NOT build multi-tenant user signup, `roles`, `role_assignments`, or `/admin/*` consoles (those are Phase 2). Focus 100% on a fast, self-hostable deployer with `docker-compose.yml` and 1-command startup.
3. **100% On-Chain Target:** Every user website built by FalconCloud (`Next.js`, `Vite`, `Astro`, `CRA`, `Static HTML`) is deployed **on-chain to an ICP Asset Canister** via `@icp-sdk/core` (`create_batch` → `create_chunk` → `commit_batch`).

Read `docs/PRD.md`, `docs/goal/README.md`, and `docs/architecture/README.md` first, and implement every piece below without stubbing or leaving TODOs.

---

## 1. Target Monorepo Layout

```text
falconcloud/
├── apps/
│   ├── web/                        # Next.js App Router Dashboard + API Routes + SQLite/Drizzle
│   └── runner/                     # Isolated Build Worker (clone, build, SSE logs, ICP upload)
├── packages/
│   ├── db/                         # Drizzle ORM SQLite 3NF schema + migrations + client
│   ├── stack-detector/             # Framework, lockfile, Next.js static check & secret scanner
│   └── icp-deployer/               # @icp-sdk/core ICP Ledger verifier + Asset Canister batch uploader
├── docker/
│   └── sandbox.Dockerfile          # Isolated build container
├── docker-compose.yml              # 1-command self-host setup
├── .env.example
└── package.json                    # Workspace root (npm/pnpm workspaces)
```

---

## 2. Core 6-Step User Flow

```text
[1. Paste GitHub URL] ──▶ [2. Auto-Detect Stack + .env] ──▶ [3. Live Build Progress]
                                                                       │
[6. Success + Live URL] ◀── [5. Auto-Continue Upload] ◀── [4. QR Code + ICP Amount + "I've Paid"]
```

1. **Paste GitHub Repo URL:** User pastes `https://github.com/owner/repo` (plus branch & optional `rootDir`). Calls `POST /api/detect` to preview framework (`Next.js`, `Vite`, `Astro`, `CRA`, `Static`), package manager (`pnpm`/`yarn`/`bun`/`npm`), build command, output dir, and Next.js `output: "export"` compatibility.
2. **Optional `.env` / `.env.local`:** User pastes raw `.env` text or adds key/value rows. Secret-Leak Scanner warns if server-only secrets (`SUPABASE_SERVICE_ROLE_KEY`, `STRIPE_SECRET_KEY`, `DATABASE_URL`) are marked for a client bundle.
3. **Click Deploy → Live Build Progress:** `apps/runner` clones repo, injects `.env.local` in isolated workspace, runs `installCmd` + `buildCmd`, and streams real-time logs + phase stepper (`Cloning` → `Installing` → `Building`).
4. **QR Code & ICP Payment Gate:** Once build succeeds, backend calculates exact ICP (`e8s`) needed for canister creation + cycles, derives a **unique deterministic 32-byte subaccount** (`subaccountFromId(paymentIntentId)`) + Account ID, and displays:
   - Scannable **QR Code** (`qrcode.react` / SVG QR)
   - Exact **ICP Amount** (e.g. `0.2500 ICP` + `e8s`)
   - Copyable **Account ID** and **Principal + Subaccount**
   - **30-minute countdown timer**
   - **"I've Paid — Verify & Deploy"** button + automatic 3-second ledger polling.
5. **On-Chain Verification → Auto-Continue Deploy:**
   - Next.js API (`POST /api/deployments/[id]/verify-payment`) queries `icrc1_balance_of` on the ICP Ledger (`ryjl3-tyaaa-aaaaa-aaaba-cai` or configurable ledger) via `@icp-sdk/core` for that unique subaccount.
   - Once `balance >= expectedE8s`, SQLite atomically transitions `payment_intents.status` from `awaiting_payment` → `paid` (idempotent guard against concurrent clicks!) and triggers `apps/runner` `POST /deploy`!
   - UI transitions automatically to **Uploading On-Chain** live progress (`Provisioning Canister` → `Uploading Chunks` → `Committing Batch`).
6. **Success Screen:** Displays **Live Clickable URL** (`https://<canister-id>.icp0.io`), **Canister ID**, **Cycles Funded**, **Payment Receipt**, **Build Duration**, and quick buttons (`Visit Live Site`, `Add Custom Domain`, `Rollback`).

---

## 3. SQLite 3NF Schema (`packages/db/` — Drizzle ORM)

1. **`projects`**: `id`, `name`, `slug`, `repoUrl`, `branch`, `rootDir`, `framework`, `packageManager`, `installCmd`, `buildCmd`, `outputDir`, `createdAt`, `updatedAt`
2. **`project_canisters`**: `id`, `projectId` (FK), `canisterId`, `canisterType`, `network`, `cyclesBalance`, `lastCheckedAt`
3. **`env_vars`**: `id`, `projectId` (FK), `key`, `valueEncrypted`, `isPublicPrefix`, `updatedAt`
4. **`deployments`**: `id`, `projectId` (FK), `commitSha`, `branch`, `status` (`queued | cloning | installing | building | awaiting_payment | verifying_payment | provisioning_canister | uploading_assets | committing | live | failed | expired | cancelled`), `assetCount`, `totalBytes`, `manifestHash`, `durationMs`, `liveUrl`, `errorSummary`, `createdAt`, `completedAt`
5. **`deployment_logs`**: `id`, `deploymentId` (FK), `seq`, `phase`, `level`, `message`, `createdAt`
6. **`payment_intents`**: `id` (PK), `deploymentId` (FK, unique), `subaccountHex` (unique), `accountIdHex` (unique), `expectedE8s`, `paidE8s`, `cyclesQuoted`, `status` (`awaiting_payment | verifying | paid | expired`), `expiresAt`, `paidAt`, `createdAt`
7. **`domains`**: `id`, `projectId` (FK), `hostname`, `verificationToken`, `sslStatus`, `createdAt`, `verifiedAt`
8. **`settings`**: `key` (PK), `value`, `isSecret`, `updatedAt` (stores `ledger_canister_id`, `ic_host`, `icp_per_tcycles_rate`, `base_deploy_fee_e8s`, `runner_url`, `encryption_key_status`).

---

## 4. API Routes (`apps/web/src/app/api/`)

- `POST /api/detect` — Proxies repo URL + branch + `rootDir` to `apps/runner` stack detector.
- `GET/POST /api/projects`, `GET/PATCH/DELETE /api/projects/[id]` — Full project CRUD.
- `GET/POST/DELETE /api/projects/[id]/env` — Encrypted `.env` CRUD (AES-256-GCM) + secret-leak warnings.
- `GET/POST/DELETE /api/projects/[id]/domains` — Custom domain DNS/SSL management.
- `POST /api/projects/[id]/deploy` — Creates `Deployment`, enqueues build on `apps/runner`, returns `deploymentId`.
- `GET /api/deployments/[id]` — Returns deployment + `paymentIntent` + canister metadata.
- `GET /api/deployments/[id]/logs` — SSE stream (or `afterSeq` polling) of live build & upload logs.
- `POST /api/deployments/[id]/verify-payment` — Queries ICP Ledger via `@icp-sdk/core`, atomically marks `paid`, triggers `apps/runner` `/deploy`.
- `POST /api/deployments/[id]/rollback` — Redeploys a previous `manifestHash`.
- `GET/PATCH /api/settings` — Operator settings (`ic_host`, `ledger_canister_id`, cycles pricing).

---

## 5. Packages (`packages/stack-detector` & `packages/icp-deployer`) & `apps/runner`

1. **`packages/stack-detector`**:
   - Detects `Next.js`, `Vite`, `Astro`, `CRA`, `Static HTML`, lockfiles (`pnpm`/`yarn`/`bun`/`npm`), `engines.node`.
   - Checks Next.js `next.config.*` for `output: "export"` and scans for `/app/api/` or `"use server"`.
   - `scanEnvVariables()` flags non-public secret keys (`*_SECRET*`, `*_SERVICE_ROLE*`, `DATABASE_URL`).
2. **`packages/icp-deployer`**:
   - `deriveSubaccount(paymentIntentId)` + `subaccountToAccountId(principal, subaccount)` (CRC32 + SHA-224).
   - `verifyIcpLedgerBalance({ host, ledgerCanisterId, ownerPrincipal, subaccount })` via `@icp-sdk/core` (`icrc1_balance_of`).
   - `deployDirectoryToAssetCanister({ canisterId, host, identity, dirPath, onProgress })`: SHA-256 diff against `list()`, `create_batch` → parallel `create_chunk` → `commit_batch`, auto-injects `.ic-assets.json5` if missing.
3. **`apps/runner`**:
   - `POST /detect`, `POST /build` (clone, inject `.env.local`, build `out/`/`dist/`, stream SSE logs, notify `/api/deployments/[id]/build-ready`), `POST /deploy` (provision/fund Asset Canister + run `icp-deployer` + clean up temp workspace).

---

## 6. Frontend UI (`apps/web/src/app/`)

Build a sleek, Vercel-class dark/light UI with **shadcn/ui** + `sonner` toasts:
1. **`/`**: Instant **"Paste GitHub URL → Deploy On-Chain"** hero + quick-start wizard + recent deployments.
2. **`/deploy/new`**:
   - Step 1: Paste GitHub URL + Branch + Root Dir → **"Detect Stack"** card.
   - Step 2: **`.env` / `.env.local` Editor** (raw paste + key/value table + Secret-Leak Scanner alerts).
   - Step 3: Click **"Deploy On-Chain"** → navigates to `/deployments/[id]`.
3. **`/deployments/[id]`**:
   - **Real-Time Phase Stepper**: `Cloning` → `Installing` → `Building` → `ICP Payment` → `Uploading On-Chain` → `Live`.
   - **Live Terminal Log Viewer** (auto-scroll, phase filter, copy logs).
   - **ICP QR Payment Card** (`awaiting_payment`): QR Code + Exact ICP Amount + Account ID + Subaccount + Copy buttons + Countdown + **"I've Paid — Verify & Deploy"** button + 3s auto-poll indicator.
   - **Success Celebration Card** (`live`): Live clickable URL + Open in New Tab + Copy URL + Canister ID + Cycles Funded + Payment Receipt.
4. **`/projects` & `/projects/[id]`**: Projects grid, Deployment History with **1-Click Rollback**, `.env` Editor, Custom Domains, Cycles Meter.
5. **`/settings`**: Runner URL, ICP Ledger / Host config, Cycles pricing config.

---

## 7. Mandatory Pass/Fail Verification Checklist

Only report completion after **every** item below passes:
- [ ] **Zero `.mo` files** in the codebase — 100% TypeScript (`npm run typecheck` / `tsc --noEmit` passes across all workspaces).
- [ ] `packages/stack-detector` unit tests pass (Next.js/Vite/Astro detection + secret-leak scanner).
- [ ] `packages/icp-deployer` unit tests pass (subaccount + Account ID derivation, idempotent payment verification, batch diffing).
- [ ] `apps/web` `next build` passes with `0` TypeScript or lint errors.
- [ ] `docker-compose.yml` + `.env.example` + `README.md` documented for 1-command self-hosting.
- [ ] Live E2E test passes: Paste GitHub URL → Add `.env` → Watch live build logs → See QR + ICP amount → Pay & click `"I've Paid"` → Auto-continue deploy → Open live `.icp0.io` / local canister URL!
```
