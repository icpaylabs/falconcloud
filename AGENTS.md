# FalconCloud

Open-source, self-hostable **GitHub → ICP Mainnet Asset Canister** deployer built 100% in TypeScript (`Next.js App Router` + `SQLite / Drizzle ORM` + `@icp-sdk/core` + `apps/runner`).

## Hard Rules
- **100% TypeScript** — zero `.mo` (Motoko) files in `apps/`, `packages/`, or `docker/`.
- **Real ICP Mainnet Target** — every verified deployment converts ICP → Cycles (`icp cycles mint`) and deploys to a real ICP Mainnet Asset Canister (`https://<canister-id>.icp0.io`).
- **Safety** — never run destructive canister commands (`--mode=reinstall`, `canister delete`) without explicit human confirmation.

## Monorepo Layout
- `apps/web` — Next.js App Router dashboard, REST/SSE API routes, ICP QR checkout
- `apps/runner` — Isolated git clone, Next.js static export auto-adapter, build runner, ICP mainnet deployer
- `packages/db` — Drizzle ORM 3NF SQLite schema (8 tables), AES-256-GCM `.env` vault
- `packages/stack-detector` — Framework & lockfile detector, Secret-Leak Scanner
- `packages/icp-deployer` — Deterministic 32-byte subaccount & Account ID derivation, `@icp-sdk/core` ICP Ledger verifier & Asset Canister uploader

## Commands
```bash
npm run dev         # Start web (:3000) + runner (:4001)
npm run typecheck   # Strict tsc --noEmit across all 5 workspaces
npm test            # Vitest unit tests (stack-detector + icp-deployer)
npm run build       # Full production build including Next.js
```
