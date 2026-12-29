# Hariram Motors ERP — Final Go-Live Runbook (Batch 3)

> **Scope:** Standalone `ACCOUNTING-SOFTWARE` (Next.js 16 · Prisma 7 · PostgreSQL 18 · Cloudflare R2).  
> **Safety rules:** Never commit `.env`, secrets, tokens, DB URLs, or raw 12-digit Aadhaar numbers. Always push to **`backup/main`** (never `origin` without approval).

---

## Step 1 — Clean Untracked Files, Verify & Push to `backup/main`

1. Move or delete the untracked folder `ACCOUNTING-SOFTWARE/ACCOUNTING-SOFTWARE client code/` so old unhardened files are never accidentally committed.
2. Keep `public/WhatsApp Image 2026-12-18 at 10.25.36 AM.jpeg` excluded from Git.
3. Run the full verification & push gate from `E:\hariram motor\phase 2\ACCOUNTING-SOFTWARE`:

```powershell
npm run test:math
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
node scripts/qa-suite.mjs
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
node scripts/verify-phase2.mjs
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
node scripts/check-secrets.mjs
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
npm run build
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

git add -A -- . ':!public/WhatsApp Image 2026-12-18 at 10.25.36 AM.jpeg' ':!ACCOUNTING-SOFTWARE client code'
git commit -m "feat(phase2): complete Batch 1 & 2 (quality gate, Drive mirror button, duplicate warning, closing locks, auto-send signed PDF, resend PDF, WA template check, RC paste auto-fill) and Go-Live runbook"
git push backup HEAD:main
```

---

## Step 2 — Safe Additive PostgreSQL Schema Update

Adds **`DailyClosing`**, **`AuditLog`**, and the **17 composite/FK indexes** — zero destructive changes.

```powershell
# 1. Validate local schema
npx prisma validate
npx prisma generate

# 2. Preview exact SQL diff against production DB (READ-ONLY — zero writes)
npx prisma migrate diff --from-config-datasource --to-schema=prisma/schema.prisma --script > prisma/pending-batch3.sql

# 3. Inspect prisma/pending-batch3.sql — confirm ZERO DROP TABLE / DROP COLUMN statements!
# 4. Run during off-hours (2:00 AM–6:00 AM IST) AFTER taking a fresh backup:
npx prisma db push
```

> Delete `prisma/pending-batch3.sql` afterwards or keep it untracked if it's only for review.

---

## Step 3 — Cloudflare R2 CORS & Bucket Lock

1. **Cloudflare Dashboard → R2 → your docs bucket (`hariram-motor-backups` or `R2_DOCS_BUCKET_NAME`) → Settings → CORS Policy → Edit:**
   Replace `https://your-accounting-domain.onrender.com` with your live Render URL (plus `http://localhost:3000` for local testing):

```json
[
  {
    "AllowedOrigins": [
      "https://your-accounting-domain.onrender.com",
      "http://localhost:3000"
    ],
    "AllowedMethods": ["GET", "PUT", "HEAD"],
    "AllowedHeaders": ["Content-Type"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3600
  }
]
```

2. **R2 Bucket Lock (protects signed legal PDFs against accidental delete/overwrite):**
   - **Settings → Bucket Lock Rules → Add Rule**
   - Prefix: `vehicles/` (or `vehicles/*/agreements/` if using per-prefix rules)
   - Retention: your preferred legal period (e.g., 5–7 years for signed agreements) — **test on a non-production prefix first**, because locked objects cannot be deleted before retention expires.

---

## Step 4 — Render Environment Variables Check

Verify inside **Render Dashboard → `ACCOUNTING-SOFTWARE` → Environment**:

| Variable | Value Guidance |
|---|---|
| `NODE_ENV` | `production` |
| `DATABASE_URL` | Linked to Render PostgreSQL 18 (`hariram-motor-db-v2`) |
| `JWT_SECRET_KEY` | Strong random secret (≥ 32 chars) |
| `NEXT_PUBLIC_APP_URL` | Exact `https://...` live URL (no trailing slash) |
| `SHOWROOM_PHONE_1`, `SHOWROOM_PHONE_2` | Confirm exact printed digits with Bhavdipbhai |
| `R2_ACCOUNT_ID`, `R2_BUCKET_NAME`, `R2_S3_ENDPOINT`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | Existing Cloudflare R2 bucket & token |
| `ESIGN_PROVIDER` | **Leave BLANK until Leegality KYB is live** (NEVER `MOCK` in production!) |
| `DEALER_SIGN_MODE` | `AUTO_STAMP` (default) or `DUAL_PARTY` |
| `WHATSAPP_GRAPH_VERSION` | `v27.0` |

Verify health immediately after deploy:
- `GET https://<domain>/api/ping` → `200 OK`
- `GET https://<domain>/api/ping?check=ready` → `{"ok":true,"db":"up",...}`

---

## Step 5 — Nightly Backup & Restore Drill

1. GitHub repo → **Actions → Nightly Backup → Run workflow** (confirm green check).
2. Download the newest `backup-*.dump` + `.sha256` from `/health` (or R2) and run a **safe dry-run**:
   ```bash
   ./backup-job/restore.sh ./backup-YYYY-MM-DD_HH-MM.dump
   ```
3. Inventory R2 vehicle documents:
   ```bash
   node backup-job/r2-manifest.mjs --upload-manifest
   ```

---

## Step 6 — Free Monitoring Alerts

1. **UptimeRobot (free tier):**
   - `GET https://<domain>/api/ping` every 5 min (keep-alive + downtime alert)
   - `GET https://<domain>/api/ping?check=ready` every 15 min (alerts if DB goes down)
2. **GitHub Actions notifications:** Settings → Notifications → Actions → Email on failure.

---

## Step 7 — Real Phone QA Checklist (Android Chrome & iPhone Safari, 360–390px)

- [ ] Login screen fits cleanly with no scroll gap; password toggle & Caps Lock warning work.
- [ ] Bottom nav shows `Ledger · Inventory · Expenses · Capital · More` with no clipping.
- [ ] Add Vehicle (Customer): Smart RC Paste Auto-Fill works, Photo Quality Gate catches blurry/dark photo + `Upload Anyway` overrides cleanly, Purchase Bill-Book PDF prints crisp Gujarati text.
- [ ] Vehicle Details: **Complete RTO Packet (PDF)** downloads/shares cleanly; **Google Drive Mirror** shows clear badge/message.
- [ ] Expenses: Live duplicate-expense warning appears on matching amount/date/description (Admin only); Daily Closing Lock blocks back-dated edits after locking a test day (unlock afterwards!).
- [ ] Agreements Hub: **Send PDF** opens manual WhatsApp fallback cleanly when Meta keys are unset.
- [ ] `/health`: **Check WA Templates** returns clean status pills without exposing secrets.

---

## Step 8 — Turning On Live Paid APIs (When Bhavdipbhai Is Ready)

### A. Leegality Aadhaar e-Sign
Set in Render:
- `ESIGN_PROVIDER=LEEGALITY`
- `LEEGALITY_AUTH_TOKEN`, `LEEGALITY_WORKFLOW_ID`, `LEEGALITY_PRIVATE_SALT`
- `LEEGALITY_DETAILS_URL` (e.g. `https://app1.leegality.com/api/v3.3/document/details` if using v3.3)
- `LEEGALITY_VIRTUAL_PROFILE_ID` *(optional Email-OTP fallback)*
- `ESIGN_WEBHOOK_SECRET` *(random ≥ 32 chars)*
- Register webhook URL in Leegality dashboard: `https://<domain>/api/esign/webhook`

### B. Meta WhatsApp Cloud API (`v27.0`)
Set in Render:
- `WHATSAPP_CLOUD_TOKEN` (permanent System User token)
- `WHATSAPP_PHONE_NUMBER_ID`
- `WHATSAPP_WABA_ID`
- `WHATSAPP_TEMPLATE_BOOKING_TOKEN`, `WHATSAPP_TEMPLATE_PURCHASE`, `WHATSAPP_TEMPLATE_SALE`, `WHATSAPP_TEMPLATE_ESIGN_LINK`, `WHATSAPP_TEMPLATE_DUE_REMINDER`
- Open **`/health` → Check WA Templates** and confirm all templates show **`APPROVED`**.
- **Bonus:** Once approved, signed PDFs auto-send on Leegality completion AND the **`Send PDF`** button on `/agreements` sends real PDF attachments!

### C. Optional Google Drive Mirror & MSG91 SMS
- **Google Drive Mirror:** `GOOGLE_DRIVE_APPS_SCRIPT_URL`, `GOOGLE_DRIVE_APPS_SCRIPT_SECRET` (preferred for consumer Gmail quota)
- **MSG91 SMS Fallback:** `MSG91_AUTH_KEY`, `MSG91_DEFAULT_TEMPLATE_ID` (requires TRAI DLT)
