# Hariram Motors ERP — Architecture Guide

> **Scope:** Standalone `ACCOUNTING-SOFTWARE` (Next.js App Router, Prisma 7, PostgreSQL 18, Cloudflare R2). Zero external website sync and zero insurance modules.

## 1. Tech Stack

| Layer | Technology |
|---|---|
| Framework | Next.js 16 (App Router, Turbopack), React 19, Tailwind CSS v4 |
| Database | PostgreSQL 18 + Prisma 7 (`@prisma/adapter-pg`, `pg` pool `max: 10`) |
| Precision Math | `decimal.js` via `src/lib/math.js` (`allocateShares`, `math.*`) |
| Auth & Security | `jose` HS256 JWT HttpOnly cookies + `bcryptjs` + `src/proxy.js` RBAC + `auditLog.js` |
| Object Storage | Cloudflare R2 via `@aws-sdk/client-s3` + presigned PUT (`src/lib/r2Storage.js`) |
| PDF & Stationery | `pdf-lib` + `qrcode` over 300-DPI pre-rendered Gujarati PNG templates (`public/templates/`) |
| Charts / Exports | `recharts`, `xlsx`, `jspdf`, `jspdf-autotable` |
| Validation | `zod` (`src/lib/validations.js`) + UIDAI raw 12-digit ID rejection/redaction |
| PWA / Offline | `@ducanh2912/next-pwa`, `manifest.js`, `NetworkStatusBanner.js`, `/~offline` |

## 2. Folder Structure

```text
ACCOUNTING-SOFTWARE/
├─ prisma/schema.prisma         # PostgreSQL schema (non-unique Vehicle.registration index)
├─ public/
│  ├─ templates/                # Server-only 300-DPI PNG backgrounds (sale-bg, purchase-bg)
│  └─ without_background_logo.png, icon-192.png, icon-512.png, icon.svg
├─ backup-job/                  # Nightly pg_dump + SHA-256 + restore.sh + r2-manifest.mjs
├─ scripts/                     # qa-math.mjs, qa-suite.mjs, verify-phase2.mjs, check-secrets.mjs
├─ docs/                        # Architecture, Deployment, DR, Owner Guide, Webiox QC Sign-Off
├─ .github/workflows/           # ci.yml (PR/push gate) & nightly-backup.yml (2:00 AM IST)
└─ src/
   ├─ proxy.js                  # Auth & role guard on all private routes/APIs
   ├─ actions/                  # 17 Server Action modules (ledger, inventory, agreements, health…)
   ├─ components/               # Sidebar, TopBar, QuickSearch, DocumentUploader, ui/* (12 primitives)
   ├─ lib/                      # math, cashBasis, vehicleAccounting, esign, messaging, pdf*, r2Storage
   └─ app/                      # Pages, loading/error states & 9 API route handlers
```

## 3. Data Flow & Entity Relationships

```mermaid
erDiagram
  Account ||--o{ Transaction : records
  Account ||--o{ Partnership : funds
  Account ||--o| User : links
  Account ||--o{ Vehicle : payable_or_receivable
  Vehicle ||--o{ Expense : incurs
  Vehicle ||--o{ Partnership : splits_profit
  Vehicle ||--o{ VehicleToken : books
  Vehicle ||--o{ VehicleAgreement : signs
  VehicleToken ||--o{ VehicleAgreement : generates
  User ||--o{ Expense : submits
```

- **Strict accounting separation:** Every buy/sell/token/expense/settlement runs inside `prisma.$transaction` with row locks (`FOR UPDATE` / `pg_advisory_xact_lock`). `Vehicle.registration` uses `@@index([registration])` (not `@unique`) so repeat buy-backs stay isolated.
- **Standalone sync:** `src/actions/syncVehicle.js` performs internal PostgreSQL recalculation only — zero cross-app HTTP webhooks.

## 4. Cloudflare R2 Key Layout

- `vehicles/<vehicleId>/docs/<docType>-<ts>-<rand>.<ext>` — KYC, RC, NOC, and photos (extension derived strictly from validated MIME allowlist: `jpg`, `png`, `webp`, `pdf`).
- `vehicles/<vehicleId>/agreements/<agreementId>-unsigned.pdf` / `-signed.pdf` / `-audit.pdf` — generated drafts, Aadhaar-signed/wet-signed PDFs, and provider audit trails.
- `vehicles/pending/...` — temporary uploads cleaned up on modal cancel or via **System Health → Clean Temp (>24h)**.
- `backup-YYYY-MM-DD_HH-MM.dump` + `.sha256` — nightly PostgreSQL dumps (never accessible via `isSafeDocumentKey()`).
- `manifests/r2-manifest-YYYY-MM-DD.json` — optional object inventory written by `backup-job/r2-manifest.mjs`.

## 5. PDF Stationery, e-Sign & Plug-In Guide

- **Gujarati bill-book fidelity:** `pdfAgreement.js` embeds static 300-DPI PNG templates (`public/templates/sale-bg.png`, `purchase-bg.png`) rendered from Noto Sans Gujarati HTML masters so Indic conjuncts never break in `pdf-lib`. Only Roman/ASCII dynamic values and numbers are overlaid. Templates stay server-only and are traced in `next.config.mjs` (`outputFileTracingIncludes`).
- **No-Optional-Keys launch mode:** When `ESIGN_PROVIDER`, `LEEGALITY_*`, `SIGNZY_*`, `WHATSAPP_*`, and `MSG91_*` are unset:
  - e-Sign gracefully directs staff to **1-Click Print + Offline Wet-Sign Upload** (never silently fakes `MOCK`).
  - Messaging logs `QUEUED` (Test Mode) while manual `EN | ગુજરાતી` WhatsApp deep links (`wa.me`) stay 100% functional.
- **Enabling live providers later (zero code changes):**
  - **Leegality:** Set `ESIGN_PROVIDER=LEEGALITY`, `LEEGALITY_AUTH_TOKEN`, `LEEGALITY_WORKFLOW_ID`, `ESIGN_WEBHOOK_SECRET`, and configure webhook URL `https://<domain>/api/esign/webhook` with custom header `x-webhook-secret`. Set `DEALER_SIGN_MODE=DUAL_PARTY` only after creating a matching 2-signer workflow.
  - **Signzy:** Set `ESIGN_PROVIDER=SIGNZY`, `SIGNZY_API_KEY`, `SIGNZY_BASE_URL`, `ESIGN_WEBHOOK_SECRET`.
  - **WhatsApp Cloud / MSG91:** Populate `WHATSAPP_CLOUD_TOKEN` + `WHATSAPP_PHONE_NUMBER_ID` (or `WHATSAPP_WEBHOOK_URL`) and/or `MSG91_AUTH_KEY` + `MSG91_DEFAULT_TEMPLATE_ID`.
