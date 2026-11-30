# Phase 2 database and release rehearsal

The reviewed Portfolio and Studio revision is `2ea634442e05f3b25a92cb9c0b0080b18d14883c`. The deliverables are a tested 99-file dependency sequence, a local-only bootstrap and rollback rehearsal, and a read-only production build gate. All database activity in this phase used newly initialized local PostgreSQL. Existing migration names, SQL bytes, and ledger records are preserved.

## Complete replay sequence

Directory order fails first in `20260727190000_social_direct_publishing` with SQLSTATE `42704`. Its `SocialConnectionState` and the tables required by both direct publishing and social intelligence are defined in `20260728010000_add_social_studio_v18`. The analytics fix `20260728214200_fix_portfolio_analytics_admin_user` similarly depends on `20260731120000_v186_portfolio_intelligence`, whose own `ProjectContributor` dependency comes from `20260729120000_v185_administration_portfolio_refinement`.

The [ordered checksum manifest](../../../scripts/db/rehearsal-history.json) contains an executable total order of all 99 migrations. The order comes from the first introduction of each tracked migration in the reverse topological Git history of the reviewed revision. PostgreSQL successfully executed each file in that order. This establishes one complete replay sequence. The actual order and state of existing hosted ledgers require separate evidence.

Each file is read and fingerprinted before the rehearsal cluster starts. The runner rejects a changed digest, unknown migration directory, or missing migration. When a new migration lands, review the sequence and append the new entry at its dependency-appropriate position with its checksum. Keep existing manifest digests and migration SQL immutable. Re-run the clean/upgrade/restore exercise against that revision.

Earlier drafts cover a separate V2 schema, a pre-V2 baseline, and a read-only build gate. The current rehearsal applies to the November `main` tree and retains the SQL-only checks, partial indexes, and trigger definitions from the full replay. [Build separation PR #224](https://github.com/heliosremedia/heliosremedia/pull/224) · [Ledger rehearsal PR #318](https://github.com/heliosremedia/heliosremedia/pull/318)

## Run the local bootstrap and backup rehearsal

Use Node.js 24, PostgreSQL 16 server utilities, and compatible `psql` and `pg_dump` on PATH. Use a non-root account on a machine with a writable `/tmp`.

```sh
node scripts/db/rehearse-bootstrap.mjs
```

The runner creates a new private Unix-socket PostgreSQL cluster, passes no inherited database configuration to its subprocesses, and stops the cluster at the end. It exercises three fresh databases inside that cluster.

1. **Historical replay.** Apply the first 98 verified SQL files to reconstruct the schema from the reviewed pre-account-removal commit `23d8fd7ced81d9971adc2bc9f4e0a4848939c4e6`. Insert two synthetic workspaces and their editor accounts before applying the actual account-removal migration. Verify the old columns remain readable and ordinary updates still work. Verify the database rejects a former state update on a removed account and preserves its removal history.
2. **Rollback fixture.** Restore a logical backup taken before the account-removal migration to a separate database. Verify the prior schema and both fixture account relationships. For a real recovery, a restore to a prior database incurs a data-reconciliation window and requires a separate owner decision.
3. **Clean bootstrap.** Export only schema from the completed replay and restore it transactionally to a fresh database. Compare the restored schema to the source schema and require zero rows in every application table and no Prisma ledger. The historical replay runs inside scratch so that legacy campaign repair and content seed rows can never enter the clean fixture.

For a reproducible local fixture artifact, pass a new output filename and retain its printed hash alongside the reviewed Git SHA.

```sh
node scripts/db/rehearse-bootstrap.mjs --output /tmp/helios-phase2-schema.sql
```

The output contains only schema, with ownership and ACLs omitted. To use it for development, restore with `psql -X -v ON_ERROR_STOP=1 --single-transaction --file /tmp/helios-phase2-schema.sql` on a separately provisioned, empty, disposable local database after verifying your `psql` target. Add synthetic workspace and app fixtures separately. The command creates an export only after the clean restore and compatibility checks pass, and refuses to overwrite an existing output. Use the exact artifact SHA within a rehearsal. Newer `pg_dump` generates a fresh safety marker per dump, so the raw hash can differ between identical reruns.

The schema comparison normalizes only that marker and the equivalent parenthesis grouping PostgreSQL flattens in one Event Invitation check on restore. PostgreSQL 17's client emits a session timeout setting that PostgreSQL 16 does not support. The runner omits that setting when loading the artifact.

## Production build and migration separation

`scripts/build.mjs` now runs `prisma migrate status` on Vercel Production. A nonzero status prevents Prisma generation and Next.js build. Preview and local builds continue directly through generation and application build. The gate inspects Prisma history. Full schema drift, data integrity, verified ownership, and live provider behavior have separate release checks. No bypass flag is provided.

Before enabling the new production build behavior, confirm the release owner can run a separately reviewed migration operation before Vercel builds the candidate. Record the exact candidate SHA, target identity, history checksum evidence, database backup and verified application rollback SHA. Retain logs without credentials or customer data. Pending or failed history requires reconciliation before promotion.

| Database track | Qualification requirement |
| --- | --- |
| Existing database with trusted history | Review a sanitized read-only ledger export against the immutable manifest and compare the real catalog. Investigate failed, unknown, duplicated, rolled-back, missing, or mismatched entries first. Rehearse with the reviewed direct connection in a consented isolated clone. Preserve original migration rows. |
| Empty local fixture | Use the schema-only artifact above. It has no Prisma migration ledger and is for local development and compatibility testing. Avoid the canonical Prisma deployment command on this track. |
| New managed database | Select a reviewed, independent Prisma baseline track with its own migration folder and initial ledger row. Verify full catalog equivalence, seed only synthetic staging data, exercise deployment with an appended test migration, and link that database to the corresponding build status track. This phase leaves track selection and setup to the staging owner. |

**Account removal changes rollback eligibility.** In a separate client-level rehearsal, clients generated from the prior and current Prisma schemas queried the same disposable PostgreSQL fixture. The prior client could read a normal active account and could select `id` and `active` for a removed account. A full read of a removed account failed because the older generated enum cannot decode `REMOVED`. The current client read both the state and inactive flag correctly. Use a rollback revision that understands every stored enum after removal is in use, or rehearse the approved recovery and data reconciliation path. Keep writes that introduce incompatible values disabled during the rollback window for future schema expansions.

Run both built revisions against the same approved staging schema with provider writes suppressed. Introduce destructive contractions only after a full compatibility window and separate approval. When you roll back a web revision, preserve committed database changes, journals and audit rows. Prefer a tested forward schema repair or restore an isolated copy first and reconcile before any authorized recovery.

## Evidence and owner decisions

- PostgreSQL 16.16 with `psql` and `pg_dump` 17.12 passed all 99 checksum-verified SQL files, the pre-upgrade fixture, logical restore, and the clean schema round trip. The clean target contained no rows or ledger.
- The three build-control tests passed and verify command ordering, propagation of a failed or unavailable status check, and the preview/local path. The full suite on this focused branch ran 963 tests with 950 passes, the same 13 audit-baseline failures handled by the separate Studio test workstream, and zero skips. They exercise the actual build script with mocked child processes. The native Prisma checksum host returned HTTP proxy 403 in this environment. The end-to-end Prisma status and migration-command rehearsal remains pending.
- Hosted Neon qualification requires an owner-approved disposable branch and direct runtime secret for schema operations, a separate pooled application URL, isolated Git/Vercel target identity, and exact schema/ledger comparison against trusted receipts. Record whether the approved role sees the correct schema, the prior and current apps pass against the expanded state, and a logical restore or PITR drill meets the expected recovery point. Configure hosted R2 and suppress external sends and provider writes for that exercise.
- This phase establishes a local rollback path and tests database and Prisma-client compatibility. Application-level old/new compatibility and the production release handoff still require their own verification and approval.
