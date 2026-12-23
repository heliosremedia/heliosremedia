import {
  handle,
  json,
  input,
  requireActor,
  store,
  upload,
} from "@/lib/standards/server";
export function GET(req: Request) {
  return handle(async () => {
    const actor = await requireActor(req),
      id = new URL(req.url).searchParams.get("draft");
    if (id) return json(await store.drafts(actor, id));
    const [approved, drafts] = await Promise.all([
      store.approved(),
      store.drafts(actor),
    ]);
    return json({ approved, drafts });
  });
}
export function POST(req: Request) {
  return handle(async () => {
    const a = await requireActor(req),
      data = await input(req, 3300000);
    return json(
      data?.action === "upload"
        ? await upload(a, data.data)
        : await store.change(a, data),
    );
  });
}
