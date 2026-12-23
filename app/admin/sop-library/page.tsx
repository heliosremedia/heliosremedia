import { notFound } from "next/navigation";
import { current, store } from "@/lib/standards/server";
import Editor from "./Editor";
export const dynamic = "force-dynamic";
export default async function Standards() {
  const actor = await current();
  if (!actor) notFound();
  const [approved, drafts] = await Promise.all([
    store.approved(),
    store.drafts(actor),
  ]);
  return <Editor owner={actor.owner} approved={approved} initial={drafts} />;
}
