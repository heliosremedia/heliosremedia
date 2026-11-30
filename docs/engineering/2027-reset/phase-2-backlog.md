# Phase 2 backlog consolidation

The November 30, 2026 snapshot compares advertised Git refs with `main` at `2ea634442e05f3b25a92cb9c0b0080b18d14883c` and checks all five pages of the public open-PR list. The list and Git head refs agreed on all 114 open drafts. The only new branch and PR since the Phase 1 snapshot were the Phase 1 audit branch and #497. Keep #497 as the engineering instructions and audit review. [Phase 1 review](https://github.com/heliosremedia/heliosremedia/pull/497) · [Open PR list](https://github.com/heliosremedia/heliosremedia/pulls?q=is%3Apr+is%3Aopen)

## Historical V2 stack

Git ancestry shows that **112 historical drafts form one stack**. In ascending PR order from #208 through #322, each head contains the preceding draft head. PR #463 is independent. The [draft triage](portfolio-draft-triage.tsv) identifies the nearest preceding draft by verified ancestry and gives all 113 historical drafts a primary topic and disposition. A stacked head includes its predecessors. The comparison of #322 against its merge base with current main spans 1,050 files. Review and extract individual changes from the stack into focused current-main branches.

| Primary topic | Drafts | Dependency and disposition |
| --- | ---: | --- |
| Workspace foundation and Studio settings | 12 | Membership, lifecycle, and context precede workspace-bound edits. Keep #208/#209 for design and schema history, #211/#213 for integration contracts, and #215/#216 for baseline behavior and regression criteria. Requalify membership and session semantics against current account lifecycle behavior. |
| Release, bootstrap and rollback | 10 | #224 is prior art for moving migration writes out of the application build. #285 is prior CI evidence. #315–#321 cover mixed-version writes, restoration, bootstrap, and preflight. Use tests and acceptance criteria as inputs to the current release work. #322 records owner access prerequisites. |
| Public site and homepage | 27 | Start with stable workspace identity and ownership. Review public read context, homepage/media ownership and save ordering together. Keep the homepage mixed-version case with release qualification. |
| Blog and editorial media | 8 | Resolve workspace ownership and asset registration before generation, editing, and reattachment checks. Preserve distinct provider and restore behavior tests. |
| Newsletter | 35 | Order remaining work around audience and edition ownership, claim and schedule identity, generation recovery, then provider attempt and acceptance evidence. Keep #273 as an intermediate checkpoint and use #274–#294 for later proofs. |
| Social and publishing | 14 | Establish owned source and publication context before creation, approval, job settlement, and uncertain-outcome recovery. Establish migration replay evidence before extracting schema-dependent features. |
| Email, referral and client operations | 4 | Treat scoped audiences, referral campaigns, inquiry ownership, and client access as separate operational work. Reuse the underlying tenant assertions across the group. |
| Project media and Stream | 2 | Review upload and preview ownership with asset and publication lifecycle tests. Confirm the local storage contract and the development-provider qualification plan before a hosted test. |
| Email Studio UX | 1 | Prefer the current task-first layout and carry forward any missing user-facing test cases on that layout. See #463 below. |

The tip change of #224 adds a controlled-migration document and a focused build guard test along with the builder change. Current main still has its earlier builder and retains a set of branch-scoped staging workflows. The historical branch contains release and staging scripts absent from current main. Treat those scripts and historical rehearsal results as inputs for current-main verification. Keep one supported entry point per release operation and document the exact revision for hosted qualification. [Build-separation draft #224](https://github.com/heliosremedia/heliosremedia/pull/224) · [Isolated rollback draft #316](https://github.com/heliosremedia/heliosremedia/pull/316) · [Bootstrap draft #318](https://github.com/heliosremedia/heliosremedia/pull/318) · [Hosted access checkpoint #322](https://github.com/heliosremedia/heliosremedia/pull/322)

## Delivery and remaining work

| Reference | Verified evidence | Recommended disposition |
| --- | --- | --- |
| Email Studio #463 | Main includes focused tabs from #483 and Campaign History from #487. Current `EmailStudioTabs` keeps the composer mounted, uses keyboard navigation, and handles hash-based entry. The draft's standalone render script and task-specific test module remain absent from main. | Mark the original layout proposal superseded after review. Validate or port coverage for draft audience restoration, history search and filters, and preview behavior on the current UI using synthetic data. |
| Portfolio event-share, testimonial, monthly-report and location branches | Each of `1364fa03`, `9c55847d`, `c7049b71` and `4790dd38` has the same final blob and mode on every branch-changed path as current main. First-parent delivery commits identify #473, #453, #452 and #180 respectively. | Record main as the source of truth and confirm aliases and artifact consumers before archiving. |
| Portfolio and Studio integration and UI history | Dropbox forwarding `4872ee25` matches main on the two paths it changed and first-parent history identifies #448. Studio polish history `5109442c` matches on 22 changed paths and first-parent history identifies #487. The isolated owner Team Portal test tip `601f488d` matches on four changed paths. | Route further work through current-main regressions. Preserve any still-referenced environment or artifact evidence. |
| Team Pay and cross-repository preview branches | Several preview tips differ from main. Main has separate delivered commits for owner pay review, Rate Cards, photographer preview and signed schedule coverage. | Use a matched Studio/Uploader pair and a fixture-only contract checklist. Review any residual behavior differences individually and record the compatible web and data revisions before hosted qualification. |

[Email Studio draft #463](https://github.com/heliosremedia/heliosremedia/pull/463) · [Email Studio delivery #483](https://github.com/heliosremedia/heliosremedia/pull/483) · [Campaign History delivery #487](https://github.com/heliosremedia/heliosremedia/pull/487)

## Branch review

Of 527 total advertised branch tips, 115 are ancestors of the reviewed main, 411 historical tips diverge, and the Phase 1 branch is under its existing review. Among the historical divergent tips, nine end at the same final objects as main on all branch-changed paths. The other 402 have at least one different object on a changed path. Of the 257 divergent tips aged at least 60 days, three have matching changed paths and 254 still differ. Age uses the Phase 1 committer-date threshold.

The [divergent branch triage](phase-2-branch-triage.tsv) includes all 411 historical divergent tips. It groups them by existing draft topic where available, otherwise by feature names for routing. The 35 general or mixed entries require manual feature mapping. Path counts describe the cumulative branch delta from its merge base with current main. A path can differ because it was further edited on main. Use ancestry, matching changed paths, authenticated PR state, and exact artifact/deployment references as separate inputs to retirement decisions.

## Review order

1. Use the existing #497 for Phase 1 review. Keep active security, migration, and CI reviews focused on current main.
2. Validate applicable V2 gates on the Phase 2 bootstrap and release path. Inspect selected changes against their stack parent before porting them. A draft ancestry edge preserves historical order and does not establish a semantic dependency on every earlier change.
3. Consolidate Email Studio and related feature contracts against current tests. Keep providers disabled and use synthetic fixtures.
4. Have the repository owner confirm branch protection, deployment aliases, artifact consumers and active reviews before approving archival or closure of any historical item. No dispositions were applied during this review.

Commands used include the following. Compare net changed path identities using `git diff --no-renames --name-only "$base" "$tip"` and the intersection with `git diff --no-renames --name-only origin/main "$tip"`.

```sh
git ls-remote origin 'refs/heads/*' 'refs/pull/*'
git merge-base --is-ancestor "$older_draft_head" "$newer_draft_head"
git diff --shortstat --no-renames origin/main...3d7edc20
git diff --name-status --no-renames edf0a0a2^ edf0a0a2
```
