#!/bin/bash
set -euo pipefail

echo "Starting backup process..."

for VAR in DATABASE_URL R2_BUCKET_NAME R2_ACCOUNT_ID AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY; do
  if [[ -z "${!VAR:-}" ]]; then
    echo "ERROR: Missing required environment variable: $VAR" >&2
    exit 1
  fi
done

RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-30}"
MIN_KEEP="${BACKUP_MIN_KEEP:-7}"
DATE=$(date -u +%Y-%m-%d_%H-%M)
FILENAME="backup-$DATE.dump"
FILEPATH="/tmp/$FILENAME"
CHECKSUM_FILE="${FILEPATH}.sha256"
ENDPOINT_URL="https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com"

cleanup() {
  rm -f "$FILEPATH" "$CHECKSUM_FILE"
}
trap cleanup EXIT

echo "Dumping database..."
export PGSSLMODE=require
CLEAN_DB_URL=$(printf '%s' "$DATABASE_URL" | sed 's/[?&]sslmode=[^&]*//g')
if [[ "$CLEAN_DB_URL" == *"?"* ]]; then
  TARGET_URL="${CLEAN_DB_URL}&sslmode=require"
else
  TARGET_URL="${CLEAN_DB_URL}?sslmode=require"
fi

pg_dump "$TARGET_URL" -F c -f "$FILEPATH"

if [[ ! -s "$FILEPATH" ]]; then
  echo "ERROR: pg_dump produced an empty or missing file!" >&2
  exit 1
fi

echo "Validating dump archive integrity..."
pg_restore --list "$FILEPATH" > /dev/null

DUMP_BYTES=$(wc -c < "$FILEPATH" | tr -d ' ')
DUMP_SHA256=$(sha256sum "$FILEPATH" | awk '{print $1}')
echo "${DUMP_SHA256}  ${FILENAME}" > "$CHECKSUM_FILE"
echo "Archive validated: ${DUMP_BYTES} bytes, sha256=${DUMP_SHA256}"

echo "Checking Cloudflare R2 free-tier safety cap (8.5 GB max — zero bill)..."
MAX_BYTES="${R2_MAX_STORAGE_BYTES:-9126805504}" # 8.5 GB safety cap below 10 GB free tier
CURRENT_BYTES=$(aws s3api list-objects-v2 \
  --bucket "$R2_BUCKET_NAME" \
  --endpoint-url "$ENDPOINT_URL" \
  --region auto \
  --query 'sum(Contents[].Size || [0])' \
  --output text 2>/dev/null || echo "0")
CURRENT_BYTES="${CURRENT_BYTES%.*}"
if [[ ! "$CURRENT_BYTES" =~ ^[0-9]+$ ]]; then CURRENT_BYTES=0; fi
DUMP_BYTES=$(wc -c < "$FILEPATH" | tr -d ' ')
if (( CURRENT_BYTES + DUMP_BYTES > MAX_BYTES )); then
  echo "ERROR: R2 Zero-Bill Stop — bucket (${CURRENT_BYTES} bytes) + dump (${DUMP_BYTES} bytes) exceeds 8.5 GB safety cap. Upload skipped to prevent billing!" >&2
  exit 1
fi

echo "Uploading dump & SHA-256 sidecar to Cloudflare R2..."
export AWS_DEFAULT_REGION="auto"
aws s3 cp "$FILEPATH" "s3://$R2_BUCKET_NAME/$FILENAME" \
  --endpoint-url "$ENDPOINT_URL" \
  --region auto

aws s3 cp "$CHECKSUM_FILE" "s3://$R2_BUCKET_NAME/${FILENAME}.sha256" \
  --endpoint-url "$ENDPOINT_URL" \
  --region auto \
  --content-type "text/plain"

echo "Applying retention policy (>${RETENTION_DAYS} days, always keeping newest ${MIN_KEEP})..."
CUTOFF_DATE=$(
  date -u -d "@$(( $(date -u +%s) - RETENTION_DAYS * 86400 ))" +%Y-%m-%d 2>/dev/null || \
  python3 -c 'import datetime, sys; print((datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(days=int(sys.argv[1]))).strftime("%Y-%m-%d"))' "$RETENTION_DAYS" 2>/dev/null || \
  echo ""
)
if [[ -n "$CUTOFF_DATE" ]]; then
  ALL_DUMPS=$(aws s3api list-objects-v2 \
    --bucket "$R2_BUCKET_NAME" \
    --prefix "backup-" \
    --endpoint-url "$ENDPOINT_URL" \
    --region auto \
    --query 'Contents[?ends_with(Key, `.dump`)].[Key,LastModified]' \
    --output text | sort -r || true)

  COUNT=0
  DELETED=0
  while IFS=$'\t' read -r KEY LAST_MOD; do
    [[ -z "${KEY:-}" || "$KEY" == "None" ]] && continue
    COUNT=$((COUNT + 1))
    if [[ "$COUNT" -le "$MIN_KEEP" ]]; then
      continue
    fi
    MOD_DAY="${LAST_MOD:0:10}"
    if [[ "$MOD_DAY" < "$CUTOFF_DATE" ]]; then
      echo "Pruning expired backup: $KEY ($MOD_DAY)"
      aws s3 rm "s3://$R2_BUCKET_NAME/$KEY" --endpoint-url "$ENDPOINT_URL" --region auto
      aws s3 rm "s3://$R2_BUCKET_NAME/${KEY}.sha256" --endpoint-url "$ENDPOINT_URL" --region auto >/dev/null 2>&1 || true
      DELETED=$((DELETED + 1))
    fi
  done <<< "$ALL_DUMPS"
  echo "Retention check complete: scanned=$COUNT, pruned=$DELETED"
else
  echo "WARN: Could not compute cutoff date on this platform; skipping retention pruning."
fi

echo "Backup complete: $FILENAME (sha256=$DUMP_SHA256)"
