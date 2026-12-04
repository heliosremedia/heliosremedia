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
