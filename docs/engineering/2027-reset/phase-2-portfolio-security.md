# Portfolio dependency remediation

Verified November 30, 2026 against Portfolio and Studio baseline `2ea63444`. This record covers public advisories, dependency selection, and local regression evidence.

## Version selection

- Next.js 16.2.10 falls within the published affected 16.x ranges of the two original critical advisories. Both list 16.3.3 as the first patched 16.x release. A later advisory lists 16.4.5 as its first patch. Use the current stable 16.4.6 release with the matching `eslint-config-next`. The package declares PostCSS 8.5.23 and accepts Sharp 0.35.5 or later within the 0.35 line. [Original advisory](https://github.com/advisories/GHSA-p293-qw3h-jr36) · [Image advisory](https://github.com/advisories/GHSA-2xp9-vwfh-vxw4) · [Later advisory](https://github.com/advisories/GHSA-vc7v-qv4w-wrv8) · [Next 16.4.6 release](https://github.com/vercel/next.js/releases/tag/v16.4.6) · [Package metadata](https://registry.npmjs.org/next/16.4.6)
- Update the directly installed Sharp to 0.35.6. Its version satisfies the Next optional dependency and exceeds the 0.35.5 advisory floor. Keep the lifecycle-script allowlist on the exact version. Move `sanitize-html` to 2.18.2, which exceeds the published 2.18.0 patch floor. The sanitizer requires Node.js 22.12 or later, so use the Node.js 24 qualification runtime. [Sharp advisory](https://github.com/advisories/GHSA-wq5f-xc86-pv6w) · [Sharp package metadata](https://registry.npmjs.org/sharp/0.35.6) · [Sanitizer advisory](https://github.com/advisories/GHSA-x3q4-9hxx-gx8m) · [Sanitizer package metadata](https://registry.npmjs.org/sanitize-html/2.18.2)
- Resolve affected transitive packages within their declared ranges. The lockfile updates baseline-browser-mapping, fast-uri, and Hono without overriding package constraints. The Next and sanitizer dependency changes also move the selected PostCSS, nanoid, and source-map-js versions. Phase 2 keeps React and the Prisma engine family at the reviewed baseline.

## Evidence

| Check | Result |
| --- | --- |
| Frozen install | `npm ci --ignore-scripts --no-audit --no-fund` passed on Node.js 24.22.3 and npm 11.19.1. |
| Registry audit | `npm audit --omit=dev --json` moved from 17 affected package entries to 8 on the same registry snapshot. Critical entries went from 1 to 0, high from 10 to 5, and moderate from 6 to 3. Next, Sharp, sanitizer and PostCSS were absent from the candidate report. |
| Full unit suite | `npm test` ran 960 cases. 947 passed, and the same 13 Phase 1 assertions failed. Zero cases were skipped or cancelled. Studio test repairs are a separate workstream. |
| Focused authorization | 60 existing cases passed for referral security, event RSVP and privileged actions, project access, and Studio owner and Team Portal checks. |
| Local HTTP smoke | A fixture-only Next Webpack dev process with disposable PostgreSQL exercised seven HTTP cases. Anonymous page access redirected to login, and anonymous or stale sessions were rejected. An active owner was accepted, read-only access and mutation were rejected where expected, and a cross-workspace account change returned 404 with the target row intact. The fixture externalized the Neon driver and adapter so they shared the process-local bridge. |
| Image and rich text | A synthetic PNG decoded, resized, and encoded as WebP using the installed Sharp. The sanitizer preserved permitted rich text and removed script content. |
| Scoped lint | ESLint passed on the request proxy, Next config, rich-text and newsletter sanitization modules, and the Studio session handler. |
| Build | With generated Prisma Client and isolated font, database, and storage settings, the optimized Webpack compilation passed. The Next build stopped during TypeScript checking on 29 test-fixture diagnostics. The same diagnostic codes and locations were present in the Phase 1 standalone TypeScript baseline. |

## Remaining qualification

The eight remaining registry entries are in the installed Prisma CLI and its dependency tree, which appears in the audit through the optional Prisma Client peer. A disposable lockfile experiment with the aligned Prisma 7.10.1 family reduced those to three entries, all stemming from the Effect version still pinned by Prisma config. An independent Prisma remediation should test a supported update against client generation, clean bootstrap, upgrade, and rollback requirements before replacing the current engine family.

The isolated engine host was unavailable during this run, so client generation used the existing local Prisma WASM tooling. Verify native Prisma generation and a full build in CI after the test-fixture typing work lands. Before any release decision, confirm the hosted builder runs Node.js 24 and repeat the build and role checks on the isolated preview. A deployed package inventory requires separate verification.
