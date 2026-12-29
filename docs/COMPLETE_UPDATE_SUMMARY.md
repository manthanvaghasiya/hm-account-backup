# Hariram Motors ERP — Complete A-to-Z Update Summary

> **Scope:** Standalone `ACCOUNTING-SOFTWARE` (Next.js 16 App Router · Prisma 7 · PostgreSQL 18 · Cloudflare R2).  
> **Not Included (by strict scope):** No `hariramcars` website sync and no Insurance module/tables.  
> **Latest Commit:** `08f9100` (`phase2-dev` → pushed to `backup/main`, `origin` untouched).  
> **Security Rule:** Zero secrets, passwords, tokens, DB URLs, or raw 12-digit Aadhaar numbers appear in this document or in code.

---

## Quick Overview (What Changed From Start to Now)

This upgrade transformed Hariram Motors' accounting app into a **production-hardened, executive-grade automotive dealership ERP** covering:

- **A — Digital Agreements & Authentic Gujarati Bill-Book PDFs** (`PURCHASE`, `SALE`, `BOOKING_TOKEN`)
- **B — Fast Document Snap, Compression & Direct-to-R2 Uploads** + **1-Tap RTO Dossier PDF**
- **C — No-Email Aadhaar e-Sign, Offline Wet-Sign Fallback & Dual-Party Mode**
- **D — WhatsApp & SMS Automation (English + Gujarati) with Test Mode Fallback**
- **E — Repeat Car Buy-Back Support & Deal Isolation**
- **F — Complete UI/UX Redesign (Light/Dark, Mobile-First, Obsidian Sidebar)**
- **G — 6-Pillar Production Audit (Math, Data Integrity, Security, Reliability, UX, Performance)**
- **H — Automated Nightly Backups, Disaster Recovery, CI/CD & Handover Docs**

---

## A. Matched Hariram Motors Gujarati Bill-Book PDFs & Agreements

| Feature | What It Does | Main File(s) |
|---|---|---|
| **Gujarati Bill-Book `SALE` PDF** | Authentic maroon/crimson & cream `વાહન વેચાણ ખત` + `ડિલીવરી નોટ` A4 slip using 300-DPI pre-rendered Noto Sans Gujarati PNG background (zero broken Indic matras in `pdf-lib`) | `public/templates/sale-bg.png`, `src/lib/templates/sale-agreement-bg.html`, `src/lib/saleBillBookLayout.js`, `src/lib/pdfAgreement.js` |
| **Gujarati Bill-Book `PURCHASE` PDF** | Matched `વાહન ખરીદ ખત` + `દસ્તાવેજ અને કબ્જા નોટ` A4 slip with purchase checklist, deductions display note, paid/advance vs pending payable breakdown, and due date/day | `public/templates/purchase-bg.png`, `src/lib/templates/purchase-agreement-bg.html`, `src/lib/purchaseBillBookLayout.js`, `src/lib/pdfAgreement.js` |
| **Matched `BOOKING_TOKEN` PDF** | Maroon stationery styling aligned with `SALE` & `PURCHASE` slips, showing token received and agreed price | `src/lib/pdfAgreement.js` |
| **Metadata-Only Fields** | `commissionAmount` (`કમીશન` on `SALE`) and `deductionAmount` (`કપાત / લોન / ખર્ચ` on `PURCHASE`) display cleanly on PDFs without altering core profit/Rojmel/Upad ledger math | `SellVehicleModal.js`, `AddVehicleModal.js`, `src/lib/pdfAgreement.js` |
| **Configurable Header Phones** | Header phone numbers read cleanly from `SHOWROOM_PHONE_1` and `SHOWROOM_PHONE_2` (no hardcoded customer PII or guessed digits) | `src/lib/saleBillBookLayout.js`, `.env.example`, `render.yaml` |
| **Verification QR & Audit Strip** | Non-sensitive QR code (zero phone, zero price, zero IDs) + SHA-256 tamper-evident footer hash | `src/lib/pdfAgreement.js` |
| **Stale-PDF Guard** | Editing price/deal info marks unsigned draft agreements outdated (`outdated: true`) without wiping `auditTrail`, prompting staff to regenerate | `src/lib/agreementStatus.js`, `AgreementPreviewModal.js` |
| **Protected Legal PDFs** | Blocks accidental delete/overwrite of `COMPLETED` or `OFFLINE_SIGNED` agreements across UI, Server Actions, and `DELETE /api/uploads` | `src/actions/agreements.js`, `src/app/api/uploads/route.js` |
| **Server-Only Asset Tracing** | Templates & logos traced into serverless/standalone builds via `outputFileTracingIncludes` with safe text fallback if missing | `next.config.mjs`, `src/lib/pdfAgreement.js`, `src/lib/pdfDossier.js` |
| **Agreements & e-Sign Hub (`/agreements`)** | Centralized dashboard tracking all `PURCHASE`, `SALE`, and `BOOKING_TOKEN` PDFs with clickable status KPIs (`All`, `Draft`, `Waiting OTP`, `Signed`, `Offline Signed`, `Failed/Expired`), message status badges, retry, re-send link, preview, print, and CSV export | `src/app/agreements/AgreementsClient.js`, `src/actions/agreements.js` |

---

## B. Fast Document Snap, Direct-to-R2 Uploads & RTO Dossier PDF

| Feature | What It Does | Main File(s) |
|---|---|---|
| **Client-Side Image Compression** | Non-blocking `createImageBitmap` compression with **Fast** (`1280px` WebP `0.72` — ~100–250 KB, great for 4G) and **HD** (`1600px` WebP `0.82`) toggle; PDFs pass through untouched; skips already-small images; revokes blob URLs immediately | `src/lib/imageCompress.js` |
| **Direct-to-R2 Presigned `PUT`** | Browser uploads straight to Cloudflare R2 (eliminates double-hop through Render), showing live `%` progress with automatic 1-time fallback to `POST /api/uploads` (+ 2 retries on patchy 4G) | `src/lib/uploadClient.js`, `src/app/api/uploads/presign/route.js`, `src/lib/r2Storage.js` |
| **Parallel Upload Queue** | `DocumentUploader` supports multi-file queuing, instant local thumbnail previews, retry/cancel, size savings badge (`1.8 MB → 180 KB`), and accessible `aria-label`s | `src/components/DocumentUploader.js` |
| **1-Tap Complete RTO Dossier PDF** | Merges Hariram Motors cover sheet + checklist + latest agreement PDF + all uploaded RC/KYC/NOC images & PDFs into one downloadable A4 packet (with memory caps: max 20 files, 12 MB/file, 45 MB packet) | `src/lib/pdfDossier.js`, `src/app/api/vehicles/[id]/dossier/route.js` |
| **Upload Security** | Strict `vehicles/` prefix + path-traversal blocker (`isSafeDocumentKey`), magic-byte content verification, MIME-derived file extensions (blocks disguised `.html`/`.svg`), `nosniff`, and `Cache-Control: private` | `src/lib/r2Storage.js`, `src/app/api/uploads/route.js`, `src/app/api/uploads/file/route.js` |
| **Temp Upload Cleanup** | Abandoned uploads under `vehicles/pending/` are deleted when modals are dismissed and via **System Health → Clean Temp (>24h)** | `src/lib/shareHelper.js`, `src/lib/r2Storage.js`, `src/actions/health.js` |

---

## C. No-Email Aadhaar e-Sign, Offline Wet-Sign & Dealer Fast Mode

| Feature | What It Does | Main File(s) |
|---|---|---|
| **100% No-Email Mode** | Customer deals require **Name + 10-digit Mobile ONLY** (email suppressed for embedded in-app signing) | `src/lib/esign.js`, `src/actions/agreements.js` |
| **Customer vs. Dealer Toggle** | `CUSTOMER` deals get PDF + e-Sign/Wet-Sign; `DEALER` deals use **`Fast · No e-Sign`** bypass to save time and per-sign cost | `src/components/PartyTypeToggle.js`, `src/components/DealProgressStepper.js` |
| **3-Step Guided Wizards** | `AddVehicleModal`, `SellVehicleModal`, and `ReceiveTokenModal` follow **1. Deal & Amount → 2. Docs & List → 3. PDF & e-Sign** | `AddVehicleModal.js`, `SellVehicleModal.js`, `ReceiveTokenModal.js` |
| **Purchase Token / Advance Paid** | Supports recording advance/token paid + remaining payable balance when buying a car from a customer, reflected on `PURCHASE` PDF & notifications with zero double-posting | `AddVehicleModal.js`, `src/actions/inventory.js`, `src/lib/messaging.js` |
| **No-Optional-Keys Safe Launch** | When `ESIGN_PROVIDER` is blank, never silently fakes `MOCK` — shows a clear message guiding staff to **1-Click Print & Offline Wet-Sign Upload** | `src/lib/esign.js`, `AgreementPreviewModal.js` |
| **Configurable Dealer Sign Mode** | `DEALER_SIGN_MODE=AUTO_STAMP` (default: 1 Customer OTP + Hariram stamp) or `DUAL_PARTY` (Customer + Dealer OTP, with matching provider workflow) | `src/lib/esign.js`, `.env.example`, `render.yaml` |
| **1-Tap Re-Send Signing Link** | Creates a fresh session on `REJECTED`, `EXPIRED`, or `FAILED` agreements, clears errors, updates `auditTrail.resendCount`, and offers WhatsApp/Copy Link | `src/actions/agreements.js`, `AgreementPreviewModal.js` |
| **Leegality & Signzy Webhook Ready** | Supports **paid custom header / HMAC-SHA256** (`ESIGN_WEBHOOK_SECRET`) **AND Leegality Basic plan native `mac` HMAC-SHA1** (`LEEGALITY_PRIVATE_SALT`); fails closed when unconfigured; fetches PDF + audit trail via Document Details API (`v3.3` `/document/details` or `LEEGALITY_DETAILS_URL` override) before short-lived CDN links expire; strictly idempotent (ignores retries, never downgrades `COMPLETED`/`OFFLINE_SIGNED`) | `src/lib/esign.js`, `src/app/api/esign/webhook/route.js` |
| **Mock Sandbox Guard** | `/esign/mock/[id]` & `/api/esign/mock` require `ADMIN` session **and** fail closed (`404`/`403`) whenever `ESIGN_PROVIDER !== 'MOCK'` | `src/app/esign/mock/[id]/page.js`, `src/app/api/esign/mock/route.js` |
| **e-Sign Cost & Savings Meter** | Tracks monthly customer e-Sign spend (`NEXT_PUBLIC_ESIGN_UNIT_COST`, default `₹25`) vs. ₹0 saved on Dealer bypasses | `src/app/inventory/page.js`, `src/actions/agreements.js`, `src/actions/health.js` |

---

## D. Automated Messaging (WhatsApp Cloud API & MSG91 SMS)

| Feature | What It Does | Main File(s) |
|---|---|---|
| **EN & ગુજરાતી Messages** | Bilingual builders for `BOOKING_TOKEN`, `PURCHASE`, `SALE`, `ESIGN_LINK`, and `TransactionReceiptModal` | `src/lib/messaging.js`, `TransactionReceiptModal.js` |
| **Meta Graph API `v27.0`** | Replaced sunset `v20.0` with env-configurable `WHATSAPP_GRAPH_VERSION` (defaults to **`v27.0`**) | `src/lib/messaging.js`, `.env.example`, `render.yaml` |
| **Meta Utility Template Support** | Supports `WHATSAPP_TEMPLATE_BOOKING_TOKEN`, `WHATSAPP_TEMPLATE_PURCHASE`, `WHATSAPP_TEMPLATE_SALE`, `WHATSAPP_TEMPLATE_ESIGN_LINK` with exact `{{1}}`–`{{4}}` parameters wired at every caller (falls back to free-form text / Test Mode when blank) | `src/lib/messaging.js`, `agreements.js`, `inventory.js`, `tokens.js`, `webhook/route.js` |
| **Test Mode (`DRY_RUN`) + Manual Fallback** | When gateway keys are blank, safely logs `QUEUED` in `MessageLog` while keeping 1-tap `wa.me/91...` and `sms:+91...` manual share links 100% functional | `src/lib/messaging.js`, `TransactionReceiptModal.js` |
| **Indian Mobile Normalization** | Uniformly cleans 10-digit, leading-`0` 11-digit, and `+91`/`91` 12-digit numbers with zero double-`91` bugs | `src/lib/messaging.js`, `TransactionReceiptModal.js` |
| **Deduplication & 1-Click Retry** | Cross-channel dedupe prevents duplicate customer messages; failed sends appear in `/health` and `/agreements` with 1-click retry + 10s cooldown | `src/lib/messaging.js`, `src/actions/health.js`, `AgreementsClient.js` |
| **MSG91 / Webhook SMS Ready** | Optional SMS fallback via `MSG91_AUTH_KEY` + `MSG91_DEFAULT_TEMPLATE_ID` or `SMS_WEBHOOK_URL` | `src/lib/messaging.js` |

---

## E. Repeat Car Buy-Back & Accounting Data Integrity

| Feature | What It Does | Main File(s) |
|---|---|---|
| **Repeat Buy-Back Isolation** | `Vehicle.registration` uses non-unique `@@index([registration])`. Blocks duplicate **`IN_STOCK`** entries (normalized: `gj-05 ab 1234` === `GJ05AB1234`) while allowing re-buying **`SOLD`** cars with 100% isolated costs, repairs, tokens, agreements, and profit | `prisma/schema.prisma`, `src/actions/inventory.js`, `src/actions/syncVehicle.js`, `src/lib/validations.js` |
| **Exact `Decimal` Math (`₹0.00` Drift)** | Uses `decimal.js` across `math.js`, `amountHelper.js` (fixed `'0.14l'` float bug + `'cr'`), `paymentParser.js`, `cashBasis.js`, `vehicleAccounting.js`, and `allocateShares()` exact remainder allocation for partner splits | `src/lib/math.js`, `src/lib/vehicleAccounting.js`, `src/actions/profit.js`, `src/actions/syncVehicle.js` |
| **IST Timezone Standardization** | Strict `getIstYearMonth()`, `getIstMonthBounds()`, `getIstDayBounds()`, and regex cookie guard across all financial screens & exports (safe across New Year midnight on UTC servers) | `src/lib/monthHelper.js`, `profit.js`, `history.js`, `accounts.js`, `rojmel.js`, `inventory.js`, `expenses.js`, `export.js` |
| **Concurrency & Race Guards** | `pg_advisory_xact_lock` (duplicate reg + draft dedupe), atomic `updateMany` (`sellVehicle`, `forfeitToken`, `reactivateToken`, `deleteToken`), and `FOR UPDATE` row locks on settlement/edit flows | `src/actions/inventory.js`, `src/actions/tokens.js`, `src/actions/agreements.js`, `src/actions/profit.js`, `src/actions/upad.js` |
| **Safe Delete & Last-Admin Protection** | `deleteAccount` checks linked users/tokens; `users.js` blocks deleting/demoting the last remaining `ADMIN`; signed agreements lock `partyType` edits | `src/actions/accounts.js`, `src/actions/users.js`, `src/actions/inventory.js` |
| **Standalone Sync Confirmed** | `src/actions/syncVehicle.js` runs strictly inside PostgreSQL transactions — zero external HTTP calls | `src/actions/syncVehicle.js` |
| **17 Additive Composite/FK Indexes** | Added composite & FK indexes across `Vehicle`, `Expense`, `Transaction`, `VehicleToken`, `VehicleAgreement`, and `MessageLog` *(apply via reviewed SQL diff before prod scale)* | `prisma/schema.prisma` |

---

## F. Executive UI/UX, Design System & Accessibility

| Area | What Improved | Main File(s) |
|---|---|---|
| **Design System & Primitives** | Bespoke automotive-fintech theme (pearl canvas `#f6f7f9` light / obsidian `#0b0f17` dark, royal violet `#6d4fc4` accent matching logo), `Plus Jakarta Sans` + `Noto Sans Gujarati` fallback, `.num` (`tabular-nums`), and 12 reusable UI primitives | `src/app/globals.css`, `src/app/layout.js`, `src/components/ui/*` |
| **Floating Obsidian Sidebar & TopBar** | Collapsible desktop rail with clean single-line hover tooltips, mobile bottom nav (max 5 items) + Obsidian More sheet, global month selector, theme toggle, and `Ctrl+K` quick search palette | `src/components/Sidebar.js`, `src/components/TopBar.js`, `src/components/GlobalQuickSearch.js`, `src/components/GlobalMonthSelector.js` |
| **Full-Height `/login`** | Fixed obsidian split-screen desktop layout with zero scroll gap, mobile brand card, Caps Lock warning, password toggle, active-account switcher | `src/app/login/page.js`, `src/app/login/LoginForm.js` |
| **Vehicle Khata Redesign** | Crisp Indian reg-plate pill, days-in-stock heat badge, docs progress meter, agreement pill, Grid/Table toggle, fixed `PURCHASE` badge fallback bug, and lazy-loaded heavy modals | `src/app/inventory/VehicleRowParts.js`, `InventoryClientList.js`, `SoldHistoryClientList.js` |
| **Accounts, Profit & Export Polish** | Standardized Cash/Bank card heights (removed opening-balance clutter), compacted Profit/History summary cards, fixed RSC icon prop error, CA-ready Export Inspector with CSV formula neutralization, branded digital receipt modal | `src/app/profit/ProfitDashboard.js`, `src/app/accounts/*`, `src/app/export/*`, `TransactionReceiptModal.js` |
| **WCAG 2.1 AA & Mobile Polish** | Raised dark-mode text/placeholder contrast (`>=4.5:1`), `16px`/`48px` zoom-safe mobile inputs (`tel`, `email`, `password`, `search`), `dvh` modals, `role="dialog"`/`aria-modal`, `aria-label`s on icon buttons, Escape/focus-restore, `:focus-visible` outlines, plain showroom labels (`Test Mode`, `Print & Sign Mode`, `Fast · No e-Sign`), and split `any`/`maskable` PWA manifest | `globals.css`, `manifest.js`, `ResponsiveModal.js`, `InfoHint.js`, modals, `DocumentUploader.js`, `AgreementsClient.js`, `HealthDashboard.js` |
| **Offline Resilience** | Live connectivity banner + clean `/~offline` page + `NetworkOnly` Workbox rules for private API/PDF/agreement routes | `src/components/NetworkStatusBanner.js`, `src/app/~offline/page.js`, `next.config.mjs` |

---

## G. Security, Privacy & Reliability Hardening

- **Auth & RBAC:** `jose` HS256 pinned JWT, HttpOnly/SameSite=Lax cookies, `bcryptjs` + valid 60-char runtime dummy timing hash, login brute-force rate limiting, strict `src/proxy.js` + internal `requireAdmin`/`requireAuth` checks on Server Actions & APIs, password hashes scrubbed from `/users`.
- **HTTP Security Headers:** `Strict-Transport-Security` (HSTS), `Content-Security-Policy` (no `unsafe-eval` in prod, `frame-ancestors 'self'`, allows R2 PUT & Leegality/Signzy frames), `X-Frame-Options: SAMEORIGIN`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`.
- **SSRF & Privacy (UIDAI):** Strict HTTPS external-URL guard in webhook (`isSafeExternalHttpsUrl`), `MaskedIdRefSchema`, `redactRawGovIds()`, and `sanitizeAuditObject()` — raw 12-digit Aadhaar numbers and short-lived CDN URLs are stripped/rejected everywhere.
- **Structured Logging & Audit Trail:** `src/lib/auditLog.js` emits redacted single-line JSON `AUDIT` & `ERROR` logs + `toFriendlyErrorMessage()` (hides raw `P2002`/`ECONNREFUSED`/SQL stacks from users). Removed leftover debug `console.log` in `expenses.js`.
- **Timeouts Everywhere:** `src/lib/fetchWithTimeout.js` wraps all 11 external `fetch()` calls (`10–15s`); `AbortSignal.timeout(15_000)` added to all R2 SDK calls.
- **Health & Readiness Fixes:** Fixed `ReferenceError: d is not defined` crash and fake `isDailyBackupHealthy = true` in `src/actions/health.js`; added cached `GET /api/ping?check=ready` DB probe (`503` if DB down, zero secrets) while keeping plain `GET`/`HEAD /api/ping` instant.
- **Secret Scanning:** `scripts/check-secrets.mjs` scans all tracked files (latest: **211 files, 0 hardcoded secrets**).

---

## H. Backups, Disaster Recovery, CI/CD & Documentation

| File | Purpose |
|---|---|
| `.github/workflows/ci.yml` | PR/push CI gate: `npm ci` → `check-secrets.mjs` → `prisma validate && generate` → advisory `lint` → `test:math` + `qa-suite.mjs` + `verify-phase2.mjs` → `next build` |
| `.github/workflows/nightly-backup.yml` | Daily `2:00 AM IST` (`20:30 UTC`) PostgreSQL 18 backup to R2 using GitHub Secrets only |
| `backup-job/backup.sh` | Hardened: `set -euo pipefail`, env checks, `trap` cleanup, non-empty `-s`, `pg_restore --list`, `.sha256` sidecar upload, 30-day (min-7) retention pruning |
| `backup-job/restore.sh` | Dry-run safe by default; checksum + TOC check; requires explicit `--confirm-target`; prints row counts |
| `backup-job/r2-manifest.mjs` | Closes the R2 binary gap: inventories `vehicles/` files + optional `--mirror --confirm-mirror` to secondary bucket |
| `render.yaml` | Deterministic `npm ci && npm run build`, zero hardcoded secrets, all live-API env vars declared (`sync: false` for secrets) |
| `scripts/qa-math.mjs` | 10/10 automated financial math, buy-back isolation, IST boundary & PDF compliance checks (`npm run test:math`) |
| `scripts/qa-suite.mjs` | 24/24 security, RBAC, data-integrity, reliability, backup & live-API readiness regression checks |
| `scripts/verify-phase2.mjs` | 8/8 PDF generation, dossier, R2 key guard, messaging & mock fail-closed smoke checks |
| `docs/ARCHITECTURE.md` | Tech stack, folder map, Mermaid ER diagram, R2 key layout, plug-in guide |
| `docs/DEPLOYMENT_AND_MAINTENANCE.md` | Env var names, branching/release/rollback, Prisma v7 safe migration workflow, key rotation |
| `docs/DISASTER_RECOVERY.md` | RTO/RPO, DB restore drill, R2 Bucket Lock guidance, zero-cost alerting |
| `docs/OWNER_QUICK_GUIDE.md` | 1-page non-technical showroom guide for Bhavdipbhai & staff |
| `docs/WEBIOX_QC_SIGN_OFF.md` | Full 36/36 Webiox QC checklist (`31 PASS · 4 MANUAL-PROD · 1 DEFERRED`) |

---

## Remaining Steps to Go 100% Live

See the full copy-paste playbook in [`docs/GO_LIVE_RUNBOOK.md`](GO_LIVE_RUNBOOK.md).

### Batch 1 & Batch 2 Additions Completed (Dec 29, 2026)
- **Photo Quality Gate & Safe Auto-Crop** wired into `DocumentUploader.js` (`Check On / Off` toggle + `Upload Anyway` override).
- **1-Tap Google Drive Mirror** button & badge inside `VehicleRepairsAndDocs.js`.
- **Live Duplicate-Expense Warning** inside `ExpenseForm.js` (Admin-only, debounced `450ms`).
- **Daily Closing Lock** extended across `expenses.js`, `inventory.js`, `tokens.js`, `upad.js`, and `accounts.js`.
- **Auto-Send Signed PDF** on first `COMPLETED` Leegality webhook callback (`META_CLOUD_DOC` + fallback).
- **1-Tap `Send PDF` (Resend Signed PDF)** action & button on `/agreements`.
- **Read-Only `Check WA Templates`** approval status checker inside `/health` (`WHATSAPP_WABA_ID`).
- **Smart RC Paste Auto-Fill** (`parseRcText()`) inside `AddVehicleModal.js` Step 1.

### Developer (Render / Cloudflare / GitHub)
1. Paste the **Cloudflare R2 CORS JSON** (`PUT`, `Content-Type`, `ExposeHeaders: ["ETag"]`) and configure **R2 Bucket Lock** on `vehicles/*/agreements/`.
2. Verify **Render env vars**: `ESIGN_PROVIDER` left **blank** until Leegality is live (never `MOCK`), `NEXT_PUBLIC_APP_URL`, `SHOWROOM_PHONE_1`, `SHOWROOM_PHONE_2`, and all R2/JWT vars set.
3. Preview & apply additive indexes SQL:
   ```bash
   npx prisma migrate diff --from-config-datasource --to-schema=prisma/schema.prisma --script > prisma/pending-indexes.sql
   ```
4. Trigger `.github/workflows/nightly-backup.yml` once manually and verify one dry-run with `./backup-job/restore.sh <latest.dump>`.
5. Test on a real **Android Chrome & iPhone Safari** device (360–390px, camera snap, Gujarati share, PDF print iframe, PWA install).

### Client / Bhavdipbhai (When Ready for Live Paid APIs)
1. Confirm exact header phone numbers (`SHOWROOM_PHONE_1` / `SHOWROOM_PHONE_2`).
2. Complete **Leegality KYB** + credits; plug in `LEEGALITY_AUTH_TOKEN`, `LEEGALITY_WORKFLOW_ID`, `LEEGALITY_PRIVATE_SALT`, `LEEGALITY_DETAILS_URL` (if v3.3), and add `https://<domain>/api/esign/webhook` in the Leegality workflow dashboard.
3. Complete **Meta WhatsApp Business** verification + dedicated number; approve the 4 Utility templates (`booking_token_confirmation`, `purchase_confirmation`, `deal_completion_confirmation`, `esign_remote_link`); plug in `WHATSAPP_CLOUD_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_GRAPH_VERSION=v27.0`, and `WHATSAPP_TEMPLATE_*`.
4. *(Optional)* Complete **TRAI DLT + MSG91** only if automated SMS fallback is desired.
