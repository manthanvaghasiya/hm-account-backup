#!/usr/bin/env bash
# Safe PostgreSQL Disaster Recovery Restore Script (DRY-RUN by default).
# Usage:
#   ./backup-job/restore.sh <path/to/backup-YYYY-MM-DD_HH-MM.dump> [--checksum <file.sha256>] [--confirm-target]
#
# Environment:
#   TARGET_DATABASE_URL  PostgreSQL connection string (NEVER restore blindly to production!)

set -euo pipefail

DUMP_FILE=""
CHECKSUM_FILE=""
CONFIRM_TARGET="false"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --checksum)
      CHECKSUM_FILE="${2:-}"
      shift 2
      ;;
    --confirm-target)
      CONFIRM_TARGET="true"
      shift
      ;;
    -h|--help)
      sed -n '2,8p' "$0"
      exit 0
      ;;
    *)
      if [[ -z "$DUMP_FILE" ]]; then
        DUMP_FILE="$1"
      else
        echo "ERROR: Unexpected argument: $1" >&2
        exit 1
      fi
      shift
      ;;
  esac
done

if [[ -z "$DUMP_FILE" ]]; then
  echo "ERROR: Backup .dump file path is required." >&2
  echo "Usage: $0 <backup.dump> [--checksum <backup.dump.sha256>] [--confirm-target]" >&2
  exit 1
fi

if [[ ! -s "$DUMP_FILE" ]]; then
  echo "ERROR: Backup file is missing or empty: $DUMP_FILE" >&2
  exit 1
fi

# Auto-detect sibling .sha256 sidecar if not passed explicitly
if [[ -z "$CHECKSUM_FILE" && -s "${DUMP_FILE}.sha256" ]]; then
  CHECKSUM_FILE="${DUMP_FILE}.sha256"
fi

if [[ -n "$CHECKSUM_FILE" ]]; then
  if [[ ! -s "$CHECKSUM_FILE" ]]; then
    echo "ERROR: Checksum file missing or empty: $CHECKSUM_FILE" >&2
    exit 1
  fi
  echo "Verifying SHA-256 checksum..."
  EXPECTED_HASH=$(awk '{print $1}' "$CHECKSUM_FILE" | head -n1)
  ACTUAL_HASH=$(sha256sum "$DUMP_FILE" | awk '{print $1}')
  if [[ -z "$EXPECTED_HASH" || "$EXPECTED_HASH" != "$ACTUAL_HASH" ]]; then
    echo "ERROR: SHA-256 checksum mismatch! Aborting restore." >&2
    exit 1
  fi
  echo "Checksum OK (${ACTUAL_HASH:0:12}...)"
else
  ACTUAL_HASH=$(sha256sum "$DUMP_FILE" | awk '{print $1}')
  echo "WARN: No .sha256 sidecar provided. Computed SHA-256: ${ACTUAL_HASH:0:12}..."
fi

echo "Validating dump archive structure (pg_restore --list)..."
TOC_COUNT=$(pg_restore --list "$DUMP_FILE" | wc -l | tr -d ' ')
if [[ "${TOC_COUNT:-0}" -lt 1 ]]; then
  echo "ERROR: Backup archive contains zero TOC entries." >&2
  exit 1
fi
DUMP_SIZE_BYTES=$(wc -c < "$DUMP_FILE" | tr -d ' ')
echo "Archive valid: ${DUMP_SIZE_BYTES} bytes, ${TOC_COUNT} TOC entries."

TARGET_DISPLAY="(not set)"
if [[ -n "${TARGET_DATABASE_URL:-}" ]]; then
  # Print host/database only — NEVER echo username or password!
  TARGET_DISPLAY=$(printf '%s' "$TARGET_DATABASE_URL" | sed -E 's#^[a-zA-Z0-9+.-]+://([^@/]*@)?##; s#\?.*$##')
fi

echo "----------------------------------------"
echo "Restore Mode : $( [[ "$CONFIRM_TARGET" == "true" ]] && echo 'LIVE RESTORE' || echo 'DRY-RUN (safe preview)' )"
echo "Backup File  : $(basename "$DUMP_FILE")"
echo "Target Host  : $TARGET_DISPLAY"
echo "----------------------------------------"

if [[ "$CONFIRM_TARGET" != "true" ]]; then
  echo "DRY-RUN complete. No database was modified."
  echo "To execute restore against a verified target DB, re-run with:"
  echo "  TARGET_DATABASE_URL=\"...\" $0 \"$DUMP_FILE\" --confirm-target"
  exit 0
fi

if [[ -z "${TARGET_DATABASE_URL:-}" ]]; then
  echo "ERROR: TARGET_DATABASE_URL must be set when passing --confirm-target." >&2
  exit 1
fi

export PGSSLMODE=require
CLEAN_DB_URL=$(printf '%s' "$TARGET_DATABASE_URL" | sed 's/[?&]sslmode=[^&]*//g')
if [[ "$CLEAN_DB_URL" == *"?"* ]]; then
  TARGET_URL="${CLEAN_DB_URL}&sslmode=require"
else
  TARGET_URL="${CLEAN_DB_URL}?sslmode=require"
fi

echo "Running pg_restore into ${TARGET_DISPLAY}..."
pg_restore \
  --clean \
  --if-exists \
  --no-owner \
  --no-privileges \
  --exit-on-error \
  -d "$TARGET_URL" \
  "$DUMP_FILE"

echo "Restore complete. Verifying core table row counts..."
psql "$TARGET_URL" -v ON_ERROR_STOP=1 -c "
SELECT table_name,
       (xpath('/row/cnt/text()', query_to_xml(format('SELECT count(*) AS cnt FROM %I.%I', table_schema, table_name), false, true, '')))[1]::text::int AS row_count
FROM information_schema.tables
WHERE table_schema = 'public'
  AND table_type = 'BASE TABLE'
ORDER BY table_name;
"

echo "Next required verification step:"
echo "  1) Run balanceCheck.js / open /accounts & /profit in staging to verify ledger totals equal Rs. 0.00 drift."
echo "  2) Verify uploaded KYC/agreement PDFs under Cloudflare R2 prefix 'vehicles/' match your latest r2-manifest."
