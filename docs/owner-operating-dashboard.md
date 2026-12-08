# Owner operating dashboard

The signed-in Studio owner opens `/admin`. Other roles follow their existing dashboard and access rules.

| Section | Evidence and coverage |
| --- | --- |
| Today’s shoots | Current Mountain-time task appointments within the workspace’s HDPhotoHub brand. Split appointments retain their own times. Cancellations appear separately. A clocked appointment needs coverage only when all its current lines are explicitly unassigned. Names use the verified member mapping or designated owner mapping. |
| Production and client commitments | Today’s scheduled orders, open service lines from visits within the previous seven Mountain days, and open lines on orders placed this Mountain week. Media checks are capped at 12 orders. Known open lines from the bounded source reads remain visible. The site and brand must match before media evidence is accepted. Visible photos on a released site, visible named tours, unfinished product lines and Uploader verification or editor handoff exceptions are distinct. An explicitly dated open service can be due today, tomorrow or late. An undated item remains undated. Site release supplies no proof of a client notice. Earlier orders without a visit in that rolling window and a complete all-studio deadline ledger are outside this projection. |
| Follow-up | Current NEW inquiries with verified workspace attribution, oldest first, capped at 30. Historical unassigned website inquiries can lack that attribution. |
| New bookings | Deduplicated, noncancelled orders created within the explicit Monday–Sunday Mountain week, through the check time. The order must include an active or completed task. An appointment, deposit or payment does not establish a new booking. Booked revenue is deferred. |
| Decisions | Future explicitly uncovered appointments and submitted pay weeks. Publishing, social alerts, retries and routine editor issues retain their existing views. |

## Preview qualification

On the dashboard branch, an authenticated Studio owner sees synthetic data at the real `/admin` entry on Vercel Preview. The fixture selector includes busy, quiet, unavailable and agent-return scenarios. Record links remain inside the fixtures. Authentication still uses the normal Studio session.

The appearance workflow tests anonymous, owner and viewer roles against a disposable local database double. It exercises desktop and mobile in Studio Day and Night, checks keyboard disclosure and synthetic links, and uploads screenshots. A second preview-branch check verifies the exact hosted revision rejects anonymous access. Neither check authenticates an owner on the hosted deployment.
