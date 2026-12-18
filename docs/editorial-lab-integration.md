# Editorial Lab launch

The Studio launcher is disabled by default and is available to authenticated owners of the configured workspace only. Configuration visibility in the sidebar is independent of the live gate. Each launch checks the Lab over HTTPS before returning a redirect. The Lab supplies the active recipe, current reference set, and director-approved evaluation digests. Studio requires an exact match to the approved recipe pinned in server configuration, and the launch fails closed when the Lab is unavailable or the approval no longer matches.

## Staging and activation

1. Use an authenticated staging Lab with private persistent state and an authorized reference set. Keep client media on the Lab. Configure separate Studio and Lab sessions.
2. A creative director reviews the full-resolution results and records approval on the current reference evaluation. The owner activates that immutable Lab recipe.
3. In staging, set the Lab readiness flag and a dedicated shared secret of at least 32 random URL-safe characters. Set Studio's workspace ID, HTTPS Lab origin, matching secret, and exact approved recipe digest. Enable the Studio flag only after the other values are in place. Use server-only variables.
4. Verify the owner launcher works with the approved version. Check an expired or changed approval prevents launch, and a non-owner cannot launch. Verify the destination requires its own sign-in. Promote the staging configuration only after owner approval.

## Rollback

Disable `HELIOS_EDITORIAL_LAB_ENABLED` first to hide the link and close the Studio route. Then disable the Lab readiness flag. This does not require moving photos or changing other Studio tools. For a recipe rollback, use the Lab audit trail to select a prior approved recipe. Confirm director approval is still current for the reference set before pinning the restored digest and enabling the launcher again.

The Cloud private preview remains independent of this integration. Never use a Cloud preview URL as the production Lab origin.

## Private editing through Studio

This second mode allows one designated active owner to open the private editor. It does not attest to any recipe or grant other Studio users access. Enabling both modes disables both launchers.

1. Prepare a persistent Vercel Sandbox and a private Drive per the engine repository's HOSTING.md. Scope the deployment identity to the intended project and withhold production resource access from previews. Never point a staging build at real data. Verify plan limits, billing, backups, the exact owner ID and workspace ID before enabling. Use a clean, reviewed runtime image with no tokens, preview files or client assets baked in.
2. Set HELIOS_EDITORIAL_LAB_WORKSPACE_ID and HELIOS_EDITORIAL_OWNER_ID from the verified Studio owner account. Set HELIOS_EDITORIAL_OWNER_KEY to a unique 32-byte base64url secret without padding. Set HELIOS_EDITORIAL_LAB_ORIGIN to the protected, separate Lab deployment and HELIOS_LAB_PROTECTION_BYPASS to its server-only Vercel automation key. Studio needs no storage or worker credentials. Keep HELIOS_EDITORIAL_LAB_ENABLED off. Set HELIOS_EDITORIAL_OWNER_ENABLED to 1 only in the intended environment. No environment values are client-side.
3. Open Editorial Lab in the Studio sidebar. Studio verifies the session. The separate Lab project checks the owner and workspace again, resumes only the existing workspace, checks the drive mount and starts the Lab if needed. The browser receives only a short-lived, one-use ticket in a fragment. Confirm owner access after cold start, warm relaunch, worker interruption and session expiry. Check Viewer, Admin, a second owner and a different workspace cannot launch. Verify a representative import, export, comparison and restore before cutover.
4. Use /admin/editorial-lab as the durable entry point. Do not bookmark the temporary compute URL. Each Lab session expires at the earlier of Studio token expiry and eight hours, and a compute stop invalidates it. Studio logout or role changes prevent new launches but do not immediately invalidate an already issued Lab session. For immediate revocation, disable the flag, redeploy Studio and stop the Lab process. Retain the drive and reconcile new work before restoring any snapshot.

### Owner verification before showing the link

Keep HELIOS_EDITORIAL_OWNER_LISTED unset or 0 for the first owner check. Once the private Lab and its storage pass staging, enable HELIOS_EDITORIAL_OWNER_ENABLED only for the designated account and use /admin/editorial-lab directly from that account's signed-in Studio session. Confirm the restored workspace and sign-in without a second password. Only then set HELIOS_EDITORIAL_OWNER_LISTED to 1 and redeploy the same revision for the sidebar check. Listing alone grants no access. To revoke launch access, turn off HELIOS_EDITORIAL_OWNER_ENABLED and redeploy, then stop the worker to invalidate outstanding sessions. Hiding the link alone does not revoke access.
