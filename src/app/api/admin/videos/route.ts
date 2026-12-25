import { z } from "zod";
import { need } from "@/server/auth";
import { body, route } from "@/server/http";
import { limit } from "@/server/users";
import {
  adminVideos, collectionSchema, confirmVideo, createKinescopeVideo, createVideo, createYoutubeVideo, deleteCollection, deleteVideo, editVideo, imageSchema, lessonTasksSchema, saveCollection, saveVideoTasks,
  kinescopeInfo, setVideoCover, videoCreateSchema, videoEditSchema, youtubeCreateSchema, youtubeInfo,
} from "@/server/videos";
import { bonusCreateSchema, bonusEditSchema, bonusKind, confirmBonus, createBonus, deleteBonus, editBonus } from "@/server/bonus";

export const dynamic = "force-dynamic";

/** Барлық топ пен видео (жоба мен тексерудегілері де). Тек әкімшіге. */
export const GET = route(async () => {
  const { db, me } = await need("admin");
  return await adminVideos(db, me);
});

const act = z.discriminatedUnion("t", [
  z.object({ t: z.literal("collection"), id: z.uuid().nullable(), data: collectionSchema }),
  z.object({ t: z.literal("collection-delete"), id: z.uuid() }),
  z.object({ t: z.literal("video-create"), data: videoCreateSchema }),
  z.object({ t: z.literal("yt-info"), url: z.string().trim().min(5).max(400) }),
  z.object({ t: z.literal("video-youtube"), data: youtubeCreateSchema }),
  z.object({ t: z.literal("ks-info"), url: z.string().trim().min(5).max(400) }),
  z.object({ t: z.literal("video-kinescope"), data: youtubeCreateSchema }),
  z.object({ t: z.literal("video-edit"), id: z.uuid(), data: videoEditSchema }),
  z.object({ t: z.literal("video-cover"), id: z.uuid(), cover: imageSchema.nullable() }),
  z.object({ t: z.literal("video-confirm"), id: z.uuid() }),
  z.object({ t: z.literal("video-delete"), id: z.uuid() }),
  z.object({ t: z.literal("video-tasks"), id: z.uuid(), tasks: lessonTasksSchema }),
  z.object({ t: z.literal("bonus-create"), data: bonusCreateSchema }),
  z.object({ t: z.literal("bonus-confirm"), id: z.uuid(), kind: bonusKind.default("pdf") }),
  z.object({ t: z.literal("bonus-edit"), id: z.uuid(), data: bonusEditSchema }),
  z.object({ t: z.literal("bonus-delete"), id: z.uuid() }),
]);

/** Әр әрекет серверде тексеріліп (тек әкімші), журналға жазылады. Мұқаба сурет болғандықтан сұрау 600 КБ-қа дейін. */
export const POST = route(async (req) => {
  const { db, me } = await need("admin");
  const x = await body(req, act, 600 * 1024);
  switch (x.t) {
    case "collection": return await saveCollection(db, me, x.id, x.data);
    case "collection-delete": await deleteCollection(db, me, x.id); return { ok: true };
    case "video-create": return await createVideo(db, me, x.data);
    // YouTube-қа сұрау: әкімшіге де шек (минутына 30)
    case "yt-info": await limit(db, `yt:${me.id}`, 30, 60); return await youtubeInfo(me, x.url);
    case "video-youtube": await limit(db, `yt:${me.id}`, 30, 60); return await createYoutubeVideo(db, me, x.data);
    // Kinescope-қа сұрау да шектеулі
    case "ks-info": await limit(db, `ks:${me.id}`, 30, 60); return await kinescopeInfo(me, x.url);
    case "video-kinescope": await limit(db, `ks:${me.id}`, 30, 60); return await createKinescopeVideo(db, me, x.data);
    case "video-edit": await editVideo(db, me, x.id, x.data); return { ok: true };
    case "video-cover": await setVideoCover(db, me, x.id, x.cover); return { ok: true };
    case "video-confirm": await confirmVideo(db, me, x.id); return { ok: true };
    case "video-delete": await deleteVideo(db, me, x.id); return { ok: true };
    case "video-tasks": await saveVideoTasks(db, me, x.id, x.tasks); return { ok: true };
    case "bonus-create": return await createBonus(db, me, x.data);
    case "bonus-confirm": await confirmBonus(db, me, x.id, x.kind); return { ok: true };
    case "bonus-edit": await editBonus(db, me, x.id, x.data); return { ok: true };
    case "bonus-delete": await deleteBonus(db, me, x.id); return { ok: true };
  }
});
