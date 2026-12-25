import { z } from "zod";
import { need } from "@/server/auth";
import { saveSettings } from "@/server/content";
import { body, route } from "@/server/http";

export const PATCH = route(async (req) => { const { db, me } = await need("admin"); await saveSettings(db, me, await body(req, z.record(z.string(), z.unknown()))); });
