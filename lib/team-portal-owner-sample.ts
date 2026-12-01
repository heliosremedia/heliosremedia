import { gunzipSync } from "node:zlib";
import { sampleAssets } from "./team-portal-owner-sample-assets.ts";

const sampleRoot = "/admin/team-portal-sample";
const sampleMobileCss = `
@media(max-width:760px){
 html[data-studio-sample] body>.top,html[data-studio-sample] .shell>.side{background:#0d0d0f;color:#f5f1ea}
 html[data-studio-sample] body>.top .top-inner,html[data-studio-sample] .shell>.side{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:.25rem .6rem;padding:.6rem 1rem;min-width:0}
 html[data-studio-sample] .shell{display:block}
 html[data-studio-sample] .top-inner .brand-logo,html[data-studio-sample] .side .brand-logo{inline-size:clamp(6.5rem,32vw,8.5rem);block-size:auto;max-inline-size:100%}
 html[data-studio-sample] .side .mark{min-height:44px}
 html[data-studio-sample] .side .mark>.kicker{display:none}
 html[data-studio-sample] :is(.top-inner,.side)>nav{display:flex;grid-column:1/-1;grid-row:2;flex-wrap:wrap;gap:.15rem .3rem;min-width:0}
 html[data-studio-sample] :is(.top-inner,.side)>nav a{display:flex;align-items:center;min-height:44px;padding:.35rem .5rem;white-space:normal;border-radius:.45rem;line-height:1.15}
 html[data-studio-sample] :is(.top-inner,.side)>nav a[aria-current=page]{box-shadow:inset 2px 0 #d96b2b}
 html[data-studio-sample] .top-inner>.preview{grid-row:1;grid-column:2;justify-self:end;white-space:normal;max-inline-size:10rem;font-size:.69rem}
 html[data-studio-sample] body main{padding-top:1rem}
}
`;
const htmlType = "text/html; charset=utf-8";
const sampleRoutes = {
  "": ["index", htmlType],
  "my-pay.html": ["pay", htmlType],
  "helios-nav.css": ["nav", "text/css; charset=utf-8"],
} as const;

type SampleRoute = keyof typeof sampleRoutes;
type ReadStudioSession = () => Promise<{ role: string; email: string; workspaceId: string } | null>;
const sampleHeaders = {
  "Cache-Control": "private, no-store",
  "Content-Security-Policy": "default-src 'none'; img-src 'self'; font-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  "Referrer-Policy": "no-referrer",
  Vary: "Cookie",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "X-Robots-Tag": "noindex, nofollow",
};

function response(body: string | null, status: number, headers: HeadersInit = {}) {
  const result = new Headers(sampleHeaders);
  new Headers(headers).forEach((value, key) => result.set(key, value));
  return new Response(body, { status, headers: result });
}

// Match Studio's existing bootstrap-owner env normalization. No new secrets,
// local config, or roles are required. Missing configuration fails closed.
function configuredOwnerEmail(value: string | undefined) {
  const unquote = (v: string) =>
    (v.startsWith('"') || v.startsWith("'")) && (v.endsWith('"') || v.endsWith("'"))
      ? v.slice(1, -1).trim()
      : v;
  let normalized = unquote(value?.trim() ?? "");
  if (normalized.startsWith("HELIOS_ADMIN_EMAIL=")) {
    normalized = normalized.slice("HELIOS_ADMIN_EMAIL=".length).trim();
  }
  return unquote(normalized).toLowerCase();
}

export async function serveStudioTeamPortalSample(
  request: Request, parts: readonly string[], readSession: ReadStudioSession,
  ownerEmailSetting: string | undefined,
): Promise<Response> {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return response(null, 405, { Allow: "GET, HEAD" });
  }
  const path = parts.length <= 1 ? parts[0] ?? "" : null;
  if (path === null || !Object.hasOwn(sampleRoutes, path)) return response(null, 404);
  const [key, type] = sampleRoutes[path as SampleRoute];
  let session;
  try {
    // Studio's existing server verifier checks the persisted role, active flag
    // and session version. Cookies, user IDs and roles are not forwarded.
    session = await readSession();
  } catch {
    return response(null, 503);
  }
  if (!session) {
    if (type !== htmlType) return response(null, 401);
    const next = path === "" ? sampleRoot : sampleRoot + "/" + path;
    return response(null, 303, { Location: "/login?next=" + encodeURIComponent(next) });
  }
  const ownerEmail = configuredOwnerEmail(ownerEmailSetting);
  if (session.role !== "OWNER" || !session.workspaceId || !ownerEmail || session.email.toLowerCase().trim() !== ownerEmail) {
    return response(null, 403);
  }
  if (request.method === "HEAD") return response(null, 200, { "Content-Type": type });
  let body = gunzipSync(Buffer.from(sampleAssets[key], "base64")).toString("utf8");
  if (type === htmlType) {
    // Explicit root paths also work when Next normalizes a trailing slash.
    // The logo and fonts are Studio's existing public brand assets.
    body = body
      .replace("<html ", "<html data-studio-sample ")
      .replace("</head>", "<style>" + sampleMobileCss + "</style></head>")
      .replaceAll("./my-pay.html", sampleRoot + "/my-pay.html")
      .replaceAll("./helios-nav.css", sampleRoot + "/helios-nav.css")
      .replaceAll("./#", sampleRoot + "#")
      .replaceAll("./helios-logo.png", "/brand/helios-logo.png")
      .replaceAll("./helios.otf", "/fonts/helios.otf")
      .replaceAll("./heliosbold.ttf", "/fonts/heliosbold.ttf")
      .replaceAll("helios-team-pay-sample-v1", "helios-studio-team-pay-sample-v1")
      .replace('href="https://heliosremedia.com/" target="_blank" rel="noopener noreferrer">Helios Studio</a> · Uses Studio permissions.', 'href="/admin">Back to Studio</a>');
  }
  return response(body, 200, { "Content-Type": type });
}
