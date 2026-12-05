# Managed Operations pilot

This pilot applies to an existing Operations-only account and an existing authenticated Studio identity in the configured workspace. It adds no Studio role and leaves legacy Uploader, Team Shoots, Team Pay and client logins alone. The two existing accounts may have different emails. Pairing requires proof from the signed-in native Operations account and the signed-in Studio account, followed by an exact owner-confirmed link on Accounts & Users.

In the isolated environment, the Operations user starts the link in Production Operations and uses the 10-minute code on `/portal-access`. The owner checks both identities and grants access on `/admin/users`. The recipient then opens Operations from Portal Access. The handoff is a signed cross-service request and a one-time browser POST. The destination stores a separate host-only cookie and verifies its grant and the current Studio account session version on read. Revoking access disables the prior managed session immediately and leaves the migrated native login disabled. The independent Studio owner session remains available for revoke, restore and incident recovery.

## Release gate

1. Both deployments must be addressed by their exact, isolated Vercel Preview origins. Use the same dedicated managed-Operations signing secret and workspace ID on both services. Leave the production flags off.
2. Provision disposable isolated databases with the current schemas. Apply the Uploader receiver migration there before using the feature. Seed a Studio owner, a Studio viewer paired with an Operations-only account, and an unentitled viewer. Keep e-mail, payroll and uploads disabled for the exercise.
3. Run the browser grant/revoke workflow through the actual protected deployments and verify unauthenticated, cross-role and previously issued sessions are denied. Check the separate owner recovery route. Keep the staging browser credentials outside Git.
4. Only after owner approval, onboard one verified pilot account. Confirm they can complete the sign-in before expanding to anyone else. Keep the legacy account policy for unmigrated staff. Disabling the feature stops managed access, and it does not automatically unlock migrated native credentials.

## Qualification checkpoint

The actual Studio and Uploader server code ran together in a local HTTPS pair with separate disposable Postgres/PGlite databases. The browser exercised native login, one-time proof, pending state, owner grant, Studio Viewer handoff, separate host cookies, protected destination denials, revocation and the independent owner session. This validates the local build with synthetic identities. The protected hosted deployments still need matching isolated origins, data and an approved pilot account before any live access changes.
