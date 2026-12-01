import { createHmac } from "node:crypto";

export const UPLOADER_PAY_BRIDGE = "https://helios-upload-portal.vercel.app/team-portal/internal/v1";

export type Actor = { userId: string; role: string; email: string };
export type PayKind = "basic" | "pro" | "luxe" | "photos_only" | "video_only" | "drone_only" | "zillow_3d" | "real_twilight" | "split_photo" | "split_video" | "miscellaneous";
export type PayLine = { date: string; label: string; address?: string; cents: number | null; kind: PayKind; serviceRef: string; reason?: string };
export type RateKind = PayKind;
export type RateAmounts = Partial<Record<RateKind, number>>;
export type RateCard = { revision: number; tier: 1 | 2 | 3; effectiveOn: string; rates: RateAmounts };
const rateKinds = new Set(["basic","pro","luxe","photos_only","video_only","split_photo","split_video","drone_only","zillow_3d","real_twilight","miscellaneous"]);
function isRateAmounts(value: unknown): value is RateAmounts {
  return !!value && typeof value === "object" && !Array.isArray(value) && Object.entries(value).every(([k,v])=>rateKinds.has(k) && Number.isSafeInteger(v) && v > 0 && v <= 9_999_999);
}
function isRateCard(value: RateCard): boolean {
  return !!value && Number.isSafeInteger(value.revision) && value.revision > 0 && [1,2,3].includes(value.tier) &&
    typeof value.effectiveOn === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value.effectiveOn) && isRateAmounts(value.rates);
}
type WorkTarget = { memberId: string; weekStart: string };
export type WorkRequest =
  | { action: "list"; weekStart: string }
  | { action: "rate-cards"; memberId: string }
  | ({ action: "save-rate-card"; memberId: string; expectedRevision: number } & Omit<RateCard, "revision">)
  | { action: "preflight" }
  | { action: "mail-sink-check" }
  | { action: "photographer-preview-members" }
  | { action: "photographer-preview"; memberId: string; section: "week" | "pay" | "sop" | "checklists"; weekStart?: string; booking?:string; guide?:"photography"|"cinematic" }
  | ({ action: "get" | "sources" } & WorkTarget)
  | ({ action: "save"; expectedRevision: number; lines: PayLine[]; ready: boolean; noWork: boolean; reconciled: boolean } & WorkTarget)
  | ({ action: "review"; expectedRevision: number; decision: "approve" } & WorkTarget);
export type Week = WorkTarget & { revision: number; status: "draft" | "submitted" | "approved"; ready: boolean; lines: PayLine[]; noWork?: boolean; correction?: string | null; submittedAt?: string | null };
export type ReviewQueue = { enrolled: Array<{ id: string; name: string }>; weeks: Week[] };
export const payAssignmentReviewLabels={
  unknown_package:"Unmapped package or unlinked task",
  ambiguous_package:"More than one possible package assignment",
  missing_coverage:"Missing a named or scheduled core assignment",
  unmapped_work:"Additional work needs confirmation",
  tier_ineligible:"The role is not enabled for this tier",
  rate_missing:"No rate on the shoot date",
} as const;
export type AssignmentSuggestion = {kind:Exclude<PayKind,"miscellaneous">;ref:string;cents:number|null;relatedRefs:string[]};
export type SourceVisit = {date:string;address:string;timeLabel:string;refs:string[];suggestions?:AssignmentSuggestion[];
  assignmentReview?:Array<keyof typeof payAssignmentReviewLabels>};
export type PaySource = { state: "ready" | "unavailable"; visits: SourceVisit[]; suggestionState?: "ready" | "unavailable" };
const preflightBooleans = [
  "configured", "bridgeReady", "storeReady", "sourceReady", "senderConfigured", "senderVerified", "ownerRecipientReady",
  "writesEnabled", "emailsEnabled",
] as const;
const preflightCountBounds = {
  enrolledCount: 20, expectedEnrolledCount: 20, benchmarkVisitCount: 100, benchmarkTaskCount: 20_000, eligibleReviewerCount: 20,
} as const;
const preflightCounts = Object.keys(preflightCountBounds) as Array<keyof typeof preflightCountBounds>;
export type PayPreflightChecks = Record<typeof preflightBooleans[number], boolean> & Record<typeof preflightCounts[number], number | null>;
export type SinkResult = { sinkAccepted: false } | { sinkAccepted: true; senderAddress: string };
export type PhotographerPreview = { memberId: string; section: "week" | "pay" | "sop" | "checklists"; weekStart: string | null; html: string };
export type WorkResponse = { cards: RateCard[]; legacyRates: RateAmounts } | { card: RateCard } | { photographers: ReviewQueue["enrolled"] } | { preview: PhotographerPreview } | ReviewQueue | { week: Week | null } | { source: PaySource } | { checks: PayPreflightChecks } | SinkResult;
export type Bridge = (actor: Actor, request: WorkRequest) => Promise<WorkResponse>;

export function studioPaySinkCheckEnabled(env: NodeJS.ProcessEnv) {
  return env.VERCEL_ENV === "production" && env.TEAM_PAY_SINK_CHECK_ENABLED === "true" &&
    env.TEAM_PAY_WRITES_ENABLED !== "true" && env.TEAM_PAY_EMAILS_ENABLED !== "true";
}

export function parsePaySinkResult(value: unknown): SinkResult | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  if (!Object.hasOwn(raw, "sinkAccepted")) return null;
  const count = Object.keys(raw).length;
  if (raw.sinkAccepted === false && count === 1) return {sinkAccepted:false};
  if (raw.sinkAccepted !== true || count !== 2 || !Object.hasOwn(raw, "senderAddress")) return null;
  const sender = raw.senderAddress;
  if (typeof sender !== "string" || sender.length > 254 || sender !== sender.trim().toLowerCase() ||
      !/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9.-]+\.[a-z]{2,63}$/.test(sender)) return null;
  return {sinkAccepted:true,senderAddress:sender};
}

export function parsePayPreflightChecks(value: unknown): PayPreflightChecks | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  if (Object.keys(raw).length !== preflightBooleans.length + preflightCounts.length ||
      preflightBooleans.some(k => !Object.hasOwn(raw,k) || typeof raw[k] !== "boolean") ||
      preflightCounts.some(k => !Object.hasOwn(raw,k) || (raw[k] !== null && (
        typeof raw[k] !== "number" || !Number.isInteger(raw[k]) || raw[k] < 0 || raw[k] > preflightCountBounds[k]
      )))) return null;
  const result = Object.fromEntries([...preflightBooleans,...preflightCounts].map(k=>[k,raw[k]])) as PayPreflightChecks;
  if ((result.benchmarkVisitCount === null) !== (result.benchmarkTaskCount === null) ||
      result.sourceReady !== (result.benchmarkVisitCount !== null)) return null;
  return result;
}

export class TeamPayBridgeError extends Error {
  readonly status: number;
  constructor(status: number) {
    super("The Team Pay service did not confirm the request.");
    this.status = status;
  }
}

export const canReadPay = (actor: Actor | null): actor is Actor =>
  !!actor && ["OWNER", "ADMIN"].includes(actor.role) && /^[a-zA-Z0-9_-]{1,100}$/.test(actor.userId)
    && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(actor.email) && actor.email.length <= 254;

export function createStudioPayBridge({
  secret = process.env.TEAM_PAY_BRIDGE_SECRET,
  fetcher = fetch,
  env = process.env,
  clock = Date.now,
}: { secret?: string; fetcher?: typeof fetch; env?: NodeJS.ProcessEnv; clock?: () => number } = {}): Bridge {
  return async (actor, request) => {
    const writes = request.action === "save" || request.action === "review" || request.action === "save-rate-card";
    const fixedScope = request.action === "preflight" || request.action === "mail-sink-check";
    const preview = request.action === "photographer-preview" || request.action === "photographer-preview-members";
    if (!canReadPay(actor) || ((writes || fixedScope || preview || request.action === "rate-cards") && actor.role !== "OWNER")) {
      throw new TeamPayBridgeError(403);
    }
    if (writes && env.TEAM_PAY_WRITES_ENABLED !== "true") throw new TeamPayBridgeError(503);
    if (request.action === "mail-sink-check" && !studioPaySinkCheckEnabled(env)) throw new TeamPayBridgeError(503);
    if (!secret || secret.length < 43 || secret.length > 256) throw new TeamPayBridgeError(503);
    let url = UPLOADER_PAY_BRIDGE;
    if (env.VERCEL_ENV === "preview") {
      const target = env.TEAM_PAY_UPLOADER_PREVIEW_ORIGIN;
      if (!target || !/^https:\/\/helios-upload-portal-[a-z0-9-]+-helios-real-estate-media\.vercel\.app$/.test(target)) throw new TeamPayBridgeError(503);
      url = target + "/team-portal/internal/v1";
    }
    const work = fixedScope ? {action:request.action} : request;
    const body = JSON.stringify({ ...work, actorId: actor.userId, actorRole: actor.role, email: actor.email.trim().toLowerCase() });
    const ts = String(Math.floor(clock() / 1_000));
    const signature = createHmac("sha256", secret).update(ts + "\n" + body).digest("hex");
    let response;
    try {
      response = await fetcher(url, {
        method: "POST", redirect: "error", cache: "no-store", credentials: "omit",
        headers: { accept: "application/json", "content-type": "application/json", "x-helios-pay-ts": ts, "x-helios-pay-signature": signature },
        body, signal: AbortSignal.timeout(32_000),
      });
    } catch { throw new TeamPayBridgeError(503); }
    if (!response.ok) throw new TeamPayBridgeError([400, 403, 404, 409, 422].includes(response.status) ? response.status : 503);
    try {
      const value = await response.json();
      if (!value || typeof value !== "object") throw Error();
      if (request.action === "mail-sink-check") {
        const result = parsePaySinkResult(value);
        if (!result) throw Error();
        return result;
      }
      if (request.action === "preflight") {
        if (Array.isArray(value) || Object.keys(value).length !== 1 || !Object.hasOwn(value, "checks")) throw Error();
        const checks = parsePayPreflightChecks(value.checks);
        if (!checks) throw Error();
        return { checks };
      }
      if (request.action === "photographer-preview-members") {
        if (Object.keys(value).join() !== "photographers" || !Array.isArray(value.photographers) || value.photographers.length > 20)
          throw Error();
        const seen = new Set<string>();
        for (const p of value.photographers) {
          if (!p || Object.keys(p).sort().join() !== "id,name" || typeof p.id !== "string" || !/^[a-zA-Z0-9_-]{1,100}$/.test(p.id) ||
              typeof p.name !== "string" || !p.name.trim() || p.name.length > 160 || /[\u0000-\u001f\u007f]/.test(p.name) || seen.has(p.id)) throw Error();
          seen.add(p.id);
        }
        return { photographers: value.photographers };
      }
      if (request.action === "photographer-preview") {
        const v = value.preview;
        if (Object.keys(value).join() !== "preview" || !v || Object.keys(v).sort().join() !== "html,memberId,section,weekStart" ||
            v.memberId !== request.memberId || v.section !== request.section ||
            (request.weekStart !== undefined && v.weekStart !== request.weekStart) ||
            (["week","sop"].includes(request.section) ? v.weekStart !== null : !(v.weekStart === null || typeof v.weekStart === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v.weekStart))) ||
            typeof v.html !== "string" || Buffer.byteLength(v.html) > 300_000 ||
            !v.html.startsWith('<!doctype html><html lang="en" data-brand="helios" data-appearance-surface="studio">') ||
            /<(?:form|iframe|object|embed|base)\b/i.test(v.html)) throw Error();
        return { preview: v };
      }
      if (request.action === "rate-cards") {
        if (value.memberId !== request.memberId || !Array.isArray(value.cards) || value.cards.length > 12 ||
            !value.cards.every(isRateCard) || !isRateAmounts(value.legacyRates)) throw Error();
        return {cards:value.cards,legacyRates:value.legacyRates};
      }
      if (request.action === "save-rate-card") {
        if (value.memberId !== request.memberId || !isRateCard(value.card) ||
            value.card.revision !== request.expectedRevision + 1 || value.card.effectiveOn !== request.effectiveOn ||
            value.card.tier !== request.tier || Object.keys(value.card.rates).length !== Object.keys(request.rates).length ||
            Object.entries(request.rates).some(([k,v])=>value.card.rates[k] !== v)) throw Error();
        return {card:value.card};
      }
      if (request.action === "list") {
        if (!Array.isArray(value.enrolled) || !Array.isArray(value.weeks) || value.enrolled.length > 20 || value.weeks.length > 20) throw Error();
        return { enrolled: value.enrolled, weeks: value.weeks };
      }
      if (request.action === "sources") {
        const source = value.source;
        if (!source || !["ready", "unavailable"].includes(source.state) || !Array.isArray(source.visits) || source.visits.length > 100) throw Error();
        if (source.state === "unavailable") return { source: { state: "unavailable", visits: [] } };
        const lastDay = new Date(Date.parse(request.weekStart + "T00:00:00Z") + 6*864e5).toISOString().slice(0,10);
        const text = (part: unknown, max: number) => typeof part === "string" && part.length <= max && !/[\u0000-\u001f\u007f]/.test(part);
        const visits = (source.visits as SourceVisit[]).map(row => {
          const validDate = row && typeof row.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(row.date) &&
            row.date >= request.weekStart && row.date <= lastDay && new Date(row.date + "T00:00:00Z").toISOString().slice(0,10) === row.date;
          if (!validDate || !text(row.address,250) || !text(row.timeLabel,70) || !Array.isArray(row.refs) || row.refs.length > 120 ||
            row.refs.some(ref => typeof ref !== "string" || !/^[1-9]\d{0,15}:[1-9]\d{0,15}$/.test(ref))) throw Error();
          const base={date:row.date,address:row.address,timeLabel:row.timeLabel,refs:row.refs};
          if(actor.role!=="OWNER"||source.suggestionState!=="ready")return base;
          const kinds=new Set(["basic","pro","luxe","photos_only","video_only","split_photo","split_video","drone_only","zillow_3d","real_twilight"]);
          const seen=new Set<string>();
          if(!Array.isArray(row.suggestions)||row.suggestions.length>40||!Array.isArray(row.assignmentReview)||
             row.assignmentReview.length>6||row.assignmentReview.some(code=>!Object.hasOwn(payAssignmentReviewLabels,code)))throw Error();
          const suggestions=row.suggestions.map(s=>{
            if(!s||!kinds.has(s.kind)||!row.refs.includes(s.ref)||seen.has(s.ref)||
               (s.cents!==null&&(!Number.isSafeInteger(s.cents)||s.cents<0||s.cents>10_000_000))||
               !Array.isArray(s.relatedRefs)||!s.relatedRefs.includes(s.ref)||s.relatedRefs.length>row.refs.length||
               s.relatedRefs.some(ref=>!row.refs.includes(ref)))throw Error();
            seen.add(s.ref);
            return {kind:s.kind,ref:s.ref,cents:s.cents,relatedRefs:s.relatedRefs};
          });
          return {...base,suggestions,assignmentReview:row.assignmentReview};
        });
        const suggestionState=actor.role==="OWNER"&&["ready","unavailable"].includes(source.suggestionState)?source.suggestionState:undefined;
        return {source:{state:"ready",visits,...(suggestionState?{suggestionState}:{})}};
      }
      if (value.week === null && request.action === "get") return { week: null };
      if (value.week?.memberId !== request.memberId || value.week?.weekStart !== request.weekStart || !Number.isSafeInteger(value.week?.revision)) throw Error();
      if (!Array.isArray(value.week.lines) || !["draft", "submitted", "approved"].includes(value.week.status)) throw Error();
      if (request.action === "review" && (value.week.status !== "approved" || value.week.revision !== request.expectedRevision)) throw Error();
      if (request.action === "save" && (value.week.status !== "draft" || value.week.revision !== request.expectedRevision + 1 || value.week.ready !== request.ready)) throw Error();
      return { week: value.week };
    } catch { throw new TeamPayBridgeError(503); }
  };
}
