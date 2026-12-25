import { z } from "zod";
import { need } from "@/server/auth";
import { HttpError, logError } from "@/server/http";
import { adminTable, logAdmin, winners } from "@/server/rating";
import { type Cell, csv, xlsx } from "@/server/xlsx";

export const dynamic = "force-dynamic";

const q = z.object({ what: z.enum(["table", "winners"]).catch("table"), kind: z.enum(["week", "month", "all"]).catch("week"), period: z.string().max(16).optional(), format: z.enum(["csv", "xlsx"]).catch("xlsx") });
const STATUS = { pending: "Күтілуде", confirmed: "Расталды", awarded: "Марапатталды" } as const;

/** Рейтинг не жеңімпаздар тізімін Excel не CSV етіп береді. Тек бүркеншік ат пен сынып, телефон мен логин шықпайды. */
export async function GET(req: Request) {
  try {
    const { db, me } = await need("teacher");
    const x = q.parse(Object.fromEntries(new URL(req.url).searchParams));
    let name: string, rows: Cell[][];
    if (x.what === "winners") {
      const list = await winners(db);
      name = "hisi-jenimpazdar";
      rows = [["Кезең", "Орын", "Ойыншы", "Сынып", "Марапат", "XP", "Күйі"], ...list.map((w) => [w.period, w.place, w.nick, w.grade, w.title, w.xp, STATUS[w.status]])];
    } else {
      const t = await adminTable(db, x.kind, x.period);
      name = `hisi-reiting-${t.period.id.replace(/[^\w-]/g, "-")}`;
      rows = [["Орын", "Ойыншы", "Өңір", "Ойын саны", "Жеңіс", "Жеңіс пайызы", "RP"], ...t.rows.map((r) => [r.place, r.nick, r.region ?? "", r.games, r.wins, r.games ? Math.round((r.wins / r.games) * 100) : 0, r.rp])];
    }
    await logAdmin(db, me.id, "Экспорт", `${name}.${x.format}`);
    const data = x.format === "csv" ? new TextEncoder().encode(csv(rows)) : xlsx(name.slice(0, 31), rows);
    return new Response(new Blob([data as BlobPart]), { headers: {
      "Content-Type": x.format === "csv" ? "text/csv; charset=utf-8" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${name}.${x.format}"`, "Cache-Control": "no-store",
    } });
  } catch (e) {
    if (e instanceof HttpError) return Response.json({ error: e.message }, { status: e.status });
    logError("[export]", e);
    return Response.json({ error: "Экспорт жасалмады." }, { status: 500 });
  }
}
