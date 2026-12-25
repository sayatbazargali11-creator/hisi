import { z } from "zod";
import { MAX_MATERIALS } from "@/lib/materials";
import { need } from "@/server/auth";
import { body, route } from "@/server/http";
import { adminMaterials, confirmMaterial, createMaterial, deleteMaterial, editMaterial, materialCreateSchema, materialEditSchema, materialKind, orderMaterials } from "@/server/materials";

export const dynamic = "force-dynamic";

/** Барлық материал (жасырылғандары да). Тек әкімшіге. */
export const GET = route(async () => { const { db, me } = await need("admin"); return await adminMaterials(db, me); });

const act = z.discriminatedUnion("t", [
  z.object({ t: z.literal("create"), data: materialCreateSchema }),
  z.object({ t: z.literal("confirm"), id: z.uuid(), kind: materialKind }),
  z.object({ t: z.literal("edit"), id: z.uuid(), data: materialEditSchema }),
  z.object({ t: z.literal("order"), ids: z.array(z.uuid()).min(1).max(MAX_MATERIALS) }),
  z.object({ t: z.literal("delete"), id: z.uuid() }),
]);

/** Әр әрекет серверде тексеріліп, журналға жазылады. */
export const POST = route(async (req) => {
  const { db, me } = await need("admin");
  const x = await body(req, act);
  switch (x.t) {
    case "create": return await createMaterial(db, me, x.data);
    case "confirm": await confirmMaterial(db, me, x.id, x.kind); break;
    case "edit": await editMaterial(db, me, x.id, x.data); break;
    case "order": await orderMaterials(db, me, x.ids); break;
    case "delete": await deleteMaterial(db, me, x.id); break;
  }
  return await adminMaterials(db, me);
});
