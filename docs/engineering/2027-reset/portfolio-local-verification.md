# Portfolio local S3 and pull request verification

This Phase 2 change adds a loopback storage profile and a general PR verification workflow. Portfolio and Studio keep the Cloudflare R2 endpoint and signing defaults for hosted use. Storage credentials are resolved when the SDK needs them. Public URL generation only needs the public asset base, and a Vercel production build still checks that all hosted storage settings are present.

## Local S3 profile

Run the emulator in the first terminal. The run is disposable and uses synthetic media.

```bash
helios_moto_dir="$(mktemp -d)"
python3 -m venv "$helios_moto_dir"
"$helios_moto_dir/bin/pip" install 'moto[server]==5.1.22'
"$helios_moto_dir/bin/moto_server" -H 127.0.0.1 -p 55441
```

From the Portfolio directory in another terminal, use the Node.js version pinned by CI and the committed npm lockfile.

```bash
npm ci --ignore-scripts --no-audit --no-fund
export R2_LOCAL_ENDPOINT=http://127.0.0.1:55441
export R2_LOCAL_BUCKET_NAME=helios-local-dev
export R2_LOCAL_ACCESS_KEY_ID=local-fixture
export R2_LOCAL_SECRET_ACCESS_KEY=local-fixture-only
export R2_PUBLIC_URL="$R2_LOCAL_ENDPOINT/$R2_LOCAL_BUCKET_NAME"
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/local-s3-smoke.mjs
```

The smoke script creates the named fixture bucket if it is missing and deletes only its own randomly named test object. It exercises the same signing helpers used by the application for presigned PUT and GET, and checks HEAD metadata and deletion. Stop Moto when finished. For application use, start the local app against an isolated database with the same shell settings.

The mode only accepts an explicit plain-HTTP endpoint at `127.0.0.1`, a non-default port and a bucket beginning with `helios-local-`. The AWS SDK reads the local credential names in this mode. Local mode is rejected on Vercel, including previews. Next lets the browser fetch local images directly with optimization disabled for this profile. For surfaces that consume `R2_PUBLIC_URL` directly, set it to the same local bucket URL as shown above. Public asset policy, browser event-image URL policy, expiration and CORS remain hosted qualification items.

## Pull request verification

The general Portfolio CI workflow runs on PRs to `main` and on manual dispatch. It uses checkout and Node setup actions pinned to SHAs, Node 24.22.3, frozen npm dependencies, Prisma generation, the full test suite, and a production-mode Next build. The CI build invokes the Next compiler directly. It uses the checked-in Latin font fixture and a loopback database address with no listening service. The build covers compilation, types, and static generation without provider credentials. Use hosted qualification for database-backed pages, the deployment bundler and remote font retrieval.

### Local evidence

- Four profile validation tests and scoped ESLint passed.
- Moto 5.1.22 on loopback passed two successive smoke runs for presigned PUT, HEAD, byte-for-byte GET, DELETE, and a subsequent missing-object check.
- An offline sign-only check using synthetic hosted inputs generated an HTTPS Cloudflare R2 URL with existing virtual-host addressing.
- The optimized app, started with the loopback profile, rendered the login page, redirected a signed-out admin page request, and returned HTTP 401 for anonymous storage API access. A signed synthetic session reached the emulator and passed the storage connection check.
- Next 16.2.10 and Node 24.22.3 completed a Webpack build with TypeScript and all 135 static pages. The build used the same bundled font configuration as CI. This cloud environment returned HTTP 403 for Prisma's engine checksum host, so generation for the local build used the existing pinned Prisma TypeScript generator. The workflow keeps normal verified Prisma generation.
- The focused storage branch has 951 passes and the same 13 Phase 1 failures on its original base. In a detached local checkout, the storage changes were verified together with the Portfolio security commit `41258c1f`, database release commit `b4947967`, and Studio behavior and typing commits through `09ea8aae`. All 970 tests passed, standalone TypeScript exited zero, and Next 16.4.6 compiled and completed its type and static build checks for all 135 pages. Land the Studio test repairs before requiring this general check on `main`.

## Hosted qualification

Use separately approved preview and qualification infrastructure.

- **R2:** Create a development-only bucket and a narrowly scoped token, set the exact private S3 account endpoint and the intended public asset hostname, and permit only the approved preview origins in CORS. Verify real browser preflight and presigned PUT/GET, expiry and unauthorized failures, content type and length, safe image fetching, and deletion. Verify private keys remain private and remove the synthetic run prefix afterward. The app needs native signing credentials supplied through secure preview settings.
- **Neon:** Use a development-only branch or project with separate direct and application URLs and synthetic tenant rows. Verify the approved schema/ledger path before use, confirm clean and supported-baseline upgrades, and test previous application compatibility and restore on isolated copies. Keep staging credentials and authorization separate from production. The database and release branch documents the local rehearsal and promotion gates.
- **Preview:** Use exact reviewed app and dependency SHAs, validate media rendering, authentication, and workspace boundary behavior. Keep external sends, publishing and worker writes suppressed. Capture only sanitized results.

[Storage configuration](../../../lib/r2-config.ts) · [Smoke script](../../../scripts/local-s3-smoke.mjs) · [PR workflow](../../../.github/workflows/portfolio-pr-verification.yml)
