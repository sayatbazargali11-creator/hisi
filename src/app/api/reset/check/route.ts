import { z } from "zod";
import { getDb } from "@/server/db";
import { body, route } from "@/server/http";
import { checkReset } from "@/server/reset";
import { ticketSchema } from "@/server/users";

const schema = z.object({ ticket: ticketSchema });

/** Telegram-дағы растауды күтіп тұрған бет бірнеше секунд сайын сұрайды. Билетті табу мүмкін емес, сондықтан шек қойылмаған. */
export const POST = route(async (req) => checkReset(await getDb(), (await body(req, schema)).ticket));
