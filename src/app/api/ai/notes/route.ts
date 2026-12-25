import { z } from "zod";
import { NOTE_KINDS } from "@/lib/ai/types";
import { needIn } from "@/server/auth";
import { body, route } from "@/server/http";
import { createNote, deleteNote, listNotes, notePatch, noteSchema, patchNote } from "@/server/ai/store";
import { limit } from "@/server/users";

export const dynamic = "force-dynamic";

/** Сақталғандар мен конспектілер. ?kind=answer|quote|note */
export const GET = route(async (req) => {
  const { db, me } = await needIn("ai");
  const k = z.enum(NOTE_KINDS).safeParse(new URL(req.url).searchParams.get("kind"));
  return { items: await listNotes(db, me, k.success ? k.data : undefined) };
});

const act = z.discriminatedUnion("t", [
  noteSchema.extend({ t: z.literal("create") }),
  notePatch.extend({ t: z.literal("patch"), id: z.uuid() }),
  z.object({ t: z.literal("delete"), id: z.uuid() }),
]);

export const POST = route(async (req) => {
  const { db, me } = await needIn("ai");
  await limit(db, `ai:note:${me.id}`, 60, 60);
  const x = await body(req, act, 600_000);
  if (x.t === "create") return { note: await createNote(db, me, noteSchema.parse(x)) }; // parse «t» өрісін алып тастайды
  if (x.t === "patch") { await patchNote(db, me, x.id, { title: x.title, body: x.body }); return { ok: true }; }
  await deleteNote(db, me, x.id);
  return { ok: true };
});
