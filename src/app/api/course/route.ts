import { z } from "zod";
import { CALL } from "@/lib/consent";
import { LEAD_FROM, applySchema } from "@/lib/course";
import { need } from "@/server/auth";
import { agree, courseState } from "@/server/course";
import { body, route } from "@/server/http";
import { apply, saveCall, withdrawCall } from "@/server/leads";
import { agreeSchema } from "@/server/users";

export const dynamic = "force-dynamic";

/** Курсқа шақыру, ұсыныс мәтіні, Telegram не WhatsApp сілтемесі және қоңырауға келісімнің күйі. */
export const GET = route(async () => { const { db, me } = await need(); return courseState(db, me); });

const from = z.enum(Object.keys(LEAD_FROM) as [string, ...string[]]);
const act = z.discriminatedUnion("t", [
  applySchema.extend({ t: z.literal("apply") }),
  z.object({ t: z.literal("call-on"), from, call: z.literal(CALL.v, "Келісім мәтіні жаңарды. Бетті жаңартып, қайталап көр.") }),
  z.object({ t: z.literal("call-off"), from }),
  z.object({ t: z.literal("policy"), agree: agreeSchema }),
]);

/** Курсқа қосылу батырмасының басылғаны, қоңырауға келісім беру не қайтарып алу, саясаттың жаңа нұсқасына келісу. Жауапта әрқашан сервердегі соңғы күй. */
export const POST = route(async (req) => {
  const { db, me } = await need();
  const x = await body(req, act);
  if (x.t === "apply") await apply(db, me, x);
  else if (x.t === "call-on") await saveCall(db, me, { page: x.from });
  else if (x.t === "call-off") await withdrawCall(db, me.id, x.from);
  else return agree(db, me);
  return courseState(db, me);
});