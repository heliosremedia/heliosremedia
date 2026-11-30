# My Pay: assignment suggestions

This opt-in capability proposes weekly **draft lines** in Team Pay Review. It does not save a draft, release a week, send mail, approve pay, or initiate a payment. The owner loads HDPhotoHub assignments, checks actual work and unresolved items, then may prefill a blank draft. Existing populated, submitted and approved weeks never get replaced. Staff only see their usual My Pay workflow.

## Source and rules
- Studio uses the existing read-only HDPhotoHub V3 order-views search, authenticated on the existing signed schedule bridge. The original brand/workspace and Monday–Sunday Mountain Time guards still apply.
- The selected pay subject must be actively enrolled and linked to a Hub staff ID. Studio also requires the explicitly configured owner staff ID and never emits suggestions for it. Other staff records inform the comparison, but the projection contains only the selected photographer's task refs.
- Match the exact package parent `taskId` to the child `parentTaskId`; package parent staff is not proof of field assignment. Recognize only the 21 verified current Helios, RE/MAX and Kentwood Base/Pro/Luxe forms. Same photographer on both verified core assignments (photos and film), or Base photo, yields one package; separate assignees for photo and film on the same appointment yield split roles. Bundled support tasks don't trigger a second pay line. Verified standalone direct services do, if explicitly outside the package.
- Unknown packages, unmapped work, detached duplicates and missing or ambiguous coverage need owner review. Product names, prices and automatic task completion statuses are not used to infer who did the work. The catalog is not a historical snapshot; old or custom assignments must be reconciled by the owner.
- The Uploader calculates the preview from the effective Rate Card on the service date, keeping the established pre-card Austin Base/Pro fallback. Displayed rates are informational; the existing save/release step resolves the rate again. Rates, paid/approved snapshots and role eligibility are unchanged.

## Pre-release verification checklist
- [x] Confirm canonical catalog via read-only HDPhotoHub lookup.
- [x] Synthetic test: exact package parent/child provenance, split/full/standalone, missing rates, owner-only, appointment isolation, no edits or payments.
- [x] Paired Chromium browser pass using the actual signed Studio and Uploader bridge handlers backed by local synthetic staff, assignments, and Rate Cards. Checked 1280/390/320px, Day/Night/System, Jan 1 rate rollover, scope, approved history, and anchor placement below the sticky header. No network calls or pay writes.
- [ ] Pair Studio and Uploader branches in protected preview using sandbox-only pay data. Never point Uploader preview at Studio production schedule or Studio preview at production Uploader bridge.
- [ ] Explicitly set `TEAM_PAY_HUB_SUGGESTIONS_ENABLED=true` for the paired preview only; Studio requires `TEAM_PAY_HD_OWNER_STAFF_ID` and valid configured Studio/Uploader mappings. With these unset, the live public behavior is unchanged.
- [ ] Confirm the protected preview's real Studio login reaches the paired sandbox and repeats the local split, solo and supplemental-work checks with synthetic data. Never enter real rates or release a pay week in preview.
- [ ] Check approved preview baselines and request owner production approval under the normal release rule. Deploy ordinary signed bridge compatibility before enabling the new flag.

To rerun the local browser pass, install Playwright and Chromium in the QA environment, point `PAY_UPLOADER_CHECKOUT` at the Uploader draft checkout, and run `node scripts/verify-my-pay-assignment-browser.mjs` from Studio. You can set `PLAYWRIGHT_EXECUTABLE_PATH` to use a provided Chromium binary. A synthetic Uploader store forbids saves and approvals, and all service URLs are intercepted in process.
