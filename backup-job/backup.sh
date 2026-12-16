#!/bin/bash
set -e

echo "Starting backup process..."

DATE=$(date +%Y-%m-%d_%H-%M)
FILENAME="backup-$DATE.dump"
FILEPATH="/tmp/$FILENAME"

echo "Dumping database..."
export PGSSLMODE=require
CLEAN_DB_URL=$(echo "$DATABASE_URL" | sed 's/[?&]sslmode=[^&]*//g')
if [[ "$CLEAN_DB_URL" == *"?"* ]]; then
  TARGET_URL="${CLEAN_DB_URL}&sslmode=require"
else
  TARGET_URL="${CLEAN_DB_URL}?sslmode=require"
fi

pg_dump "$TARGET_URL" -F c -f "$FILEPATH"

echo "Uploading to Cloudflare R2..."
export AWS_DEFAULT_REGION="auto"
aws s3 cp "$FILEPATH" "s3://$R2_BUCKET_NAME/$FILENAME" \
  --endpoint-url "https://$R2_ACCOUNT_ID.r2.cloudflarestorage.com" \
  --region auto

echo "Cleaning up local file..."
rm "$FILEPATH"

echo "Backup complete: $FILENAME"
