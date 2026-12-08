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
