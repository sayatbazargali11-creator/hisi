import { need } from "@/server/auth";
import { route } from "@/server/http";
import { materialList } from "@/server/materials";

export const dynamic = "force-dynamic";

/** «Материалдар» тізімі. Рұқсаты жоқ оқушыға атаулары ғана келеді, файлдың сілтемесі келмейді. */
export const GET = route(async () => { const { db, me } = await need(); return { list: await materialList(db, me) }; });
