import { z } from "zod";
import { need } from "@/server/auth";
import { body, route } from "@/server/http";
import { callLead, exportLeads, leadDetail, leadList, leadPatch, patchLead, setAccess } from "@/server/sales";

export const dynamic = "force-dynamic";

/** Тіркелгендер: менеджер мен әкімшіге. ?id — бір карточка мен тарихы. */
export const GET = route(async (req) => {
  const { db, me } = await need("manager");
  const id = new URL(req.url).searchParams.get("id");
  return id === null ? leadList(db, me) : leadDetail(db, me, id);
});

const act = z.discriminatedUnion("t", [
  leadPatch.extend({ t: z.literal("patch"), id: z.uuid() }),
  z.object({ t: z.literal("access"), id: z.uuid(), on: z.boolean() }),
  z.object({ t: z.literal("call"), user: z.uuid() }),
  z.object({ t: z.literal("export"), ids: z.array(z.uuid()).max(5000) }),
]);

export const POST = route(async (req) => {
  const { db, me } = await need("manager");
  const x = await body(req, act);
  switch (x.t) {
    case "patch": { const { id, t: _, ...rest } = x; void _; return patchLead(db, me, id, rest); }
    case "access": return setAccess(db, me, x.id, x.on);
    case "call": return callLead(db, me, x.user);
    case "export": return { csv: await exportLeads(db, me, x.ids) };
  }
});
