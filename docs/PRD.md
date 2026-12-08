# FalconCloud — Product Requirements Document (PRD)

**Product:** FalconCloud — *GitHub-to-On-Chain ICP Deployer with Pay-Per-Deploy ICP QR Checkout*
**Version:** 1.0
**Stack:** 100% TypeScript — Next.js App Router + shadcn/ui + SQLite (Drizzle ORM) + `@icp-sdk/core` + Ephemeral Build Runner (**Zero `.mo` required**)

---

## 1. Executive Summary

FalconCloud lets any developer paste a **GitHub repository URL**, optionally configure **`.env` / `.env.local`** variables, watch **real-time build progress**, pay the exact **ICP amount via QR code** to fund their canister & cycles, and click **"I've Paid"** (or auto-verify) to automatically finish deploying **100% on-chain** and receive a **live URL**.

---

## 2. End-to-End Flowcharts

### 2.1 User Journey Flowchart
```mermaid
flowchart TD
    A["1. Paste GitHub Repo URL"] --> B["Auto-Detect Stack (Next.js / Vite / Astro / IcFalcon)"]
    B --> C{"Next.js Static Compatible?"}
    C -- "No (SSR/API Routes)" --> D["Show Warning & Static Export Guide"]
    C -- "Yes" --> E["2. Optional: Paste .env / .env.local"]
    E --> F["Secret-Leak Scanner Check"]
    F --> G["3. Click Deploy -> Start Build Sandbox"]
    G --> H["Live Progress: Cloning -> Installing -> Building"]
    H --> I{"Build Succeeded?"}
    I -- "No" --> J["Show Build Error Logs & Retry"]
    I -- "Yes" --> K["4. Payment Gate: Show QR Code + Exact ICP Amount"]
    K --> L["User Scans QR & Sends ICP"]
    L --> M["User Clicks 'I Have Paid' (or Auto-Poll Every 3s)"]
    M --> N["Backend Verifies Subaccount Balance on ICP Ledger"]
    N -- "Not Yet Received" --> O["Show Pending Status + Remaining Time"]
    O --> M
    N -- "Verified!" --> P["5. Auto-Continue: Provision Canister & Upload Assets"]
    P --> Q["Live Progress: Uploading Chunks -> Committing Batch"]
    Q --> R["6. Success Screen: Live .icp0.io URL + Canister ID + Receipt"]
```

### 2.2 Deployment & Payment State Machine
```mermaid
stateDiagram-v2
    [*] --> queued: Click Deploy
    queued --> cloning: Runner picks up job
    cloning --> installing: Repo cloned & stack verified
    installing --> building: Dependencies installed
    building --> failed: Build error
    building --> awaiting_payment: Build artifact ready + cycles quoted
    awaiting_payment --> expired: Payment timeout (30m)
    awaiting_payment --> verifying_payment: User clicks "I've Paid" / Poll
    verifying_payment --> awaiting_payment: Balance < expectedE8s
    verifying_payment --> provisioning_canister: Payment verified on ICP Ledger
    provisioning_canister --> uploading_assets: Canister created / funded
    uploading_assets --> committing: All chunks uploaded
    committing --> live: commit_batch() succeeded
    live --> [*]
```

### 2.3 Payment Verification & Auto-Continue Sequence
```mermaid
sequenceDiagram
    actor User
    participant UI as Next.js Dashboard
    participant Backend as Next.js API + SQLite
    participant Ledger as ICP / ICRC-1 Ledger
    participant Runner as Build Runner
    participant Asset as Target ICP Asset Canister

    User->>UI: Paste Repo + .env + Click Deploy
    UI->>Backend: POST /api/projects & /api/deployments
    Backend-->>UI: deploymentId
    UI->>Runner: Stream Live Build Logs (SSE)
    Runner->>Runner: Clone, Detect, Inject .env, Build out/
    Runner->>Backend: markBuildReady(deploymentId, totalBytes, quotedE8s)
    Backend->>Backend: Derive unique 32-byte subaccount from deploymentId
    Backend-->>UI: PaymentIntent (QR payload, AccountId, exact ICP, expiresAt)
    UI-->>User: Display QR Code + Exact ICP + "I've Paid" button
    User->>Ledger: Send ICP from Wallet / Exchange / Mobile
    User->>UI: Click "I've Paid" (plus 3s auto-poll)
    UI->>Backend: POST /api/deployments/[id]/verify-payment
    Backend->>Ledger: @icp-sdk/core icrc1_balance_of(orchestrator, subaccount)
    Ledger-->>Backend: balance >= expectedE8s
    Backend->>Backend: Atomic SQLite transaction -> #paid (idempotent)
    Backend->>Runner: POST /deploy (resumeOnChainUpload)
    Runner->>Asset: create_batch -> create_chunk -> commit_batch
    Asset-->>Runner: Commit OK
    Runner->>Backend: markDeploymentLive(liveUrl, manifestHash)
    Backend-->>UI: status = live, liveUrl
    UI-->>User: Success Screen with Live URL & Receipt!
```

---

## 3. Functional Requirements

| ID | Module | Requirement |
|---|---|---|
| **FR-1** | **Repo Intake** | Accept GitHub URL + branch + optional `rootDirectory`. Validate URL format and fetch repo metadata. |
| **FR-2** | **Stack Detector** | Auto-detect `Next.js`, `Vite`, `Astro`, `CRA`, `IcFalcon`, or `Static HTML`; detect `npm`/`pnpm`/`yarn`/`bun`; flag Next.js SSR incompatibilities. |
| **FR-3** | **`.env` Vault** | Allow raw `.env` paste or key/value rows; encrypt at rest; run Secret-Leak Scanner warning on server-secret keys in client builds. |
| **FR-4** | **Live Progress** | Real-time phase stepper (`Cloning` → `Installing` → `Building` → `Awaiting Payment` → `Verifying` → `Uploading` → `Live`) + live terminal log viewer. |
| **FR-5** | **ICP QR Payment** | Derive a unique deterministic 32-byte subaccount per deployment (`subaccountFromId`), compute exact ICP (`e8s`) quote for canister + cycles, render scannable QR code + Account ID + Principal/Subaccount + Copy buttons. |
| **FR-6** | **Auto-Continue** | On `"I've Paid"` click (or 3s background poll), query ICP Ledger `icrc1_balance_of` via `@icp-sdk/core`. Once `balance >= expectedE8s`, atomically mark `paid` in SQLite (idempotent) and auto-resume asset upload without user rebuilding. |
| **FR-7** | **Success View** | Display live clickable `.icp0.io` URL, Canister ID, cycles funded, ledger verification receipt, 1-click Rollback, and Custom Domain setup. |
| **FR-8** | **Open-Source Operator Mode (Phase 1)** | Self-hosted single-command setup (`docker-compose.yml` + `npm run dev`), zero `.mo` required, zero signup/admin bloat. *(Multi-user RBAC & `/admin/*` console deferred to Phase 2).* |

---

## 4. Non-Functional & Security Requirements

1. **Idempotent Payment Verification:** Two concurrent clicks on `"I've Paid"` MUST NOT trigger two uploads or double-credit; guard with an atomic state transition (`#awaitingPayment` → `#verifying` → `#paid`).
2. **Unique Subaccount Per Payment Intent:** Never reuse a shared deposit address across concurrent deployments; derive a deterministic 32-byte subaccount from `paymentIntentId`.
3. **Secret Isolation:** `.env` values are encrypted with AES-256-GCM at rest, decrypted only inside the ephemeral build sandbox, and wiped immediately after build.
4. **Zero `.mo` Simplicity:** 100% TypeScript/Node.js codebase with strict TypeScript types, ESLint, and automated Vitest/Playwright tests.
