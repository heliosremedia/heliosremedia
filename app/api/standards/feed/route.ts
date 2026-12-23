import {
  handle,
  headers,
  json,
  sign,
  equal,
  store,
} from "@/lib/standards/server";
import { check, sopCode } from "@/lib/standards/library";
export function GET(req: Request) {
  return handle(async () => {
    const time = req.headers.get("x-library-time") || "",
      key = new URL(req.url).searchParams.get("key") || "";
    check(
      /^\d{13}$/.test(time) &&
        Math.abs(Number(time) - Date.now()) < 30000 &&
        equal(
          sign("published\n" + time + "\n" + key),
          req.headers.get("x-library-signature") || "",
        ),
      "Forbidden",
      403,
    );
    if (key === "list")
      return json(
        (await store.published()).map(({ code, edition, content }) => ({
          code,
          edition,
          title: content.title,
          category: content.category,
        })),
      );
    if (sopCode.test(key)) return json((await store.published(key))[0] ?? null);
    return new Response(new Uint8Array(await store.image(null, key)), {
      headers: { ...headers, "Content-Type": "image/jpeg" },
    });
  });
}
