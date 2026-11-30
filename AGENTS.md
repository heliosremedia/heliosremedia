<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# Helios engineering instructions

## Scope and ownership

- Use the existing checkout and a focused branch off the current `origin/main`. Keep app changes, data migrations, and release operations independently reviewable. Preserve unrelated work.
- The Portfolio and Studio run here. The Uploader and desktop Organizer live in the companion repository. Changes to the production-console proxy, Team Pay, or Production Standards must state the companion contract, compatible versions, and rollout order.
- Use the [Studio standard](docs/helios-studio-standard.md) for interface work. Verify the actual entry point with keyboard, mobile and desktop layouts, and representative roles for any affected permission or navigation change.

## Data and authorization

- Use generated Prisma types and derive the workspace and role from the server-resolved session. Check authorization at every protected handler and scope reads and writes to that workspace. Test denied roles, revoked sessions, and cross-workspace access with synthetic fixtures.
- Use a disposable database for migrations and a dedicated development bucket for hosted storage qualification. Keep real customer records, provider credentials, signed URLs, and private media out of commits, fixtures, screenshots, and logs.
- Preserve migration names and checksums after application. For schema or data changes, prove clean bootstrap, upgrade from a reviewed baseline, and compatibility with the previous application revision before release. Record the migration target and recovery evidence in the PR.
- Keep mail, publishing, cron, payments, and provider writes disabled in local and preview environments unless the user explicitly authorizes that isolated exercise. Use test recipients and synthetic provider fixtures.

## Validation and releases

- Use the committed lockfile. For reset and release qualification, use Node.js 24, matching the staging jobs, and document any CI runtime differences. Generate Prisma Client before building.
- Run `npm test`, lint for touched code, and the Next.js build for relevant changes. Include behavior-level regression checks for user flows or security boundaries. Report pass, failure, skip, and unrun results separately.
- `npm run build` runs Prisma migrations when `VERCEL_ENV=production`. Keep local and PR validation on a non-production target. Production deployment, data changes, rollback, and repository visibility changes require explicit authorization.
- A release PR records the exact source SHA, CI evidence, provider writes, approved deployment and migration targets, rollback artifact, and who can authorize the release. Use the [Phase 1 audit](docs/engineering/2027-reset/phase-1-audit.md) for the current baseline and debt register.
- Use the [Phase 3 release runbook](docs/engineering/2027-reset/phase-3-release.md) for exact candidate qualification, the rollback-client probe, and the database-to-web release sequence.
