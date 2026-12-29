# Deployment, CI/CD & Maintenance Playbook

> **Security rule:** Never commit `.env` files, secrets, tokens, DB URLs, or raw 12-digit ID numbers. All values live in Render Dashboard or GitHub Actions Secrets.

## 1. Environment Variables (Names Only)

| Group | Variables | Required for Launch? |
|---|---|---|
| Core | `DATABASE_URL`, `NODE_ENV`, `JWT_SECRET_KEY` (≥32 chars), `NEXT_PUBLIC_APP_URL` | **Yes** |
| Showroom | `SHOWROOM_PHONE_1`, `SHOWROOM_PHONE_2` | Recommended |
| Cloudflare R2 | `R2_ACCOUNT_ID`, `R2_BUCKET_NAME`, `R2_DOCS_BUCKET_NAME`, `R2_S3_ENDPOINT`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_DEFAULT_REGION` | **Yes** |
| e-Sign (Optional) | `ESIGN_PROVIDER` *(leave blank until live — never `MOCK` in prod)*, `DEALER_SIGN_MODE`, `DEALER_SIGNER_NAME`, `DEALER_SIGNER_MOBILE`, `NEXT_PUBLIC_ESIGN_UNIT_COST`, `ESIGN_WEBHOOK_SECRET`, `LEEGALITY_PRIVATE_SALT`, `LEEGALITY_AUTH_TOKEN`, `LEEGALITY_WORKFLOW_ID`, `LEEGALITY_VIRTUAL_PROFILE_ID`, `LEEGALITY_BASE_URL`, `LEEGALITY_DETAILS_URL`, `LEEGALITY_COORD_ORIGIN`, `SIGNZY_API_KEY`, `SIGNZY_BASE_URL`, `SIGNZY_COORD_ORIGIN` | Optional |
| Messaging (Optional) | `AUTO_NOTIFY_CHANNEL`, `AUTO_NOTIFY_LANG`, `WHATSAPP_CLOUD_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_WABA_ID`, `WHATSAPP_GRAPH_VERSION` (`v27.0`), `WHATSAPP_TEMPLATE_BOOKING_TOKEN`, `WHATSAPP_TEMPLATE_PURCHASE`, `WHATSAPP_TEMPLATE_SALE`, `WHATSAPP_TEMPLATE_ESIGN_LINK`, `WHATSAPP_TEMPLATE_DUE_REMINDER`, `WHATSAPP_WEBHOOK_URL`, `WHATSAPP_WEBHOOK_SECRET`, `MSG91_AUTH_KEY`, `MSG91_DEFAULT_TEMPLATE_ID`, `SMS_WEBHOOK_URL`, `SMS_WEBHOOK_SECRET` | Optional |
| Google Drive Mirror (Optional) | `GOOGLE_DRIVE_APPS_SCRIPT_URL`, `GOOGLE_DRIVE_APPS_SCRIPT_SECRET` *(or `GOOGLE_DRIVE_CLIENT_ID`, `GOOGLE_DRIVE_CLIENT_SECRET`, `GOOGLE_DRIVE_REFRESH_TOKEN`)* | Optional |
| Nightly Backup (GitHub Secrets) | `DATABASE_URL`, `R2_ACCOUNT_ID`, `R2_BUCKET_NAME`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | **Yes** |

## 2. Branching, CI & Release Strategy

1. **Daily work:** Branch off `phase2-dev` (never push directly to production `main`).
2. **Backup remote:** Push reviewed work to `backup` (`main` branch on `hm-account-backup.git`).
3. **CI Gate (`.github/workflows/ci.yml`):** Automatically runs on push/PR — `npm ci` → `check-secrets.mjs` → `prisma validate && generate` → `eslint` (advisory until legacy modal Compiler refactor) → `test:math` + `qa-suite.mjs` + `verify-phase2.mjs` → `next build`.
4. **Release:** Merge green PR into `main` → Render deploys `npm ci && npm run build` (`postinstall` runs `prisma generate`) → verify `GET /api/ping?check=ready` returns `{"ok":true,"db":"up",...}` → tag release (`git tag v2.0.0`).
5. **Rollback on Render:** Dashboard → Service → **Events / Deploys** → select last healthy build → **Rollback to this deploy** (RTO < 3 minutes).

## 3. Safe Prisma v7 Schema Migration Workflow

`prisma/migrations/` is intentionally managed via reviewed SQL diffs before running against production PostgreSQL (never blind `db push` on prod):

```bash
# 1. Validate local schema
npx prisma validate && npx prisma generate

# 2. Preview additive SQL diff (read-only against a staging DB or empty shadow DB)
npx prisma migrate diff \
  --from-config-datasource \
  --to-schema prisma/schema.prisma \
  --script > prisma/pending-indexes.sql

# 3. Review SQL (confirm zero DROP TABLE / DROP COLUMN), then apply on staging first
# 4. Apply on production during off-hours (2:00 AM–6:00 AM IST) after fresh backup
```

## 4. Connection Pooling & Multi-Year Scale Guidance

- `src/lib/prisma.js` reuses a global singleton `pg.Pool` (`max: 10`, `idleTimeoutMillis: 30000`, `connectionTimeoutMillis: 15000`).
- If moving to Render multi-instance scaling or serverless hosting, enable **PgBouncer / Render Connection Pooler** and append `?pgbouncer=true&connection_limit=5` (matching host TLS requirements).
- For `>50,000` transactions per account, introduce monthly materialized closing-balance snapshots to replace full-history running totals in `src/actions/accounts.js` (and date-range streaming for `src/actions/export.js`).

## 5. Monthly Maintenance & Key Rotation

- [ ] Check `/health`: DB size vs 1 GB autoscaling threshold, R2 backup age `< 36h`, R2 docs usage `< 80%`, failed message queue = `0`.
- [ ] Click **System Health → Clean Temp (>24h)** to purge abandoned `vehicles/pending/` uploads.
- [ ] Run `npm outdated` and `npm audit --omit=dev`; apply patch/minor upgrades via PR (never blind `npm audit fix --force`, which jumps `prisma` to breaking v8).
- [ ] **Rotate secrets every 90–180 days:** update `JWT_SECRET_KEY` (signs out old sessions cleanly), `ESIGN_WEBHOOK_SECRET` (update provider dashboard simultaneously), and R2 Access Keys (create new → swap in Render + GitHub Secrets → revoke old).
- [ ] Quarterly DR drill per [`docs/DISASTER_RECOVERY.md`](DISASTER_RECOVERY.md).
