import { createHash } from "node:crypto";
import { isListingState, type Review } from "./review.ts";

type State = NonNullable<Review["proposed"]>;
export type Change = {
  siteId: number;
  address: string;
  before: State;
  after: State;
  evidence: string;
  changesPublicLinks: boolean;
};
export type LogEntry = {
  siteId: number;
  before: State | null;
  expectedAfter: State;
  observedAfter: State | null;
  phase: "attempt" | "verified" | "blocked" | "needs-review";
  message: string;
};
export type WritePolicy = {
  stopped: boolean;
  feedAuthorized: boolean;
  sideEffectsTested: boolean;
  automation: boolean;
  approvedRules: boolean;
};
const maxBatch = 10;
const maxEvidenceAgeMs = 15 * 60 * 1000;
const maxReadAgeMs = 30 * 1000;

export function changeFor(row: Review, changesPublicLinks: boolean): Change | null {
  if (row.disposition !== "Verified mismatch" || !row.proposed || !row.observed || !isListingState(row.site.status)) return null;
  const event = row.observed;
  return {
    siteId: row.site.siteId, address: row.site.address, before: row.site.status, after: row.proposed,
    evidence: JSON.stringify([event.feedId, event.board, event.listingId, event.reference, event.eventDate,
      event.address, event.unit, event.zip, event.propertyId, event.status]), changesPublicLinks,
  };
}
export function makePlan(changes: Change[]) {
  if (!changes.length || changes.length > maxBatch || new Set(changes.map(change => change.siteId)).size !== changes.length) {
    throw new Error("Select one to ten unique proposals.");
  }
  const sorted = [...changes].sort((a, b) => a.siteId - b.siteId);
  return { changes: sorted, digest: createHash("sha256").update(JSON.stringify(sorted)).digest("hex") };
}
export function automationRequested(value = process.env.LISTING_RECONCILIATION_PENDING_SOLD_AUTOMATION) {
  return value === "true";
}

export function permitsAutomation(policy: WritePolicy, change: Change) {
  return !policy.stopped && policy.feedAuthorized && policy.sideEffectsTested && policy.automation && policy.approvedRules &&
    !change.changesPublicLinks && (change.before === "Live" || change.before === "Pending") &&
    (change.after === "Pending" || change.after === "Sold");
}
type CurrentHub = { status: State; version: string; checkedAt: number };
type Adapter = {
  mode: "fixture" | "account";
  supports: (change: Change) => boolean;
  read: (siteId: number) => Promise<CurrentHub>;
  review: (siteId: number) => Promise<Review>;
  write: (change: Change, expectedVersion: string) => Promise<void>;
  reserveWrite: () => Promise<void>;
};
type ApprovedBatch = { digest: string; actorId: string; expiresAt: number };
export function approvePlan(plan: ReturnType<typeof makePlan>, actorId: string, now: number): ApprovedBatch {
  return { digest: plan.digest, actorId, expiresAt: now + maxEvidenceAgeMs };
}

export async function executeBatch(options: {
  plan: ReturnType<typeof makePlan>;
  approval?: ApprovedBatch;
  actorId: string;
  adapter: Adapter;
  policy: () => WritePolicy;
  appendAudit: (entry: LogEntry) => Promise<void>;
  now?: () => number;
}) {
  const { plan, approval, actorId, adapter, policy, appendAudit, now = Date.now } = options;
  const checkedPlan = makePlan(plan.changes);
  if (checkedPlan.digest !== plan.digest) throw new Error("Batch digest changed.");
  const results: LogEntry[] = [];
  for (const change of checkedPlan.changes) {
    let before: State | null = null;
    let observedAfter: State | null = null;
    let attempted = false;
    const record = (phase: LogEntry["phase"], message: string): LogEntry =>
      ({ siteId: change.siteId, before, expectedAfter: change.after, observedAfter, phase, message });
    const mayWrite = () => {
      const current = policy();
      const manual = approval?.digest === checkedPlan.digest && approval.actorId === actorId && approval.expiresAt > now();
      if (current.stopped || !current.feedAuthorized || !current.sideEffectsTested || !adapter.supports(change) ||
          !(manual || adapter.mode === "account" && permitsAutomation(current, change))) {
        throw new Error("Write gates are closed.");
      }
    };
    let result: LogEntry;
    try {
      mayWrite();
      await adapter.reserveWrite();
      const latestReview = await adapter.review(change.siteId);
      const latestChange = changeFor(latestReview, change.changesPublicLinks);
      const checkedAt = Date.parse(latestReview.checkedAt ?? "");
      const age = now() - checkedAt;
      if (!Number.isFinite(age) || age < 0 || age > maxEvidenceAgeMs ||
          latestReview.fixture !== (adapter.mode === "fixture") || !latestChange ||
          makePlan([latestChange]).digest !== makePlan([change]).digest) {
        throw new Error("Listing evidence is stale or changed.");
      }
      const hub = await adapter.read(change.siteId);
      before = hub.status;
      if (before !== change.before || !hub.version) throw new Error("HDPhotoHub differs from the approved state.");
      await appendAudit(record("attempt", "Expected state and listing event checked."));
      mayWrite();
      if (now() - checkedAt > maxEvidenceAgeMs) throw new Error("The listing lookup expired.");
      const readAge = now() - hub.checkedAt;
      if (!Number.isFinite(readAge) || readAge < 0 || readAge > maxReadAgeMs) throw new Error("The Hub observation expired.");
      attempted = true;
      await adapter.write(change, hub.version);
      observedAfter = (await adapter.read(change.siteId)).status;
      if (observedAfter !== change.after) throw new Error("The post-write state differs from the proposal.");
      result = record("verified", "Readback confirmed.");
    } catch {
      result = attempted
        ? record("needs-review", "Uncertain outcome. Halt the batch and inspect the provider before recovery.")
        : record("blocked", "Preflight failed. Check approval, current state, evidence freshness and provider health.");
    }
    await appendAudit(result);
    results.push(result);
    if (result.phase !== "verified") break;
  }
  return results;
}
