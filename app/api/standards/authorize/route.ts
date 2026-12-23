import { authorization, credentials } from "@/lib/standards/oauth";
import {
  handle,
  headers,
  current,
  requireActor,
  db,
  store,
  workspace,
  sign,
  equal,
} from "@/lib/standards/server";
import { check } from "@/lib/standards/library";
export function GET(req: Request) {
  return handle(async () => {
    const url = new URL(req.url);
    authorization(url.searchParams);
    const actor = await current();
    const esc = (s: string) =>
      s.replaceAll("&", "&amp;").replaceAll("<", "&lt;");
    const content = actor
      ? `<p>Connect as <strong>${esc(actor.name)}</strong>? ChatGPT can read approved standards and accessible draft history, save revisions, attach images and submit drafts for review. It cannot publish, manage users or access payroll. Only continue from the Helios workspace.</p>
 <form method="post"><input type="hidden" name="proof" value="${sign("consent\n" + actor.userId + "\n" + actor.sessionVersion + "\n" + url.search)}"><button>Authorize Helios SOP Library</button></form>`
      : '<p><a target="_blank" rel="noopener" href="/login">Sign in to Studio</a> with your authorized account, then return and refresh this page.</p>';
    return new Response(
      `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Helios Studio</title><main style="margin:10vh auto;max-width:30rem;padding:1rem;font:1.1rem/1.6 system-ui"><h1>Helios SOP Library</h1>${content}<p>To cancel, close this window.</p></main>`,
      {
        headers: {
          ...headers,
          "Content-Type": "text/html; charset=utf-8",
          "Content-Security-Policy":
            "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self' https://chatgpt.com",
          "Referrer-Policy": "same-origin",
        },
      },
    );
  });
}
export function POST(req: Request) {
  return handle(async () => {
    const a = await requireActor(req),
      url = new URL(req.url);
    check(
      equal(
        sign(
          "consent\n" + a.userId + "\n" + a.sessionVersion + "\n" + url.search,
        ),
        String((await req.formData()).get("proof")),
      ),
      "Refresh and authorize again.",
      403,
    );
    return new Response(null, {
      status: 303,
      headers: {
        ...headers,
        Location: await credentials(db, store, workspace).code(
          a,
          url.searchParams,
        ),
      },
    });
  });
}
