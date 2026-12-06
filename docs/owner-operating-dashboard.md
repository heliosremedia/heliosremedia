# Owner operating dashboard

The owner view at `/admin` puts the appointment schedule and a single attention queue above analytics. Other Studio roles keep their existing dashboard. This release has no dependency on centralized portal identity.

| Area | Evidence and limits |
| --- | --- |
| Team Shoots | The workspace-associated HDPhotoHub V3 brand and Mountain-time configuration scope a read-only appointment search. Scheduled tasks are grouped by exact order and appointment time. Cancelled tasks are shown separately, never counted as active coverage. Split visits stay separate. The provider's current appointment is shown when history is unavailable. A missing field is distinct from an explicitly unassigned appointment. If the result is malformed or capped, describe the schedule as partial. Photographer names come from the verified Uploader member mapping when available. |
| Production | The Uploader companion branch adds an owner-only, signed, read-only projection of its existing shoot and batch status. It excludes archived and resolved issues. Explicit verification and editor handoff issues are separate from transfers in progress. The available schema does not establish client delivery, final QC, or actual deadlines for every shoot. The dashboard calls this out and links to the affected Studio record and Uploader. |
| Team Pay | Uses the existing Team Pay role and signed request. It shows the submitted-only review queue from activation through the current week and links to that photographer/week in Team Pay Review. Approval and manual Found payments are outside the dashboard. |
| Inquiries | Require a same-workspace assignee, or for an unassigned inquiry, matching referral ownership throughout its linked submissions. The count is always described as partial because the general contact form lacks an inquiry workspace identity. The lead link verifies that same relationship before opening the record. |
| Website and content | Uses workspace booking settings and public availability monitor. Stale or unconfigured monitoring is distinct from an outage. Newsletter attention uses the edition’s current state and excludes raw retry rows. Project drafts and unscoped blog posts do not establish that owner approval is needed. |

## Qualification and release

The owner-signed-in, Vercel Preview-only route `/admin/owner-dashboard-preview` has busy, quiet and failed-source scenarios. Fixture links stay in the preview and show the intended route without accessing real records. Review desktop and mobile with the Studio Day/Night picker. The route returns 404 outside Vercel Preview.

Deploy the companion Uploader reader through its own release after authorization and staging. Before enabling the combined dashboard, verify the deployed server against the configured HDPhotoHub brand and owner permissions, an unassigned booking and split visit, real submitted and already approved pay weeks, record links and an approved synthetic failure. The new reader is read-only and uses the existing Studio/Uploader verified owner exchange. Keep it separate from managed Operations sign-in and Editorial Lab. The dashboard can show unavailable data during a source outage.
