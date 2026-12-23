import { check } from "@/lib/standards/library";
import { rpc } from "@/lib/standards/mcp";
import { credentials } from "@/lib/standards/oauth";
import {
  db,
  store,
  workspace,
  handle,
  input,
  upload,
  production,
} from "@/lib/standards/server";
export function POST(req: Request) {
  return handle(async () => {
    check(
      production() &&
        (!req.headers.has("origin") ||
          req.headers.get("origin") === "https://chatgpt.com"),
      "Forbidden",
      403,
    );
    return rpc(
      await input(req),
      store,
      () =>
        credentials(db, store, workspace).bearer(
          req.headers.get("authorization"),
        ),
      async (a, file) => {
        const { download_url, file_id } = Object(file);
        check(
          typeof download_url === "string" &&
            typeof file_id === "string" &&
            file_id,
        );
        const u = new URL(download_url);
        check(
          u.protocol === "https:" &&
            !u.port &&
            !u.username &&
            !u.password &&
            (u.hostname === "files.oaiusercontent.com" ||
              u.hostname === "web-sandbox.oaiusercontent.com" ||
              (u.hostname === "chatgpt.com" &&
                u.pathname.startsWith("/backend-api/files/"))),
          "Upload an image from ChatGPT or use Studio.",
        );
        const r = await fetch(u, {
          redirect: "error",
          signal: AbortSignal.timeout(10000),
          cache: "no-store",
        });
        check(r.ok && r.body, "File unavailable. Reattach the image.");
        const reader = r.body.getReader(),
          chunks: Uint8Array[] = [];
        let size = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          size += value.length;
          if (size > 2400000) {
            await reader.cancel();
            check(false, "Maximum file size 2.4 MB.");
          }
          chunks.push(value);
        }
        return upload(a, Buffer.concat(chunks).toString("base64"));
      },
    );
  });
}
