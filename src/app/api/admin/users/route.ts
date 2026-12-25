import { z } from "zod";
import { need } from "@/server/auth";
import { body, route } from "@/server/http";
import { listUsers, setRole } from "@/server/users";

export const GET = route(async (req) => { const { db } = await need("admin"); return { users: await listUsers(db, new URL(req.url).searchParams.get("q") ?? "") }; });

export const PATCH = route(async (req) => {
  const { db, me } = await need("admin");
  const x = await body(req, z.object({ id: z.uuid(), role: z.enum(["student", "teacher", "manager", "admin"]) }));
  await setRole(db, me, x.id, x.role);
});
