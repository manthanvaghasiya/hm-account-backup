# Hariram Motors ERP — Disaster Recovery & Reliability Runbook

> **Scope:** `ACCOUNTING-SOFTWARE` (PostgreSQL 18 + Cloudflare R2 + Next.js App Router).  
> **Security rule:** Never paste secrets, DB passwords, API keys, or raw 12-digit ID numbers into tickets, chat, or git.

## 1. Recovery Objectives (RTO / RPO)

| Component | Backup Mechanism | RPO (Max Data Loss) | RTO (Restore Time) |
|---|---|---|---|
| **PostgreSQL database** | Nightly GitHub Actions `pg_dump -F c` (`2:00 AM IST` / `20:30 UTC`) + `.sha256` sidecar uploaded to R2 (`backup-*.dump`) | **≤ 24 hours** (plus Render DB built-in point-in-time recovery if upgraded) | **15–30 minutes** |
| **Cloudflare R2 documents** (`vehicles/` KYC, RC, signed PDFs) | **NOT covered by `pg_dump`.** Configure **Cloudflare R2 Bucket Lock retention rules** + periodic `r2-manifest.mjs` / off-account mirror | **~0** against accidental delete/overwrite with Bucket Lock; **24h** with daily mirror | **15–45 minutes** |
| **Application code & config** | GitHub repo (`backup/main`) + Render environment variables | **~0** | **5–10 minutes** |

## 2. Automated Backup Guarantees (`backup-job/backup.sh`)

- Uses `set -euo pipefail` — fails immediately on missing env vars, `pg_dump` errors, or R2 upload failures so GitHub Actions marks the run **failed**.
- Cleans up temporary `/tmp/backup-*.dump` and `.sha256` files via `trap ... EXIT`.
- Verifies dump is non-empty (`-s`) and readable (`pg_restore --list`).
- Computes and uploads a sibling `backup-YYYY-MM-DD_HH-MM.dump.sha256` integrity checksum.
- Applies R2 retention cleanup (`BACKUP_RETENTION_DAYS=30`, always keeping at least `BACKUP_MIN_KEEP=7` newest snapshots) so storage stays within Cloudflare R2's 10 GB free tier.

## 3. Step-by-Step PostgreSQL Restore Drill

> **Never** restore directly over production without first restoring to a **fresh staging / replacement database** and verifying row counts and ledger totals.

1. **Download latest snapshot + checksum** from `/health` (Admin only) or Cloudflare R2 (`backup-YYYY-MM-DD_HH-MM.dump` and matching `.sha256`).
2. **Dry-run verify (safe, zero DB writes):**
   ```bash
   ./backup-job/restore.sh ./backup-YYYY-MM-DD_HH-MM.dump
   ```
   Confirms non-empty file, matching SHA-256 checksum, and valid `pg_restore --list` archive entries.
3. **Provision or select the clean target PostgreSQL 18 database** and export `TARGET_DATABASE_URL` in your shell (never commit it).
4. **Execute live restore (explicit flag required):**
   ```bash
   TARGET_DATABASE_URL="postgresql://..." ./backup-job/restore.sh ./backup-YYYY-MM-DD_HH-MM.dump --confirm-target
   ```
5. **Verify financial & relational integrity:**
   - Check the printed row counts for `Account`, `Expense`, `MessageLog`, `Partnership`, `Transaction`, `User`, `Vehicle`, `VehicleAgreement`, `VehicleModel`, `VehicleToken`.
   - Point a staging app instance at the restored DB and verify:
     - `/accounts` balance sum matches expected cash/bank liquidity (`balanceCheck.js`, `₹0.00` unexplained drift).
     - `/profit` cash-basis profit matches the latest CA export.
     - `/agreements` opens a sample signed PDF cleanly.
6. **Cut over `DATABASE_URL` on Render** only after staging passes, then verify `GET /api/ping?check=ready` returns `{"ok":true,"db":"up",...}`.

*(Note: `scripts/migrate-to-new-db.js` is a deprecated legacy JSON importer kept only for historical reference. Always use `backup-job/restore.sh` with `.dump` archives for DR.)*

## 4. Closing the R2 Binary Backup Gap (KYC Photos & Signed PDFs)

`pg_dump` backs up metadata keys (`fileKey`, `signedPdfKey`, `unsignedPdfKey`), **not** the actual files stored in Cloudflare R2 under `vehicles/`.

### Recommended Setup (Zero/Low Cost)
1. **Configure Cloudflare R2 Bucket Lock retention rules** in the Cloudflare R2 Dashboard (e.g., lock objects under `vehicles/*/agreements/` against accidental overwrite or deletion for your legal retention period). *(Note: Cloudflare R2 does not natively implement S3 Object Versioning via the S3 API.)*
2. **Generate a searchable object manifest** periodically:
   ```bash
   node backup-job/r2-manifest.mjs --upload-manifest
   ```
   Saves `manifests/r2-manifest-YYYY-MM-DD.json` inside your R2 bucket (total files, byte sizes, ETags, timestamps).
3. **Optional Secondary Bucket Mirror** (recommended once a second bucket `R2_MIRROR_BUCKET_NAME` exists):
   ```bash
   # Safe dry-run first:
   R2_MIRROR_BUCKET_NAME="hariram-docs-mirror" node backup-job/r2-manifest.mjs --mirror
   # Copy missing/changed objects:
   R2_MIRROR_BUCKET_NAME="hariram-docs-mirror" node backup-job/r2-manifest.mjs --mirror --confirm-mirror
   ```
4. **Recovery check:** After any restore, spot-check 3 recent `Vehicle.uploadedDocs` and 2 `COMPLETED`/`OFFLINE_SIGNED` `VehicleAgreement` PDFs in `/inventory` and `/agreements`.

## 5. Zero-Cost Monitoring & Alerting Setup

| Signal | Tool (Free Tier) | Endpoint / Trigger | Action |
|---|---|---|---|
| **Uptime / Keep-Alive** | UptimeRobot (5 min) + cron-job.org (10 min) | `GET https://<domain>/api/ping` (fast plain-text `200 OK`, zero DB load) | Email/SMS alert after 2 consecutive failures |
| **Database Readiness** | UptimeRobot / synthetic check (10–15 min) | `GET https://<domain>/api/ping?check=ready` (cached 5s, returns `503` if DB down; zero secrets exposed) | Page admin if `ok:false` or HTTP `503` |
| **Nightly Backup Failure** | GitHub Actions notifications | `.github/workflows/nightly-backup.yml` (Settings → Notifications → Actions) | Immediate email on workflow failure |
| **Deploy & Crash Alerts** | Render Dashboard | Web service deploy / health check failure notifications | Immediate email on bad deploy or crash loop |
| **App Diagnostics** | `/health` (Admin only) | Live PostgreSQL size, R2 backup age (`<=36h`), R2 docs capacity (`80%` warning), failed `MessageLog` queue + 1-click retry | Weekly owner check |

## 6. Quarterly DR Checklist

- [ ] Verify latest nightly backup in `/health` is `< 24h` old and `.sha256` sidecar exists in R2.
- [ ] Run `./backup-job/restore.sh <latest.dump>` (dry-run) to confirm archive integrity.
- [ ] Run `node backup-job/r2-manifest.mjs --upload-manifest` to confirm R2 docs inventory.
- [ ] Confirm GitHub Actions failure emails and UptimeRobot alerts reach the active owner email.
- [ ] Run `node scripts/qa-suite.mjs`, `npm run test:math`, and `node scripts/check-secrets.mjs` before each release.
