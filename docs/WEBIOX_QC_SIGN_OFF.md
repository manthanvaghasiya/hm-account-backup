# Webiox 36/36 Quality Control Sign-Off — Hariram Motors ERP

Audit date: `2026-12-26` | Scope: `ACCOUNTING-SOFTWARE` (`phase2-dev`, pre-release handover).  
Status key: **`PASS`** (verified in code/tests/build) · **`MANUAL-PROD`** (needs live Render/device/provider check) · **`DEFERRED`** (optional future upgrade).

## Pillar 01 — Calculation Accuracy (6/6)
| # | Check | Evidence | Status |
|---|---|---|---|
| 1 | Calculation accuracy (IEEE-754 safe) | `src/lib/math.js` (`decimal.js`), `src/lib/amountHelper.js`, `npm run test:math` (10/10) | **PASS** |
| 2 | Business rules (cash basis, Udhar, tokens) | `src/lib/cashBasis.js`, `vehicleAccounting.js`, `qa-math.mjs`, `qa-suite.mjs` | **PASS** |
| 3 | Financial compliance (remainder & GST/display) | `allocateShares()` exact remainder allocation across `profit.js`, `inventory.js`, `syncVehicle.js`, `ProfitDashboard.js` | **PASS** |
| 4 | Unit/integration math tests | `scripts/qa-math.mjs` (10/10 PASS, `exit 0`) | **PASS** |
| 5 | Repeat buy-back deal isolation | Non-unique `@@index([registration])`, normalized dup lock, isolated cycles verified in `qa-math.mjs` | **PASS** |
| 6 | IST timezone month boundaries | `src/lib/monthHelper.js` (`getIstDayBounds`, strict cookie regex), New Year midnight tests PASS | **PASS** |

## Pillar 02 — Data Integrity (6/6)
| # | Check | Evidence | Status |
|---|---|---|---|
| 7 | Database architecture & indexes | `prisma/schema.prisma` (non-unique reg index, zero `Float` currency, +17 composite/FK indexes added) | **PASS** |
| 8 | Data validation (server-side Zod) | `src/lib/validations.js` (`AddVehicleSchema`, `SellVehicleSchema`, `AddExpenseSchema`, `MaskedIdRefSchema`) | **PASS** |
| 9 | Transaction integrity & concurrency | `prisma.$transaction`, `FOR UPDATE` row locks, `pg_advisory_xact_lock`, atomic `updateMany` | **PASS** |
| 10 | Clean data layer & reusability | Shared `normalizeRegistration`, `vehicleAccounting.js`, `r2Storage.js` helpers | **PASS** |
| 11 | Orphan R2 / signed PDF safety | Cleanup on DB failure, `COMPLETED`/`OFFLINE_SIGNED` overwrite & delete locks | **PASS** |
| 12 | Production schema migration sync | `prisma/migrations/` diff pending manual review on prod (`docs/DEPLOYMENT_AND_MAINTENANCE.md`) | **MANUAL-PROD** |

## Pillar 03 — Security (6/6)
| # | Check | Evidence | Status |
|---|---|---|---|
| 13 | Authentication & session hardening | `jose` HS256 pinned, HttpOnly/SameSite=Lax, `bcryptjs`, dummy timing hash, rate limiting | **PASS** |
| 14 | Authorization & RBAC matrix | `src/proxy.js` + `requireAdmin`/`requireAuth` on Server Actions & API routes; `307 /login` verified live | **PASS** |
| 15 | Data encryption & privacy (UIDAI) | HTTPS/HSTS, `redactRawGovIds`, `MaskedIdRefSchema`, zero raw 12-digit IDs, password hashes scrubbed | **PASS** |
| 16 | API, upload, SSRF & header security | MIME-derived R2 keys, magic-byte check, CSP/HSTS/XFO/nosniff verified live on `/login`, SSRF HTTPS guard | **PASS** |
| 17 | Audit logs & secret hygiene | `src/lib/auditLog.js` JSON audit events + `check-secrets.mjs` (200 files, 0 secrets) | **PASS** |
| 18 | Production env (`ESIGN_PROVIDER` blank) | Local `.env.local` had `MOCK`; confirm Render prod leaves `ESIGN_PROVIDER` blank until live | **MANUAL-PROD** |

## Pillar 04 — Reliability (6/6)
| # | Check | Evidence | Status |
|---|---|---|---|
| 19 | Zero silent failures & friendly errors | Fixed `health.js` `ReferenceError` & fake backup success; `toFriendlyErrorMessage()` + redacted JSON logs | **PASS** |
| 20 | API timeouts & No-Optional-Keys mode | `fetchWithTimeout.js` on all 11 external `fetch()` calls + `AbortSignal.timeout(15_000)` on R2 SDK | **PASS** |
| 21 | Workflow automation & idempotency | Webhook timing-safe auth, duplicate suppression, `COMPLETED` non-downgrade, `MessageLog` dedupe | **PASS** |
| 22 | Monitoring & readiness probe | `/api/ping` + cached `/api/ping?check=ready` (verified live `200`, `db:"up"`, zero secrets) | **PASS** |
| 23 | Automated backups hardened | `backup-job/backup.sh` (`set -euo pipefail`, `-s`, `pg_restore --list`, `.sha256`, 30d/min-7 retention) | **PASS** |
| 24 | Disaster recovery & live drill | `backup-job/restore.sh`, `r2-manifest.mjs`, `docs/DISASTER_RECOVERY.md` (run 1 staging drill before launch) | **MANUAL-PROD** |

## Pillar 05 — User Experience (6/6)
| # | Check | Evidence | Status |
|---|---|---|---|
| 25 | Design system & tabular typography | `src/components/ui/*` (12 primitives), `globals.css`, `.num`, `Noto Sans Gujarati` fallback | **PASS** |
| 26 | Light/dark WCAG AA contrast | Fixed dark `.text-slate-400` (`#94a3b8`) & dark placeholders (`#8b9bb0`) | **PASS** |
| 27 | Navigation, jargon cleanup & usability | `TopBar`, `Sidebar`, `DealProgressStepper` (`Fast · No e-Sign`), `Test Mode` / `Print & Sign Mode` labels | **PASS** |
| 28 | Responsive / mobile-first (360–1280px) | `16px`/`48px` on all input types, `dvh` modals, `40px` mobile header/month controls, `InfoHint` max-width | **PASS** |
| 29 | Accessibility & PWA manifest | `role="dialog"`, `aria-modal`, `aria-label`s, Escape, focus restore, `:focus-visible`, split `any`/`maskable` manifest (`200`) | **PASS** |
| 30 | Physical device & optional Playwright E2E | No `playwright` npm dep; verify camera snap, Gujarati WhatsApp & print iframe on real Android/iPhone | **MANUAL-PROD** |

## Pillar 06 — Performance & Delivery (6/6)
| # | Check | Evidence | Status |
|---|---|---|---|
| 31 | Application speed & server-only assets | Templates (`sale-bg.png`, `purchase-bg.png`) verified server-only; zero client imports | **PASS** |
| 32 | Database query optimization | Eliminated duplicate `IN_STOCK` query & parallelized 5 queries in `getInventory()` (`Promise.all`) | **PASS** |
| 33 | Scalability roadmap | Composite indexes in `schema.prisma`; running-balance snapshot & streaming export notes in docs | **DEFERRED** |
| 34 | Deployment & CI/CD pipeline | `.github/workflows/ci.yml` + `render.yaml` (`npm ci && npm run build`, zero hardcoded secrets) | **PASS** |
| 35 | Version control & release discipline | `phase2-dev` → PR CI → `backup/main` / `main` → tag `v2.0.0`, rollback documented | **PASS** |
| 36 | Complete handover documentation | `ARCHITECTURE.md`, `DEPLOYMENT_AND_MAINTENANCE.md`, `DISASTER_RECOVERY.md`, `OWNER_QUICK_GUIDE.md`, `README.md` | **PASS** |

**Summary:** `31 PASS` · `4 MANUAL-PROD` (prod schema diff, prod env check, 1 backup/restore drill, physical phone check) · `1 DEFERRED` (50k+ tx materialized snapshots & streaming CSV).
