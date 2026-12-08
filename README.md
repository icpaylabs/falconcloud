# FalconCloud

**Open-source, self-hostable GitHub-to-On-Chain ICP Deployer** — built 100% in TypeScript (`Next.js App Router` + `SQLite / Drizzle ORM` + `@icp-sdk/core` + `apps/runner`), with **zero `.mo` (Motoko) code required**.

Paste any GitHub repository URL, auto-detect the framework, configure an AES-256-GCM encrypted `.env` vault with real-time secret-leak scanning, watch live build progress, pay the exact ICP amount via QR code, and FalconCloud automatically uploads your static bundle **100% on-chain to an ICP Asset Canister** (`create_batch` → `create_chunk` → `commit_batch`) and returns your live URL.

---

## Core 6-Step Flow

```text
[1. Paste GitHub URL] ──▶ [2. Auto-Detect Stack + .env] ──▶ [3. Live Build Progress]
                                                                       │
[6. Success + Live URL] ◀── [5. Auto-Continue Upload] ◀── [4. QR Code + ICP Amount + "I've Paid"]
```

---

## Quick Start (1-Command Self-Hosting)

### Option A: Docker Compose

```bash
cp .env.example .env
docker compose up --build
```

Open **http://localhost:3000**.

### Option B: Local Node.js (Node >= 20)

```bash
cp .env.example .env
npm install
npm run build
npm start       # Production server (web + runner)
# or: npm run dev  # Development mode with hot reload
```

- Dashboard & API: **http://localhost:3000**
- Build Runner: **http://localhost:4001**

---

## Monorepo Architecture

| Package / App | Responsibility |
|---|---|
| `apps/web` | Next.js App Router dashboard, REST/SSE API routes, ICP QR payment checkout |
| `apps/runner` | Isolated git clone, `.env.local` injection + wipe, build runner, SSE log bus, ICP asset uploader |
| `packages/db` | Drizzle ORM 3NF SQLite schema (8 tables), migrations, AES-256-GCM secret vault |
| `packages/stack-detector` | Framework & lockfile detector (`Next.js`, `Vite`, `Astro`, `CRA`, `Static HTML`), Next.js static export audit, Secret-Leak Scanner |
| `packages/icp-deployer` | Deterministic 32-byte subaccount & CRC32/SHA-224 Account ID derivation, `@icp-sdk/core` `icrc1_balance_of` ledger verifier, Asset Canister SHA-256 diffing & chunked batch uploader |

---

## Verification Commands

```bash
npm run typecheck   # Strict TypeScript check across all 5 workspaces
npm test            # Vitest unit tests for stack-detector & icp-deployer
npm run build       # Full production build including Next.js
```
