# FalconCloud

**Open-source, self-hostable GitHub-to-ICP Mainnet Deployer** — built 100% in TypeScript (`Next.js App Router` + `SQLite / Drizzle ORM` + `@icp-sdk/core` + `apps/runner` + `Electron`), with **no Motoko boilerplate required** for frontend apps and full Motoko canister support for backend/full-stack repos.

Paste any GitHub repository URL (or upload a folder/ZIP), auto-detect your framework or Motoko backend, configure an AES-256-GCM encrypted `.env` vault with real-time secret-leak scanning, watch live SSE build logs, fund via ICP QR checkout or Operator Cycles, and deploy **100% on-chain to Internet Computer Mainnet** (`*.icp0.io`).

---

## Desktop App Downloads (Cloudflare CDN)

- **All Downloads**: https://falconcloud-releases.icpay-app.workers.dev
- **macOS Apple Silicon (`arm64` `.dmg`)**: https://falconcloud-releases.icpay-app.workers.dev/latest/mac-arm64.dmg
- **macOS Apple Silicon (`arm64` `.zip`)**: https://falconcloud-releases.icpay-app.workers.dev/latest/mac-arm64.zip
- **Windows (`x64` `.exe` Installer)**: https://falconcloud-releases.icpay-app.workers.dev/latest/win-x64.exe

---

## Use Cases

- **Decentralized Frontend & SPA Hosting**: Host Next.js, Vite, React, Astro, Nuxt, SvelteKit, Angular, Gatsby, Docusaurus, or static HTML sites 100% on-chain on ICP Asset Canisters with certified HTTPS at `https://<canister-id>.icp0.io`.
- **Full-Stack & Backend-Only ICP Apps**: Deploy Motoko backend canisters (`dfx.json`, `icp.yaml`, `falcon.yaml`, `backend/src/main.mo`, `mops.toml`) alongside frontend canisters or standalone with Candid UI.
- **Monorepo Sub-App Deployments**: Deploy `apps/web`, `packages/web`, `frontend/`, `docs/`, or `site/` from Turborepo, pnpm, yarn, bun, or npm workspaces with automatic root lockfile detection and workspace install.
- **Self-Hosted Team / Agency Deployer**: Run locally, on a VPS, via Docker, or as a desktop app with an encrypted SQLite `.env` vault, pay-per-deploy ICP QR checkout, and 1-click rollbacks.
- **Zero-Lock-In Canister Ownership**: Export dedicated Ed25519 controller `.pem` identities, manage canister controllers, take on-chain snapshots, and attach custom domains with IC Boundary Node ACME SSL.

---

## Complete Feature List

### 1. Stack, Monorepo & Backend Detection (`@falconcloud/stack-detector`)
- **Frameworks**: Next.js, Vite, Astro, Create React App, Nuxt, SvelteKit, Angular, Gatsby, Docusaurus, Remix / React Router, Static HTML (`.`, `public/`, `docs/`, `dist/`, `build/`), and PHP detection with clear static-export guidance.
- **Motoko Backends**: Detects `dfx.json`, `icp.yaml`, `falcon.yaml`, `backend/src/main.mo`, and `mops.toml` for backend-only or full-stack (2-canister) deployments.
- **Monorepo Root Discovery**: Scans `apps/*`, `packages/*`, `frontend/`, `client/`, `site/`, `docs/`, `public/`, `src/` and walks up parent directories to inherit root lockfiles (`pnpm-lock.yaml`, `yarn.lock`, `bun.lock`, `package-lock.json`).

### 2. Isolated Build Runner (`apps/runner`)
- **Next.js Static Auto-Adapt**: Automatically configures `output: "export"`, `trailingSlash: true`, `images.unoptimized`, excludes server-only `app/api/` in the ephemeral sandbox, and adds `force-static` / `generateStaticParams` stubs where needed.
- **Resilient Package Manager Fallbacks**: Automatically falls back to `npx pnpm` / `npx yarn` or `npm install --legacy-peer-deps` when a global package manager binary is missing.
- **Monorepo Root Install & `node_modules` Caching**: Installs from workspace root when `workspaces` or `pnpm-workspace.yaml` is present, and caches `node_modules` keyed by lockfile SHA-256 hash.
- **Smart Output Directory Resolution**: Resolves `out`, `dist`, `build`, `.output/public`, `public`, or `docs` automatically and translates `vercel.json` / `netlify.toml` header rules into `.ic-assets.json5`.
- **Live SSE Logs + Download**: Real-time streaming logs with phase filtering and `.log` file download.

### 3. On-Chain ICP Deployment & Wallet (`@falconcloud/icp-deployer`)
- **Deterministic ICP QR Checkout**: Derives unique 32-byte subaccounts and CRC32/SHA-224 Account IDs per payment intent, verifies balances via `@icp-sdk/core` (`icrc1_balance_of`), and converts ICP → Cycles (`icp cycles mint`).
- **Operator Cycles Deploy**: Deploy directly using your configured `icp-cli` Cycles Ledger balance.
- **SHA-256 Batch Diffing**: Auto-injects `.ic-assets.json5` security headers, diffs against remote canister manifests, and uploads only changed chunks (`create_batch` → `create_chunk` → `commit_batch`).
- **Built-In Wallet Page**: View balances, receive ICP via QR code, switch `icp-cli` identities, mint cycles, transfer ICP, and top up canisters.

### 4. Security, Vault & Operations
- **AES-256-GCM `.env` & GitHub Token Vault**: Encrypts environment variables and GitHub PATs in SQLite; injects `.env.local` only inside ephemeral build sandboxes and wipes immediately after build.
- **Secret-Leak Scanner**: Flags accidental `NEXT_PUBLIC_*` / `VITE_*` / `PUBLIC_*` secret prefixes before deployment.
- **Project Management**: Custom domains + DNS diagnostics + IC Boundary Node ACME SSL (`/.well-known/ic-domains`), canister start/stop/top-up, on-chain snapshots (create/restore/delete), controller management, asset browser/deletion, 1-click rollbacks, and project JSON/PEM backup export.
- **First-Run Onboarding & 1-Click Updates**: Interactive setup wizard (SQLite, runner health, `icp-cli` detection & 1-click install) and GitHub-synced 1-click in-app updates.

---

## Core Flow

```text
[1. Paste GitHub URL / Upload] ──▶ [2. Auto-Detect Stack + .env] ──▶ [3. Isolated Build + SSE Logs]
                                                                                  │
[6. Live *.icp0.io / Candid UI] ◀── [5. SHA-256 Batch Upload] ◀── [4. ICP QR / Operator Cycles]
```

---

## Quick Start

### Option A: Desktop App (macOS Apple Silicon & Windows)
Download and install from **https://falconcloud-releases.icpay-app.workers.dev**.

### Option B: Local Node.js (Node >= 20)

```bash
cp .env.example .env
npm install
npm run build
npm start        # Production server (web + runner)
# or:
npm run dev      # Development mode with hot reload
```

- **Dashboard & API**: http://localhost:3000 (first-run setup wizard at `/?onboarding=1`)
- **Build Runner**: http://localhost:4001

### Option C: Docker Compose

```bash
cp .env.example .env
docker compose up --build
```

---

## Monorepo Architecture

| Workspace | Responsibility |
|---|---|
| `apps/web` | Next.js App Router dashboard, REST/SSE API routes, ICP QR checkout, onboarding & update checker |
| `apps/runner` | Isolated git clone, Next.js static auto-adapter, monorepo/lockfile cache, build runner, Motoko compiler, ICP deployer |
| `apps/desktop` | Electron desktop wrapper for macOS Apple Silicon (`arm64`) & Windows (`x64`) with `electron-updater` |
| `packages/db` | Drizzle ORM 3NF SQLite schema (8 tables), migrations, AES-256-GCM secret vault |
| `packages/stack-detector` | Framework, monorepo & Motoko backend detector, Next.js static audit, secret-leak scanner |
| `packages/icp-deployer` | Deterministic subaccount & Account ID derivation, `@icp-sdk/core` ICP Ledger verifier, Asset Canister batch uploader |

---

## Environment Variables

| Variable | Description | Default |
|---|---|---|
| `ENCRYPTION_KEY` | 32-byte key for AES-256-GCM `.env` & GitHub token encryption | Dev fallback (set in production) |
| `FALCONCLOUD_GITHUB_REPO` | GitHub `owner/repo` tracked by the 1-click updater | `icpaylabs/falconcloud` |
| `FALCONCLOUD_CDN_URL` | Cloudflare R2 CDN base URL for desktop releases | `https://falconcloud-releases.icpay-app.workers.dev` |
| `FALCONCLOUD_DB_PATH` | Custom SQLite database file path | Local workspace DB / Electron `userData` |

---

## Verification Commands

```bash
npm run typecheck   # Strict tsc --noEmit across all workspaces
npm test            # Vitest unit tests (stack-detector + icp-deployer)
npm run build       # Full production build across all packages + Next.js
```

---

## License

© 2026 FalconCloud. Open-source **MIT License**.  
Powered by [ICPay](https://icpay.cloud).
