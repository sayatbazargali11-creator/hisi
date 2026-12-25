import { z } from "zod";
import { getDb } from "@/server/db";
import { route } from "@/server/http";
import { fame } from "@/server/rating";

export const dynamic = "force-dynamic";
const q = z.object({ kind: z.enum(["week", "month"]).catch("week"), id: z.string().regex(/^(w|m):[\dW-]{6,9}$/).optional().catch(undefined) });

/** Даңқ залы: жабылған кезеңдердің жеңімпаздары. */
export const GET = route(async (req) => { const x = q.parse(Object.fromEntries(new URL(req.url).searchParams)); return await fame(await getDb(), x.kind, x.id); });
