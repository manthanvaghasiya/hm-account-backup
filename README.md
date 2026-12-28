# Hariram Motors — Accounting & Deal-Management ERP

Production Next.js 16 (App Router) + PostgreSQL 18 (Prisma 7) + Cloudflare R2 dealership ERP for **Hariram Motors, Surat**.

## Documentation & Handover Pack

- [Complete A-to-Z Update Summary](docs/COMPLETE_UPDATE_SUMMARY.md) — Single master summary of every feature, fix, test, and pending go-live step
- [Architecture Guide](docs/ARCHITECTURE.md) — Stack, folder map, Mermaid ER diagram, R2 key layout, PDF/e-Sign plug-in guide
- [Deployment & Maintenance](docs/DEPLOYMENT_AND_MAINTENANCE.md) — Render env vars, CI/CD, Prisma v7 safe migration workflow, key rotation, rollback
- [Disaster Recovery Runbook](docs/DISASTER_RECOVERY.md) — RTO/RPO, nightly backup guarantees, `restore.sh` drill, R2 gap closure, zero-cost alerting
- [Owner & Staff Quick Guide](docs/OWNER_QUICK_GUIDE.md) — 1-page non-technical showroom guide (Customer vs Dealer, Wet-Sign, Dossier PDF, Rojmel)
- [Webiox 36/36 QC Sign-Off](docs/WEBIOX_QC_SIGN_OFF.md) — Full 6-pillar quality control checklist

## Local Development & Verification

```bash
npm ci
npx prisma generate
npm run dev

# Verification suites (zero DB mutations)
node scripts/check-secrets.mjs
npm run test:math
node scripts/qa-suite.mjs
node scripts/verify-phase2.mjs
npm run build
```

## Cloudflare R2 Bucket Lock Rules & Backup

The nightly cron job (`.github/workflows/nightly-backup.yml` → `backup-job/backup.sh`) runs `pg_dump` to back up **PostgreSQL tables and metadata only** (including `Vehicle`, `Transaction`, `VehicleAgreement`, and `MessageLog`) with a `.sha256` integrity sidecar and 30-day (min-7) retention.

Binary files stored inside Cloudflare R2 (`vehicles/*/docs/*` KYC/RC images and `vehicles/*/agreements/*.pdf` signed agreements) are **not** included in `pg_dump`.

> **Important:** Cloudflare R2 does **not** natively implement S3 Object Versioning via the S3 API. Do not rely on S3 versioning flags for R2 buckets.

To protect signed legal PDFs and uploaded KYC documents:

1. Configure **Cloudflare R2 Bucket Lock retention rules** in the Cloudflare Dashboard (e.g., lock objects under `vehicles/*/agreements/` against accidental overwrite or deletion for your legal retention period).
2. Run `node backup-job/r2-manifest.mjs --upload-manifest` periodically (and optionally `--mirror --confirm-mirror` to a secondary backup bucket or off-account `rclone` archive).
3. Keep `R2_BUCKET_NAME` / `R2_DOCS_BUCKET_NAME` private (never attach a public custom domain).
4. Use **System Health → Clean Temp (>24h)** periodically to remove abandoned unreferenced files under `vehicles/pending/` without touching any linked vehicle document or signed agreement.
