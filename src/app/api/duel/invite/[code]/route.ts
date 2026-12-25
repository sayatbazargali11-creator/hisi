import { needIn } from "@/server/auth";
import { inviteState } from "@/server/duel";
import { route } from "@/server/http";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ code: string }> };

/** Шақыру иесі досының қосылғанын осыдан біледі. */
export const GET = route<Ctx>(async (_req, { params }) => { const { db, me } = await needIn("duel"); return await inviteState(db, me, (await params).code); });
