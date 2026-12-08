# FalconCloud — Product Goal & Vision (Open-Source, Zero-Motoko)

**FalconCloud** is an **open-source, self-hostable "GitHub URL → On-Chain ICP Deployer"** built with **100% TypeScript (Next.js + SQLite + `@icp-sdk/core`) — zero `.mo` code required**.

Users paste any GitHub repository URL, optionally add `.env` / `.env.local` variables, watch live build logs, pay the exact ICP amount via QR code, and FalconCloud automatically deploys their site **100% on-chain to an ICP Asset Canister** and returns a live URL.

---

## Core User Flow (Phase 1 — Open Source)

1. **Paste GitHub Repo URL**
   - Supports any public repo (or private repo with local GitHub PAT).
   - Auto-detects **Next.js (`output: "export"`), Vite (React/Vue/Svelte), Astro, CRA, Plain HTML, or IcFalcon**, plus `pnpm`/`yarn`/`bun`/`npm`.
   - Flags Next.js SSR / `/api/*` incompatibilities before building.

2. **Optional `.env` / `.env.local`**
   - Paste raw `.env` text or add key/value rows.
   - Built-in **Secret-Leak Scanner** warns if server-only secrets (`SUPABASE_SERVICE_ROLE_KEY`, `STRIPE_SECRET_KEY`, `DATABASE_URL`) are about to be baked into a client-side static bundle.

3. **Live Build Progress → ICP QR Payment → Auto-Continue Deploy**
   - Build runner clones, injects `.env.local`, builds `out/` or `dist/`, and streams live logs via SSE.
   - Dashboard shows **QR Code + Exact ICP Amount** needed for canister creation & cycles.
   - User scans & pays ICP, clicks **"I've Paid"** (or auto-polls every 3s) → backend verifies on ICP Ledger via `@icp-sdk/core` → **auto-continues** uploading assets to the ICP Asset Canister → shows **Success Screen with Live URL**!

---

## Roadmap Phases

| Phase | Edition | Scope |
|---|---|---|
| **Phase 1 (Build Now)** | **Open-Source Self-Hosted (Zero `.mo`)** | 100% TypeScript (`Next.js` + `SQLite` + `@icp-sdk/core` + `Docker`). 1-command local/VPS start. GitHub URL → Detect → `.env` → Live Logs → ICP QR Payment → Auto-Deploy → Live URL + Rollback + Custom Domains. |
| **Phase 2 (Next Phase)** | **Hosted Multi-Tenant Cloud** | Multi-user signups, RBAC (`users`, `roles`, `role_assignments`), Admin Console (`/admin/*`), ICPay billing, GitHub App push webhooks & PR preview canisters. |
