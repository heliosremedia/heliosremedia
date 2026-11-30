import AdminSectionNavigator from "../../app/admin/components/AdminSectionNavigator";
import AdminShell from "../../app/admin/components/AdminShell";
import BulkEmailStudio from "../../app/admin/email-studio/BulkEmailStudio";
import NewsletterDashboard from "../../app/admin/newsletter-studio/components/NewsletterDashboard";
import UserManager from "../../app/admin/users/UserManager";

const sections = ["Overview", "Membership", "Directory", "Settings", "Notifications", "History", "Audit", "Exports"]
  .map((label, index) => ({ href: `#qa-section-${index}` as const, label }));

const userDefaults = { active: true, createdAt: "2026-11-01T00:00:00Z", lastLoginAt: null };
const users = [
  { ...userDefaults, id: "fixture-owner", email: "owner@example.test", displayName: "Fixture Owner", title: "Creative director", role: "OWNER" as const },
  { ...userDefaults, id: "fixture-admin", email: "admin@example.test", displayName: "Fixture Admin", title: "Lead photographer", role: "ADMIN" as const },
  { ...userDefaults, id: "fixture-editor", email: "editor@example.test", displayName: "Fixture Editor", title: "Video editor", role: "EDITOR" as const },
];
const removed = [{ id: "fixture-removed", email: "removed@example.test", displayName: "Fixture Removed", accessRemovedAt: "2026-11-10T00:00:00Z" }];
const campaign = {
  id: "fixture-campaign", subject: "Fixture campaign", previewText: null, body: "**Fixture sent message**",
  templateKey: "SIGNATURE_DARK", status: "SENT",
  imageUrl: null, imageAlt: null, imageCaption: null, imageLink: null, recipientMode: "ALL", selection: {},
  recipientCount: 50, sentCount: 33, failedCount: 4,
  createdAt: "2026-11-01T00:00:00Z", sentAt: "2026-11-02T00:00:00Z", scheduledAt: null, scheduledTimeZone: null,
  rowVersion: 1, createdBy: { displayName: "Fixture Owner" },
  delivery: { delivered: 1, accepted: 2, awaitingConfirmation: 3, failed: 4 },
};

export default function StabilizationFixture({ admin = false }: { admin?: boolean }) {
  const actor = admin ? users[1] : users[0];

  return (
    <AdminShell
      session={{ role: actor.role, email: actor.email, displayName: actor.displayName, userId: actor.id, sessionVersion: 0, expiresAt: 0 }}
      initialNavigationFavorites={[]}
      businessName="Synthetic Studio"
    >
      <section aria-label="Account lifecycle fixture">
        <UserManager currentUserId={actor.id} currentRole={actor.role} initialUsers={users} initialRemovedAccounts={removed} invitations={[]} />
      </section>
      <section aria-label="Newsletter dashboard fixture">
        <NewsletterDashboard summary={null} />
      </section>
      <section aria-label="Email delivery fixture">
        <BulkEmailStudio clients={[]} groups={[]} campaigns={[campaign]} canSend={false} defaultTestEmail="" />
      </section>
      <section aria-label="Section navigation fixture">
        <AdminSectionNavigator projectEditor label="Fixture sections" sections={sections} />
        {sections.map(({ href, label }) => (
          <section id={href.slice(1)} key={href} style={{ minHeight: 440 }}>
            <h2>{label}</h2>
          </section>
        ))}
      </section>
    </AdminShell>
  );
}
