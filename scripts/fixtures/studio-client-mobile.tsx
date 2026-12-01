import InquiryManager, { type AdminInquiry } from "../../app/admin/inquiries/InquiryManager";
import EventStudio from "../../app/admin/events/EventStudio";

const inquiry: AdminInquiry = {
  id: "fixture-long-inquiry",
  status: "QUALIFIED",
  name: "Fixture Client with a Long Name and a Second Surname",
  email: "fixture-long-email-address-for-wrapping@example.test",
  phone: null,
  propertyAddress: "1442 Fictional Front Range Orchard Lane",
  city: "Fort Collins",
  state: "CO",
  postalCode: "80521",
  desiredDate: null,
  message: "This is synthetic.",
  sourcePage: "/fixture/portfolio",
  referrer: null,
  ctaName: null,
  utmSource: null,
  utmMedium: null,
  utmCampaign: null,
  utmContent: null,
  utmTerm: null,
  consent: true,
  assignedToId: null,
  assignedTo: null,
  followUpAt: null,
  requestedServices: [{service: {id: "fixture-service", name: "Photography and Cinematic Film"}}],
  notes: [],
  activities: [],
  createdAt: "2026-11-28T19:30:00.000Z",
  updatedAt: "2026-11-28T19:30:00.000Z",
  lastActivityAt: "2026-11-28T19:30:00.000Z",
};

export default function StudioClientMobileFixture({events}: {events:boolean}) {
  // Match the actual Studio shell's content width/gutters. No account or event APIs are used.
  return <div data-studio-appearance="night" className="admin-form-scope min-h-screen bg-[#09090a] text-[var(--foreground)]">
    <main className="min-w-0 px-4 py-5 sm:px-8 lg:pl-[17.5rem] lg:pr-10">
      <h1 className="mb-5 text-xl">{events ? "Event Invitations" : "Inquiries"}</h1>
      {events ? <EventStudio defaultTestEmail="preview@example.test" /> : <InquiryManager initialInquiries={[inquiry]} users={[]} />}
    </main>
  </div>;
}
