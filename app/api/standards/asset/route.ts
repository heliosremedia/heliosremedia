import { handle, headers, requireActor, store } from "@/lib/standards/server";
export function GET(req: Request) {
  return handle(
    async () =>
      new Response(
        new Uint8Array(
          await store.image(
            await requireActor(req),
            new URL(req.url).searchParams.get("id") || "",
          ),
        ),
        { headers: { ...headers, "Content-Type": "image/jpeg" } },
      ),
  );
}
