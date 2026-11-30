# Studio regression stabilization

## Findings and changes

The Phase 1 baseline at `2ea6344` reproduced 13 failures out of 960 tests with Node.js 24.22.3 and the committed dependency lockfile. The revised suite runs 963 tests with zero failures, skips, or cancellations.

| Area | Outcome and retained coverage |
| --- | --- |
| Version, release notes and booking | The Studio badge displayed V1.9.9 and linked to V1.9.7. Its path now derives from the displayed version. Tests resolve that path against the live release and verify historical note ordering, publication status, and dates. The operational booking test checks outage handling and the public response independently of release metadata. |
| Project agents and AI-assisted copy | The ProjectAgent check scopes fields and display order to the Prisma model and retains migration and workspace assertions. The writing validator rejects every YouTube field for every Studio apply target. Copy actions and confirmation remain covered. |
| Newsletter and section navigation | The existing newsletter tabs separate review and scheduled editions from series. The browser fixture visits Series directly by keyboard and returns to the queues. It also exercises mobile section selection, desktop wrapping, sticky-header clearance, active-section updates after scrolling, and reduced-motion navigation. |
| Testimonials and sent snapshots | New testimonials default to unpublished, and the homepage query uses the published-and-featured filter. Sent email coverage exercises readable content, literal markup escaping, and provider-confirmed reporting. |
| Portfolio metadata | The actual metadata builder is exercised with a configured host, a revisioned default image, a per-page override, and the built-in fallback. Layout, blog, and portfolio wiring checks remain. |
| Email Studio | The later V1.9.8 design deliberately removed a sticky composer preview. Tests preserve the side-by-side live desktop preview, an expandable mobile preview with a sticky close header, and the unsaved draft across tabs. History and the snapshot use delivered, provider-accepted, awaiting-confirmation, and failed counts. |
| Workspace accounts | The browser fixture verifies the locked Owner role and responsive controls, actor-specific actions for owner and admin, keyboard focus, a confirmed deactivation request, and the guarded restore dialog. The invitation fixture sends professional title and permission role as separate values. Server-side owner protection and workspace scoping checks remain. |

Production type checking also surfaced 29 errors in eight existing test files. Test environment fixtures now set an explicit `NODE_ENV=test`, and multiline patterns compile under the existing ES2017 target.

TypeScript passed with generated Prisma Client. The existing appearance and Studio standards checks passed, and the full appearance browser script passed with Playwright 1.62.1 and system Chromium 156.0.8078.79. Scoped ESLint reported zero errors and one pre-existing warning in the Team Pay preflight test.

## Reproduce locally

- Run `npm ci --ignore-scripts` and `npm test` from the repository root using Node.js 24.
- Generate Prisma Client using the repository schema, then run `./node_modules/.bin/tsc --noEmit --incremental false`.
- The Studio appearance QA job pins Node.js 24.22.3 and the GitHub Actions steps. It installs esbuild 0.28.1 and Playwright 1.62.1 from an isolated lockfile, then installs that Playwright revision's Chromium. Run `node scripts/verify-studio-appearance-browser.mjs` with the same setup. For local parity diagnosis, `PLAYWRIGHT_EXECUTABLE_PATH` can point to an installed Chromium.
- The added fixture exercises real Studio components with synthetic responses on a loopback server.

[Unit test command](../../../package.json) · [Studio browser workflow](../../../.github/workflows/studio-appearance-qa.yml) · [Browser assertions](../../../scripts/verify-studio-stabilization.mjs)
