# Helios 2027 Engineering Reset

## Phase 1 audit of Portfolio and Studio

The November 30, 2026 baseline is GitHub `main` at `2ea634442e05f3b25a92cb9c0b0080b18d14883c`. This review used source, public GitHub metadata, Git refs, and isolated Linux fixtures. It touched no production systems. Adopt the [repository engineering instructions](../../../AGENTS.md) alongside this audit.

## Architecture and integrations

| Area | Current design | Engineering concern |
| --- | --- | --- |
| Public Portfolio | Next.js App Router server rendering, Prisma-backed settings and curated media, analytics and public booking/inquiry flows. | Public layout and homepage cross database and storage boundaries. Establish an isolated seeded smoke test for page rendering and canonical metadata. |
| Studio | The same deployment contains the protected content, project/media, communications, referral, event, reporting, and administration surfaces. There are 170 tracked API route files, including 141 under `app/api/admin`. | Route volume makes implicit authorization hard to review. Inventory handlers by actor, allowed method, workspace/resource filter, and side effect. |
| Database | Prisma 7.8 with the Neon adapter. `DATABASE_URL` serves the application and `DIRECT_URL` serves Prisma tooling. The schema and 99 migration directories are tracked. | A schema-created development fixture works for independent UI tests and has no migration history or production-shaped data. Release qualification needs an independent clean bootstrap and a realistic upgrade rehearsal. |
| Storage and media | AWS SDK S3 client for Cloudflare R2. Routes issue presigned PUT/GET, verify metadata, process content, and remove objects. Cloudflare Stream and HDPhotoHub participate in selected workflows. | Storage config is required at import. Confirm private data uses the signed path and published media uses the public path. Then qualify size, type, cross-origin, and object lifecycle behavior separately. |
| Communications | Resend backs newsletters, bulk email, referrals, events, and reports. Cron paths claim background work. Features have distinct approval, suppression, delivery, and retry behavior. | Preserve idempotency and provider confirmation. Test duplicate and delayed callbacks and maintain an explicit side-effect inventory for preview environments. |
| Other integrations | Google Business Profile, Meta, LinkedIn and TikTok support review and publishing flows. OpenAI supports drafting and enrichment. HDPhotoHub also serves client and reporting paths. | Default external writes off and distinguish draft generation, review, approved publish, and provider acceptance. Treat OAuth and external data availability as independent release gates. |
| Uploader bridge | The production-console route checks current membership and role and forwards narrowly scoped actions to Uploader. Team Pay and Production Standards also use signed service contracts. | Test both sides together for origin, role, assurance against stale or revoked authorization, safe response handling, and version compatibility. |

Sources are the [application routes](../../../app), [schema](../../../prisma/schema.prisma), [storage configuration](../../../lib/r2.ts), [Studio–Uploader forwarding](../../../app/admin/production-console), [Studio bridge](../../../lib/studio-team-pay-bridge.ts), [configuration template](../../../.env.example), and [cron definitions](../../../vercel.json).

## Pull requests and branches

The public GitHub pull request list returned **113 open PRs across five pages, all drafts**. Of those, 111 had been inactive for at least 60 days, one for 30–59 days, and one for less than 30 days. The [open PR inventory](portfolio-open-pull-requests.tsv) records the number, head SHA, state, timestamps, title and URL. The 113 advertised PR merge refs matched this list on the audit date. [Public PR list](https://github.com/heliosremedia/heliosremedia/pulls)

The [branch inventory](branch-inventory.tsv) includes all **526 remote branch tips** observed before creating the audit branch. Tip age uses the committer timestamp, with 60 days as the review threshold. An ancestry test compares each tip to the reviewed `origin/main`. Squash merges and cherry-picks can leave equivalent content outside ancestry. An exact PR-tip match can miss a PR whose source has advanced.

| Main ancestry | Under 60 days | 60 days or more | Total |
| --- | ---: | ---: | ---: |
| Ancestor | 17 | 98 | 115 |
| Outside ancestry | 154 | 257 | 411 |
| Total | 171 | 355 | 526 |

- Review PR #463 for the task-first Email Studio direction before adjudicating the sticky-preview assertion. Its last update was November 10 Mountain Time. Confirm product intent and compare the maintained branch with current Studio before deciding whether to rebase or supersede it. [PR #463](https://github.com/heliosremedia/heliosremedia/pull/463)
- Treat PRs #315–#322 as related evidence for staging access, historical bootstrap, artifact provenance and rollback. Review the concrete evidence on each SHA. Some protected workflows on main are designed for an executor branch and reference scripts absent from main. Establish one maintained release-validation path and link superseded drafts. [Packet 15](https://github.com/heliosremedia/heliosremedia/pull/322) · [Open PR inventory](portfolio-open-pull-requests.tsv)
- Review recent non-ancestor branches for Team Pay previews, Studio appearance, Projects organization, and Email Studio changes. Also track feature work by runtime evidence. Monthly summaries documentation still records provider/environment prerequisites, and social autopilot has documented staged approval and queue gates. [Monthly summaries](../../monthly-media-summaries/README.md) · [Social rollout](../../social-studio-autopilot-rollout.md)
- Start owner-assisted cleanup with ancestor branches older than 60 days once open PR links, deployment aliases, workflow refs, and release artifacts have been checked. For non-ancestor tips, compare patches and review unique work before archiving or closing anything.

## Migration replay failure

**Reproduced on an empty PGlite database** using the 99 tracked SQL files in ascending directory order. The first 49 applied. The first statement in `20260727190000_social_direct_publishing` then failed with PostgreSQL SQLSTATE `42704` because it alters `SocialConnectionState`. The type and related tables are created in the later-sorting `20260728010000_add_social_studio_v18`. Git history shows the foundation was committed before direct publishing even though the directory timestamps sort in the opposite order. This agrees with the prior isolated PostgreSQL 16 replay.

- In a separate diagnostic replay, moving the foundation ahead of direct publishing in memory allowed 56 files to apply. The next failure was `42P01` in `20260728214200_fix_portfolio_analytics_admin_user` because it alters `PortfolioAnalyticsEvent` before the later-sorting `20260731120000_v186_portfolio_intelligence` creates it.
- Moving both creators earlier in memory exposed a dependency on `ProjectContributor` inside the analytics creator at the earlier position. Reordering two directories is insufficient. Neither experiment renamed or edited a migration. Use a separate Prisma and hosted Neon rehearsal to establish ledger behavior.
- Phase 2 should build the full dependency order and compare a sanitized, owner-authorized applied-migration ledger with checksums on an isolated Neon clone. Prefer a reviewed, immutable clean-install baseline plus explicit existing-database upgrade and reconciliation paths if ledger history makes reordering unsafe. Rehearse both paths in PostgreSQL 16 through Prisma before promoting a plan. Keep production ledger entries and migration files intact during diagnosis.

[Direct publishing migration](../../../prisma/migrations/20260727190000_social_direct_publishing/migration.sql) · [Social foundation](../../../prisma/migrations/20260728010000_add_social_studio_v18/migration.sql) · [Analytics fix](../../../prisma/migrations/20260728214200_fix_portfolio_analytics_admin_user/migration.sql) · [Analytics creator](../../../prisma/migrations/20260731120000_v186_portfolio_intelligence/migration.sql)

## Portfolio and Studio test failures

`npm test` on Node 24.22.3 ran **960 tests with 947 passes, 13 failures, and zero skipped or cancelled**. The table records the first assertion reached in each failing test and the source comparison. Later assertions in those same tests still need to run after repair.

| Failing test | Finding and next check |
| --- | --- |
| [booking-controls](../../../lib/booking-controls.test.ts#L25) | Pinned `V1.9.4.8` fails against current `V1.9.9` before monitor and response checks. Split current label consistency from the neutral status/no-diagnostics contract. |
| [releases](../../../lib/releases.test.ts#L6) | Pinned current version and slug are stale. Assert the current label resolves to its own release and keep historical release status/date checks. |
| [v1941-twilight-upload](../../../lib/v1941-twilight-upload.test.ts#L44) | The case for historical V1.9.4.1 first pins V1.9.4.7 as current. Keep the historical entry and test current metadata separately. |
| [project-agent-selection](../../../lib/project-agent-selection.test.ts#L11) | The schema contains the ordered snapshot fields, optional client relation, and index. The regex assumes single spaces while Prisma formatting aligns columns. Use a schema-aware assertion and retain workspace/legacy-credit behavior checks. |
| [project-writing](../../../lib/project-writing.test.ts#L70) | Exact copy-only sentence changed after the private copy-package feature. Field-level copy and confirmation remain in source. Add a behavioral check that YouTube fields never apply to public project fields. |
| [v18914-interface-rollout](../../../lib/v18914-interface-rollout.test.ts#L36) | The dashboard uses a separate Series tab and Review/Scheduled queues. The old heading order is obsolete if the tabs are intended. Verify the currently approved discovery and navigation flow. |
| [v192-admin-usability](../../../lib/v192-admin-usability.test.ts#L37) | The component uses published/unpublished controls and no longer contains “Approval pending.” Test whether unpublished entries remain absent from public queries and verify whether an editorial approval state is still required. |
| [v194-responsive-navigation-sharing, navigation](../../../lib/v194-responsive-navigation-sharing.test.ts#L8) | Scroll tracking now uses geometry and scroll/resize events instead of `IntersectionObserver`. Test keyboard jump, sticky-header clearance, selected section updates and reduced motion at desktop and phone widths. |
| [v194-responsive-navigation-sharing, sharing](../../../lib/v194-responsive-navigation-sharing.test.ts#L36) | Canonical URL calculation calls `getCanonicalAbsoluteUrl`, which still accepts the configured site setting. Exercise default image versioning, override precedence and configured host end to end. |
| [v1947-email-insights-correction](../../../lib/v1947-email-insights-correction.test.ts#L7) | The literal sticky preview class disappeared. Provider-accepted copy remains in source. Decide whether sticky preview remains a requirement, then test rendered layout and status independently. |
| [workspace-account-policy, identity](../../../lib/workspace-account-policy.test.ts#L45) | Owner label now says “role locked.” Verify accessible name, keyboard controls and responsive hierarchy by role. |
| [workspace-account-policy, actions](../../../lib/workspace-account-policy.test.ts#L70) | Non-owner lifecycle controls moved into `AccountActions` and are built by actor/target. Cover menu visibility and response under owner, admin, self, and removed account scenarios. Server owner-protection tests passed. |
| [workspace-account-policy, credits](../../../lib/workspace-account-policy.test.ts#L93) | The invitation UI changed wording. Name, professional title, and permission role remain separate data. Verify invite payload and public contributor rendering independently. |

Exact-copy and implementation assertions explain most failures. The intended behavior for editorial approval, navigation, and email preview requires review and rendered tests. Retain coverage for all failing behaviors when replacing the assertions.

## R2 development strategy

**Recommendation** Use a local S3-compatible fixture for routine CLI and CI, and a dedicated Cloudflare R2 development bucket for hosted compatibility and release qualification.

| Target | Evidence or purpose | Limits |
| --- | --- | --- |
| Loopback Moto 5.1.22 | The repository's AWS SDK and signing dependency passed presigned PUT with content type/length, HEAD metadata, presigned GET with byte equality, DELETE, and missing-object behavior against a disposable bucket. | This exercised the SDK directly. The application has a fixed Cloudflare endpoint and eager configuration today. The fixture did not verify R2 signature enforcement or actual browser CORS, cache and expiry behavior. |
| Dedicated development R2 | Validate actual SigV4, browser CORS origins and headers, expiry, public media hostname, Next image allowlist, content metadata, and removal. | Owner must provision a development bucket, least-privilege keys, permitted dev origins, and the exact allowed endpoints. Keep production credentials and data outside the dev account's access. |

Phase 2 should introduce an explicit local endpoint and path-style option, validated only for a local fixture, with tests that prohibit insecure or local endpoint overrides in hosted production. Separate configuration needed to render from configuration needed to perform storage I/O. Keep private media fixture keys separate from explicitly public keys. Give synthetic objects a per-run prefix and cleanup. For browser integration, include safe failure for missing/expired signatures and disallowed origin, then run the same workflow against the development bucket.

Current full Next build and homepage/login checks remain blocked by missing R2 config. Earlier onboarding built the optimized bundle and passed the Next TypeScript stage with bundled fonts, then stopped at page-data collection when `R2_ACCOUNT_ID` was absent. Expected input names are `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME` and `R2_PUBLIC_URL`. The application needs process-native AWS signing keys supplied securely. [R2 client](../../../lib/r2.ts) · [Presigning](../../../lib/r2-upload.ts) · [Configuration template](../../../.env.example)

## Security, authorization and visibility

- **Dependency advisories need immediate triage.** `npm audit --omit=dev --json` reported 17 affected package entries, one critical, ten high and six moderate. Next is pinned to 16.2.10 and the registry proposed 16.4.6 at audit time. Verify the current patched target and transitive dependency changes in a dedicated PR. Review Sharp, sanitizer and Prisma-related findings independently. These are registry advisories against the checkout, without a verified deployed dependency set or a finding of compromise. [Package pin](../../../package.json) · [Published Next advisory](https://github.com/advisories/GHSA-p293-qw3h-jr36)
- **Enforce authorization at the operation.** `proxy.ts` checks a signed, expiring cookie and applies a Viewer mutation guard. `getAdminSession()` also re-reads active status, role, workspace and session version. The route inventory should distinguish these layers and verify that protected reads and writes require the fresh authorization where applicable. Cover object ownership across workspace, role changes, revoked sessions, crawler visibility, and unauthenticated requests in CI. [Proxy](../../../proxy.ts) · [Session resolution](../../../lib/auth/session.ts)
- **Review the external trust boundaries.** Verify cron authorization and operation-specific enablement, webhook signatures and idempotency, OAuth state and token scope, and the Studio–Uploader origin and role contract. Use a synthetic environment with mails and publishing disabled. Share any sensitive findings with owners through a restricted channel.
- **Portfolio source is public.** Anonymous GitHub repo metadata explicitly reported public, and its open PRs were readable. Review hosted route and data visibility separately. The tracked environment template is `.env.example`. Branch protection, access membership, deployment protection, security alerts, secret history and secret rotation require an authorized settings review. The Uploader README describes its repository as private, its anonymous GitHub endpoint returned 404, and authenticated Git proxy access worked. Keep private Uploader details out of this public repository. [Public repository](https://github.com/heliosremedia/heliosremedia)

## Release, testing and rollback

- **Current release coupling.** `scripts/build.mjs` applies `prisma migrate deploy` when `VERCEL_ENV=production`, before generation and Next build. A later build failure can leave the database advanced while the previous web revision still serves. Use a disposable preview, a controlled migration checkpoint, rehearsed compatibility with the prior web SHA, and a separate promotion decision. [Build entry point](../../../scripts/build.mjs)
- **Current checks.** The Studio appearance workflow is path-filtered and uses Node 22. The V2 staging family uses Node 24 and protected, explicit candidate/executor inputs. No ordinary PR workflow on the reviewed baseline runs the complete unit, build and migration gates. Consolidate runtime versions and add a required deterministic PR check. Keep hosted qualification separate and record the exact candidate and executor SHAs. [Workflows](../../../.github/workflows)
- **Recovery procedure to rehearse.** Record known-good web revision, migration ledger/checkpoint and enabled jobs before promotion. Rehearse stopping affected background side effects and restoring compatible web code without reversing committed data. If database compatibility is lost, prefer a tested forward repair. Prove backup restoration in a disposable clone, verify role and data isolation, and get separate approval for any production restore. Keep queued mail and audit records available for reconciliation.
- The protected staging/rollback implementations referenced by the V2 workflows require an owner-reviewed executor and deployment settings. Hosted Preview, production promotion, database restore, and live provider tests were outside this audit.

## Technical debt and roadmap

| Priority | Work | Suggested owner | Acceptance evidence |
| --- | --- | --- | --- |
| P0 | Patch vulnerable Next and assess high-risk bundled dependencies. | Studio maintainer and security owner | Reviewed lockfile delta and current advisory results. Regression suite and access checks on an isolated preview. |
| P0 | Repair database bootstrap and the production build/migration ordering. | Database and release owners | Clean and previous-baseline Prisma rehearsals with ledger checksums, previous-version coexistence and isolated restore evidence. Release remains gated until this passes. |
| P1 | Address the 13 failures and add standard PR CI. | Studio and test maintainers | All 960 baseline cases accounted for, replacement behavior tests for changed assertions, reproducible Next build, no hidden skips. |
| P1 | Establish the local storage profile and hosted R2 development bucket. | Studio maintainer and cloud owner | Passing local route and SDK contract tests plus presigned browser upload/read on isolated R2. |
| P1 | Verify central authorization, workspace scope and cross-repo contracts. | Both maintainers | Role/resource/tenant matrix, two-workspace negative fixtures, and matched Studio/Uploader preview SHAs for bridge tests. |
| P1 | Consolidate protected staging, production promotion and rollback. | Release owner | Named runbook and approved stages, credential boundary documentation, outage and rollback rehearsal receipts. |
| P2 | Triage stale drafts, obsolete branches and unfinished feature flags. | Repository owner and feature leads | Each group has a disposition and owner. Cleanup only after deployment, workflow, artifact and squash-equivalence checks. |

Start Phase 2 with the dependency patch and database/release gate in parallel. Then land the test repairs and isolated storage profile, qualify cross-repo authorization and release recovery, and finish with owner-led draft/branch dispositions. Before hosted qualification, the owner needs to provide development R2, approved non-production database/deployment access, and settings visibility for branch protection and security review. The code and fixture findings can be acted on independently.
