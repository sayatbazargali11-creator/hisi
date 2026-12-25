import { z } from "zod";
import { needIn } from "@/server/auth";
import { HttpError, body, route } from "@/server/http";
import { confirmFile, coverOf, coverSchema, deleteDoc, docFor, docView, embedStep, failDoc, findInDoc, indexDoc, labelsSchema, pageMetas, pageTexts, pagesSchema, patchDoc, patchSchema, saveLabels, savePages, setCover } from "@/server/ai/docs";
import { bookmarks } from "@/server/ai/store";
import { limit } from "@/server/users";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
type Ctx = { params: Promise<{ id: string }> };

/**
 * ?pages — құжат және беттерінің баспа нөмірлері; ?from=&to= — беттердің мәтіні (10 беттен аспайды);
 * ?q= — кітап ішінен іздеу; ?cover — мұқаба суреті; ?bookmarks — оқушының бетбелгілері.
 */
export const GET = route<Ctx>(async (req, { params }) => {
  const { db, me } = await needIn("ai", true);
  const id = (await params).id;
  const p = new URL(req.url).searchParams;
  if (p.has("cover")) {
    await docFor(db, me, id);
    const c = await coverOf(db, id);
    const m = c && /^data:(image\/(?:jpeg|webp|png));base64,(.+)$/.exec(c);
    if (!m) throw new HttpError(404, "Мұқаба жоқ.");
    return new Response(Buffer.from(m[2], "base64"), { headers: { "Content-Type": m[1], "Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff" } });
  }
  await limit(db, `ai:doc:read:${me.id}`, 240, 60);
  if (p.has("pages")) { const doc = await docView(db, me, id); return { doc, pages: await pageMetas(db, id) }; }
  if (p.has("bookmarks")) return { items: await bookmarks(db, me, id) };
  if (p.has("q")) { await docFor(db, me, id); return { hits: await findInDoc(db, id, p.get("q") ?? "") }; }
  const from = Number(p.get("from") ?? 1);
  const to = Number(p.get("to") ?? from);
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 1 || to < from || to - from > 9) throw new HttpError(400, "Бет нөмірі қате.");
  await docFor(db, me, id);
  return { pages: await pageTexts(db, id, from, to) };
});

const act = z.discriminatedUnion("t", [
  pagesSchema.extend({ t: z.literal("pages") }),
  labelsSchema.extend({ t: z.literal("labels") }),
  z.object({ t: z.literal("index") }),
  z.object({ t: z.literal("embed") }),
  z.object({ t: z.literal("file") }),
  z.object({ t: z.literal("error"), message: z.string().max(300) }),
  z.object({ t: z.literal("cover"), cover: coverSchema.nullable() }),
  patchSchema.extend({ t: z.literal("patch") }),
]);

/** Жүктеу қадамдары (беттер, индекс, векторлар, файл, мұқаба) және өзгерту. Рұқсатты docFor тексереді: кітапхана — тек әкімші, өз файлы — тек иесі. */
export const POST = route<Ctx>(async (req, { params }) => {
  const { db, me } = await needIn("ai", true);
  const id = (await params).id;
  await limit(db, `ai:doc:write:${me.id}`, 600, 600);
  const x = await body(req, act, 2_000_000);
  switch (x.t) {
    case "pages": await savePages(db, me, id, x); return { ok: true };
    case "labels": await saveLabels(db, me, id, x); return { ok: true };
    case "index": return await indexDoc(db, me, id);
    case "embed": return await embedStep(db, me, id);
    case "file": await confirmFile(db, me, id); return { ok: true };
    case "error": await failDoc(db, me, id, x.message); return { ok: true };
    case "cover": await setCover(db, me, id, x.cover); return { ok: true };
    case "patch": await patchDoc(db, me, id, x); return { doc: await docView(db, me, id) };
  }
});

/** Құжатты беттерімен, үзінділерімен, векторларымен және файлымен бірге өшіру. */
export const DELETE = route<Ctx>(async (_req, { params }) => {
  const { db, me } = await needIn("ai", true);
  await deleteDoc(db, me, (await params).id);
  return { ok: true };
});
