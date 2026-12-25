import { need } from "@/server/auth";
import { route } from "@/server/http";
import { weekList } from "@/server/weekly";

export const dynamic = "force-dynamic";
export const GET = route(async () => { const { db, me } = await need(); return weekList(db, me); });