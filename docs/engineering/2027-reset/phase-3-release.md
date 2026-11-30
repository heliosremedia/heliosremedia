# Phase 3 Portfolio and Studio release qualification

The November 30, 2026 baseline is `main` at `2ea634442e05f3b25a92cb9c0b0080b18d14883c`. The qualification branch replays the reviewed commits onto that baseline and includes the Phase 1 engineering instructions. The source audit, focused engineering evidence, original branch inventory and compatibility scripts remain individually reviewable. [Engineering instructions](../../../AGENTS.md) · [Phase 1 audit](phase-1-audit.md) · [Inputs and changed files](integration-inventory.tsv)

## Integration and review order

Choose the integrated branch or the equivalent focused PRs as the path to main. Existing Phase 1 draft #497 remains the engineering documentation review. Review Studio behavior and fixture typing before relying on the patched Next version or requiring general PR CI. Review the security update next, followed by the database/build gate once the separate release operation is staffed, then storage and general CI. Backlog documentation is independent of runtime release. If a focused branch lands first, refresh the integrated candidate on the new main and rerun qualification for the final commit pair. [Phase 1 draft #497](https://github.com/heliosremedia/heliosremedia/pull/497) · [Integrated input inventory](integration-inventory.tsv)

## Local acceptance evidence

| Check | Result |
| --- | --- |
| Portfolio and Studio | Node 24.22.3 and a frozen install. All 970 tests passed with zero skips. Standalone TypeScript, scoped lint, and workflow lint passed. Studio appearance and rendered standards passed on installed Chromium 156 using the locked tools. |
| Build and HTTP | Next 16.4.6 Webpack built all 135 static pages with the checked-in font fixture and a loopback database address. A compiled HTTP run rendered login, redirected signed-out admin traffic, denied an anonymous API request and a viewer mutation, and accepted the synthetic owner's storage connection check. |
| Storage | Moto loopback accepted presigned upload and download, exact bytes and content metadata, followed by deletion and a missing-object check. No hosted behavior is inferred from Moto. |
| Database | PostgreSQL 16.16 replayed all 99 original files in reviewed order with verified checksums. Restored the logical pre-upgrade fixture and independently restored the clean schema with zero application rows or ledger. Prisma-client tests covered account removal on the upgraded database. |
| Companion | Four cross-repository checks passed for candidate/candidate and for either side swapped independently to the reviewed main implementation. The harness invokes both real contract implementations with only synthetic identities, records and in-process transport. |
| Native/hosted | The native Prisma checksum and Playwright Chrome downloads returned HTTP 403. Local build generation used the pinned TypeScript generator. Hosted Vercel, R2, Neon, Queue and platform-specific qualification remain release gates. |

Run the cross-repository checks with the reviewed Uploader checkout and its frozen npm install. Optionally pass a different Studio checkout as the second path for mixed-version comparison.

```sh
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/release/test-companion.mjs /path/to/uploader [/path/to/studio]
```

The checks cover the signed Studio owner request, Uploader enrollment and pay response decoded by Studio, consumer-facing Team Portal read-only navigation, Production Standards schedule projection, anonymous redirects, disabled writes, expired bridge requests, denied roles and unlinked staff. They leave the scope and authority of provider connections to matched hosted previews.

## Account removal rollback

The pre-removal client generated from `23d8fd7ced81d9971adc2bc9f4e0a4848939c4e6` reads a normal active row and rejects a full read of the stored `REMOVED` state. Both the candidate and an independent client generated from `2ea634442e05f3b25a92cb9c0b0080b18d14883c` read the upgraded row with the proper workspace, inactive flag and removal timestamp, and read the other workspace's active fixture correctly. The PostgreSQL guard also rejects an ordinary legacy state update. Projecting fewer columns for one call would leave other older readers incompatible.

Use a last-known-good application artifact that has passed the removed-account probe, current provider checks, and security review. The reviewed main client is an enum-compatible reference. Its unpatched runtime makes that build ineligible for an ordinary release rollback. If there is no eligible previous artifact, use a forward repair that retains the enum-aware schema and revoke the affected feature or suspend side effects. Never recode removed accounts or rewrite migrations to fit an older binary.

Prepare Prisma clients in exact candidate and intended rollback checkouts first. The qualification tools use an isolated npm lock and connect only to the private disposable Unix socket created by the rehearsal.

```sh
npm ci --prefix scripts/db/qualification-tools --ignore-scripts
node scripts/db/rehearse-bootstrap.mjs --rollback-client /path/to/previous/app/generated/prisma/client.ts
```

For negative-control evidence, pass `--incompatible-client` with a generated client from the pre-removal revision. The candidate and requested rollback client must both pass full reads. An incompatible target fails the command before schema export. Save the previous and candidate application build SHAs beside the successful probe during release review. [Schema and ledger tracks](database-release.md) · [Client probe](../../../scripts/db/qualification-tools/verify-rollback-client.mjs)

## Release sequence

1. **Qualify an exact pair.** Record candidate and prior web SHAs, Installer SHA/manifest, Next runtime and Prisma versions, Vercel project and target identities, the schema and ledger receipt, approved operators, and previous compatible artifacts. Run normal PR workflows with the pinned browser and unmodified checksum verification. Freeze scope to the reviewed pair.
2. **Qualify isolated providers.** Use development Neon with separate direct and pooled connections, development-only R2 with approved CORS origins, and matched protected Vercel previews. Verify R2 signed PUT, HEAD, GET, expiry, public image delivery and removal. Verify session revocation, role and workspace isolation, owner preview, native My Pay, Production Standards and queue routing with writes and sends suppressed. Pass both mixed-version pair checks against the shared contract.
3. **Stage the database before web promotion.** Measure the actual current ledger and catalog read-only, compare every applied migration name and checksum to trusted evidence, and confirm backup and restoration on an isolated copy. This candidate has zero migration-file changes. If status shows pending or divergent history, pause and reconcile the target. Any separately approved migration uses the exact reviewed directory and intended history, with results recorded before build. The schema-only local artifact and its rehearsal order serve local testing.
4. **Promote only after separate authorization.** Run the application build with read-only `prisma migrate status` in the Vercel Production target. Keep provider writes, email, and payment changes suppressed until the app pair is verified. Uploader first is the recommended default after both mixed-version checks pass. Then promote Studio. Capture exact target revisions and confirm expected rollout flags.
5. **Verify production with approved reads.** Check login and signed-out behavior, owner/admin and viewer boundaries, removed-account denial, tenant isolation, public pages and media, and expected Team Portal read-only behavior. Use specifically agreed synthetic checks for any provider action. Compare sanitized logs and health to the pre-change baseline. Investigate 5xx, permission drift, provider retries or unavailable schedule data before authorizing additional writes.

## Rollback

Pause promotion and suppress affected worker writes, sends and pay actions on an incident. Preserve queue state, journals, audit records and provider receipts. Restore the most recent eligible application and companion pair if both their contract and the persisted schema pass. For database compatibility, prefer a tested forward repair. Use recovery or PITR only with separate approval after restoring a copy, reconciling data and proving the rollback point. Confirm role denials, account state, provider idempotency and data isolation before resuming side effects. [Database rehearsal](database-release.md)

## Historical backlog

1. Keep the current security, database and qualification reviews ahead of feature recovery. Confirm delivered equivalents against current main and known deployment or artifact consumers before proposing retirement.
2. Extract individual useful changes from the 112-draft V2 stack starting at the closest parent diff. Prioritize release safeguards and tenant-boundary regressions. Next group public-site ownership, Newsletter lifecycle, and Social scheduling by semantic prerequisites. Avoid adopting the cumulative stack.
3. Route #463 to the current Email Studio layout. Keep the verified task-first behavior and port missing behavioral tests as focused current-main changes.
4. Owner review decides archive or close actions after authenticated state, deployment aliases, artifact and workflow dependencies are checked. Keep draft and branch refs during this release. [Draft dispositions](portfolio-draft-triage.tsv) · [Branch dispositions](phase-2-branch-triage.tsv) · [Evidence](phase-2-backlog.md)

[Prisma exposure and remediation options](phase-3-prisma-exposure.md) · [Local storage and hosted qualification](portfolio-local-verification.md)
