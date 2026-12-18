import { requireAdminSession } from "@/lib/auth/session";
import { launchOwnerLab, ownerLabConfig } from "@/lib/editorial-lab";

export const maxDuration = 60;

const headers = {
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "no-referrer",
  "X-Frame-Options": "DENY",
  "X-Robots-Tag": "noindex, nofollow",
};

export async function GET() {
  const owner = await requireAdminSession();
  if (!ownerLabConfig(owner, process.env)) return new Response("Not found", { status: 404, headers });
  const url = await launchOwnerLab(owner, process.env);
  if (!url || !/^https:\/\/sb-[a-z0-9-]+\.vercel\.run\/#studio-ticket=[A-Za-z0-9_-]{43}$/.test(url.href)) {
    return new Response("Editorial Lab is unavailable. Try again from Studio.", { status: 503, headers });
  }

  // Keep uploads and downloads on the authenticated worker, outside Studio's body limit.
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Editorial Lab · Helios Studio</title></head>
<body style="margin:0"><iframe title="Editorial Lab" referrerpolicy="no-referrer"
style="display:block;width:100%;height:100vh;height:100dvh;border:0" src="${url.href}"></iframe></body></html>`, {
    headers: {
      ...headers,
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": `default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; style-src 'unsafe-inline'; frame-src ${url.origin}`,
    },
  });
}
