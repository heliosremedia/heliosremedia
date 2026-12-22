#!/usr/bin/env bash
# Exercise the signed-in Next route in a private loopback process. The test
# database fixture lives only in a disposable checkout, outside application code.
set -eu -o pipefail
root=$(pwd)
qa=$(mktemp -d)
pid=""
cleanup() {
  if [ -n "$pid" ]; then kill "$pid" 2>/dev/null || true; fi
  rm -rf "$qa"
}
trap cleanup EXIT
git archive HEAD | tar -x -C "$qa"
ln -s "$root/node_modules" "$qa/node_modules"
mkdir -p "$qa/app/generated"
ln -s "$root/app/generated/prisma" "$qa/app/generated/prisma"
cp "$root/scripts/fixtures/owner-dashboard-db.ts" "$qa/lib/prisma.ts"
secret=$(node -e "process.stdout.write(require('crypto').randomBytes(32).toString('hex'))")
mkdir -p "$root/.studio-appearance-qa"
(
  cd "$qa"
  exec env -i PATH="$PATH" HOME="$qa" AUTH_SECRET="$secret" VERCEL_ENV=preview OWNER_DASHBOARD_FIXTURE=1 \
    STUDIO_MANAGED_OPERATIONS_ENABLED=true STUDIO_MANAGED_OPERATIONS_WORKSPACE_ID=fixture STUDIO_MANAGED_OPERATIONS_SECRET="$secret" \
    STUDIO_MANAGED_OPERATIONS_STUDIO_ONLY=true STUDIO_CENTRAL_PORTAL_ACCESS_ENABLED=true STUDIO_MANAGED_OPERATIONS_ISOLATED_PREVIEW=true \
    VERCEL_URL=heliosremedia-fixture-helios-real-estate-media.vercel.app STUDIO_MANAGED_OPERATIONS_STUDIO_ORIGIN=https://heliosremedia-fixture-helios-real-estate-media.vercel.app \
    STUDIO_MANAGED_OPERATIONS_UPLOADER_ORIGIN=https://helios-upload-portal-fixture-helios-real-estate-media.vercel.app \
    OPS_STAFF_READ=1 OPS_SAMPLE_ENABLED=1 OPS_STAFF_VERIFIED_CO_BRAND=9 HDPH_SUMMARY_BRAND_ID=9 OPS_SAMPLE_WORKSPACE_ID=fixture HDPH_SUMMARY_WORKSPACE_ID=fixture \
    NEXT_TELEMETRY_DISABLED=1 R2_ACCOUNT_ID=fixture R2_ACCESS_KEY_ID=fixture R2_SECRET_ACCESS_KEY=fixture \
    R2_BUCKET_NAME=fixture R2_PUBLIC_URL=http://127.0.0.1:3094/fixture-assets \
    "$root/node_modules/.bin/next" dev --webpack -H 127.0.0.1 -p 3094
) >"$qa/server.log" 2>&1 &
pid=$!
for attempt in {1..60}; do
  if curl -s -o /dev/null http://127.0.0.1:3094/admin; then break; fi
  sleep 1
done
AUTH_SECRET="$secret" node --experimental-strip-types scripts/verify-studio-owner-route.mjs || { tail -50 "$qa/server.log"; exit 1; }
