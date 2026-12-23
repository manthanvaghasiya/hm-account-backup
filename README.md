This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://github.com/vercel/next.js/tree/canary/packages/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.js`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

## Cloudflare R2 Bucket Lock Rules & Backup

The nightly cron job (`.github/workflows/nightly-backup.yml` → `backup-job/backup.sh`) runs `pg_dump` to back up **PostgreSQL tables and metadata only** (including `Vehicle`, `Transaction`, `VehicleAgreement`, and `MessageLog`).

Binary files stored inside Cloudflare R2 (`vehicles/*/docs/*` KYC/RC images and `vehicles/*/agreements/*.pdf` signed agreements) are **not** included in `pg_dump`.

> **Important:** Cloudflare R2 does **not** natively implement S3 Object Versioning via the S3 API. Do not rely on S3 versioning flags for R2 buckets.

To protect signed legal PDFs and uploaded KYC documents:

1. Configure **Cloudflare R2 Bucket Lock retention rules** in the Cloudflare Dashboard (e.g., lock objects under `vehicles/*/agreements/` against accidental overwrite or deletion for your legal retention period).
2. Optionally run periodic R2-to-R2/S3 mirror sync via `rclone` to an off-account cold archive.
3. Keep `R2_BUCKET_NAME` / `R2_DOCS_BUCKET_NAME` private (never attach a public custom domain).
4. Use **System Health → Clean Temp (>24h)** periodically to remove abandoned unreferenced files under `vehicles/pending/` without touching any linked vehicle document or signed agreement.

<!-- Auto-Deploy Test -->
