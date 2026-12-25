import { z } from "zod";
import { COLLECTIONS } from "@/content/schema";
import type { Collection } from "@/content/types";
import { need } from "@/server/auth";
import { dropItem, saveItem } from "@/server/content";
import { body, route } from "@/server/http";

const collection = z.enum(COLLECTIONS as [Collection, ...Collection[]]);

export const PUT = route(async (req) => {
  const { db, me } = await need("teacher");
  const x = await body(req, z.object({ collection, item: z.record(z.string(), z.unknown()) }));
  await saveItem(db, me, x.collection, x.item);
});

export const DELETE = route(async (req) => {
  const { db, me } = await need("admin");
  const x = await body(req, z.object({ collection, id: z.string().max(40) }));
  await dropItem(db, me, x.collection, x.id);
});
