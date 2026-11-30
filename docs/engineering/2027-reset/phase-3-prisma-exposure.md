# Remaining Prisma dependency findings

On November 30, 2026 the frozen integrated Portfolio install returned eight affected package entries in `npm audit --omit=dev --json`: five high and three moderate, with zero critical. These package entries include transitive and aggregate findings. `npm ls --omit=dev prisma --all` showed that the Prisma CLI is retained through the optional peer of `@prisma/client@7.8.0`. The normal request path uses the generated client and PostgreSQL Neon adapter.

| Entry | Observed exposure and mitigation |
| --- | --- |
| `prisma` | The CLI is present in the install and invoked for generation and the production build's read-only status check. Bound this to trusted source, the locked runner, reviewed inputs, and minimal deployment access. |
| `@prisma/config`, `effect`, `deepmerge-ts` | These are in the CLI/config resolution path. Repo configuration imports `prisma/config`, so build and migration processes have exposure even when server route packages do not trace them. Restrict CI config execution to the reviewed checkout and avoid giving preview workflows deployment credentials. |
| `@prisma/dev`, `@hono/node-server`, `valibot` | These appear in the CLI development stack. The application starts Next and its Neon adapter, and the reviewed build/start scripts do not start `prisma dev`. Keep the internal Prisma development server out of application deployments. |
| `mysql2` | Present through the CLI dependency tree. The reviewed Prisma datasource is PostgreSQL and request traffic is through the Neon adapter. The application's source has no direct MySQL driver import. Keep the release job to the required PostgreSQL commands. |

The integrated Webpack build emitted 269 output file traces. An inspection found zero traces referencing installed paths for any of the eight packages. Source imports and the tool dependency graph also agree with the boundary above. This check observes traced packages, and hosted packaging or bundled contents require additional confirmation. Run `node scripts/release/inspect-prisma-traces.mjs` after the build and compare the deployed function bundle before release.

## Remediation options

1. **Prefer an aligned supported Prisma upgrade.** In a separate scratch lockfile, pinning Prisma CLI, client, and Neon adapter to 7.10.1 reduced the current audit to three high entries for Prisma, Prisma config and Effect. The current 7.10.1 config still pins Effect 3.20.0. Latest stable 7.x is 7.10.1 on the queried registry. The registry's `latest` tag resolved to an 8.0 release candidate at audit time. Keep the tested 7.8.0 family during this qualification and evaluate a supported version in a focused dependency track.
2. **Qualify any override as its own change.** A targeted override for a remaining pin needs upstream support or an explicit compatibility review. Compare frozen install, installed dependency graph, verified native generator, fresh PostgreSQL replay, migration status/upgrade, current and rollback Prisma reads, Next build and the authorization matrix. Reject an arbitrary engine/CLI/client version mix.
3. **Reduce shipping exposure.** Compare actual hosted traced deployments with a release runner that retains CLI tooling and a runtime artifact containing only the generated client and route closure. Validate boot, PostgreSQL queries and dependency inspection before changing packaging. Keep the remaining build-time risk in the release record until it is patched or accepted by the owner.

[Trace inspector](../../../scripts/release/inspect-prisma-traces.mjs) · [Dependency remediation evidence](phase-2-portfolio-security.md)
