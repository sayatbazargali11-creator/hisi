import "server-only";
import { and, count, desc, eq, exists, inArray, isNotNull, isNull, lt, not, or, sql } from "drizzle-orm";
import { z } from "zod";
import { HOME } from "@/lib/cert";
import { COURSE } from "@/lib/course";
import { type Audience, BUTTON_TEXT, CAPTION_MAX, LABEL_MAX, MUTE_TEXT, PHOTO_MAX, type PostDraft, type PostsState, type PostStatus, TEXT_MAX } from "@/lib/post";
import { activeNow } from "./access";
import { type Db, schema as s } from "./db";
import { HttpError } from "./http";
import { saleOn } from "./pay";
import { logAdmin } from "./rating";
import { canPush, tgSend } from "./tg-api";
import { type Me, limit } from "./users";

/*
 * Telegram хабарландырулары. Әкімші жазады → кезекке (tg_sends) сол сәттегі алушылар түседі → серверлік функция секундына 20-дан жібереді (Telegram шегі шамамен 30).
 * Функция үзілсе, кезек сақталады: оны ашық тұрған бет не тәуліктік cron жалғастырады. Күмәнді дана қайталанбайды: бір адамға бір хабар екі рет бармағаны маңыздырақ.
 */

const C = s.tgContacts, P = s.tgPosts, N = s.tgSends;
type Post = typeof P.$inferSelect;
const BATCH = 20, LEASE = 90_000, DAY = 86_400_000;
export const NEWS_OFF = "news:off", NEWS_BUY = "news:kurs";
/** Ботқа алғаш жазған адамға боттың жауабымен бірге бір рет айтылады. */
export const NEWS_NOTE = "Курс жаңалықтары мен хабарландырулар да осы чатқа келеді. Қаламасаң, /stop деп жаз.";

/* ───────────── Алушылар ───────────── */

/** Ботқа жазған адамды тізімге қосады. Алғаш рет болса, true қайтады. phone — ботта өзі бөліскен өз нөмірі. */
export async function meet(db: Db, tgUser: number, phone: string | null, now = Date.now()): Promise<boolean> {
  const at = new Date(now);
  const [r] = await db.insert(C).values({ tgUser, phone, createdAt: at, lastAt: at }).onConflictDoUpdate({ target: C.tgUser, set: { lastAt: at, blockedAt: null, ...(phone ? { phone: sql`case when ${C.mutedAt} is null then ${phone} end` } : {}) } }).returning({ fresh: sql<boolean>`(xmax = 0)` });
  return r.fresh;
}

/** Хабарландыруды тоқтату не қайта қосу. Тоқтатса, кезекте тұрғаны да, нөмірі де алынады: бас тартқанының белгісі ғана қалады. Адамға айтылатын жауапты қайтарады. */
export async function mute(db: Db, tgUser: number, off: boolean, now = Date.now()): Promise<string> {
  const at = new Date(now), mutedAt = off ? at : null;
  const [d] = off ? [] : await db.select({ phone: s.tgDrafts.phone }).from(s.tgDrafts).where(eq(s.tgDrafts.tgUser, tgUser));
  await db.insert(C).values({ tgUser, mutedAt, phone: d?.phone, createdAt: at, lastAt: at }).onConflictDoUpdate({ target: C.tgUser, set: { mutedAt, blockedAt: null, lastAt: at, ...(off ? { phone: null } : d?.phone ? { phone: d.phone } : {}) } });
  if (off) await db.delete(N).where(and(eq(N.tgUser, tgUser), eq(N.status, "wait")));
  return off ? "Хабарландыру тоқтатылды. Чек пен доступ туралы жауап бұрынғыдай келеді. Қайта алғың келсе, /news деп жаз." : "Хабарландыру қосулы. Тоқтату үшін /stop деп жаз.";
}

/** Кімге барады. Нөмірін бөліспеген адамның курс алғаны белгісіз, сондықтан ол «алмағандар» қатарында. */
function reach(db: Db, a: Audience, now: number) {
  const open = exists(db.select({ x: sql`1` }).from(s.users).innerJoin(s.courseAccess, eq(s.courseAccess.userId, s.users.id)).where(and(eq(s.users.phone, C.phone), activeNow(COURSE, now))));
  return and(isNull(C.mutedAt), isNull(C.blockedAt), a === "all" ? undefined : a === "member" ? open : not(open));
}

/* ───────────── Хабардың өзі ───────────── */

export const postSchema = z.object({
  text: z.string().trim().min(1, "Хабардың мәтінін жаз.").max(TEXT_MAX, `Мәтін ${TEXT_MAX} таңбадан аспауы керек.`),
  photo: z.string().max(PHOTO_MAX, "Сурет тым үлкен.").regex(/^data:image\/jpeg;base64,\/9j\/[\w+/]+=*$/, "Сурет танылмады. Басқасын таңдап көр.").nullable(),
  button: z.discriminatedUnion("kind", [
    z.object({ kind: z.enum(["none", "kurs", "site"]) }),
    z.object({ kind: z.literal("link"), label: z.string().trim().min(1, "Батырманың жазуын толтыр.").max(LABEL_MAX, `Батырманың жазуы ${LABEL_MAX} таңбадан аспауы керек.`), url: z.url({ protocol: /^https$/, hostname: z.regexes.domain, error: "Батырманың сілтемесі https:// деп басталуы керек." }).max(500) }),
  ]),
  audience: z.enum(["all", "new", "member"]),
}).refine((x) => !x.photo || x.text.length <= CAPTION_MAX, `Суреті бар хабардың мәтіні ${CAPTION_MAX} таңбадан аспауы керек.`) satisfies z.ZodType<PostDraft>;

const site = () => (process.env.NEXT_PUBLIC_SITE_URL ?? HOME).replace(/\/$/, "");
const raw = (photo: string) => new Uint8Array(Buffer.from(photo.slice(photo.indexOf(",") + 1), "base64"));

function send(p: Pick<Post, "text" | "photo" | "button">, chat: number, fileId?: string | null) {
  const b = p.button, own = b.kind === "none" ? [] : [[b.kind === "kurs" ? { text: BUTTON_TEXT.kurs, callback_data: NEWS_BUY } : b.kind === "link" ? { text: b.label, url: b.url } : { text: BUTTON_TEXT.site, url: site() }]];
  const reply_markup = { inline_keyboard: [...own, [{ text: MUTE_TEXT, callback_data: NEWS_OFF }]] };
  if (!p.photo) return tgSend("sendMessage", { chat_id: chat, text: p.text, reply_markup });
  const x = { chat_id: chat, caption: p.text, reply_markup };
  return fileId ? tgSend("sendPhoto", { ...x, photo: fileId }) : tgSend("sendPhoto", x, raw(p.photo));
}

async function check(db: Db, x: PostDraft) {
  if (!canPush()) throw new HttpError(503, "Telegram бот қосылмаған.");
  if (x.button.kind === "kurs" && !(await saleOn(db))) throw new HttpError(409, "Ботта сату қосылмаған, сондықтан «Курсты алу» батырмасы жұмыс істемейді. Басқа батырма таңда.");
}

/** Байқау: хабар тек әкімшінің өз Telegram-ына барады. */
export async function tryPost(db: Db, me: Me, x: PostDraft): Promise<void> {
  await check(db, x);
  const to = await db.select({ id: s.tgStaff.tgUser }).from(s.tgStaff).where(eq(s.tgStaff.userId, me.id));
  if (!to.length) throw new HttpError(409, "Telegram-ың ботқа қосылмаған. Ботқа /manager деп жазып, нөміріңді жібер.");
  await limit(db, `tg:try:${me.id}`, 30, 3600);
  const r = await Promise.all(to.map((t) => send(x, t.id)));
  if (!r.some((y) => y.ok)) throw new HttpError(502, "Telegram хабарды қабылдамады. Мәтін мен сілтемені тексеріп, қайталап көр.");
}

/** Кезекке қояды, жіберуді runPost бастайды. id-ді бет береді: батырма екі рет басылса не сұрау қайталанса, хабар екіншісінде кетпейді. */
export async function createPost(db: Db, me: Me, id: string, x: PostDraft, now = Date.now()): Promise<void> {
  if ((await db.select({ id: P.id }).from(P).where(eq(P.id, id))).length) return;
  await check(db, x);
  await limit(db, `tg:post:${me.id}`, 10, 3600);
  await db.transaction(async (tx0) => {
    const tx = tx0 as unknown as Db;
    const [p] = await tx.insert(P).values({ id, text: x.text, photo: x.photo, hasPhoto: !!x.photo, button: x.button, audience: x.audience, by: me.id, createdAt: new Date(now) }).onConflictDoNothing().returning({ id: P.id });
    if (!p) return;
    await tx.execute(sql`insert into ${N} (post_id, tg_user) select ${id}::uuid, ${C.tgUser} from ${C} where ${reach(tx, x.audience, now)}`);
    const total = await tx.$count(N, eq(N.postId, id));
    if (!total) throw new HttpError(409, "Бұл топта хабар алатын адам жоқ.");
    await tx.update(P).set({ total }).where(eq(P.id, id));
    await logAdmin(tx, me.id, "Telegram хабарландыруы жіберілді", id, { audience: x.audience, total });
  });
}

export async function stopPost(db: Db, me: Me, id: string): Promise<void> {
  const [p] = await db.update(P).set({ status: "stopping" }).where(and(eq(P.id, id), eq(P.status, "sending"))).returning({ id: P.id });
  if (p) await logAdmin(db, me.id, "Telegram хабарландыруы тоқтатылды", id);
}

/* ───────────── Жіберу ───────────── */

/** Сандарын хабарландыруға жазып, кезекті тазалайды: кімге не барғаны сақталмайды. */
async function finish(db: Db, id: string, status: PostStatus) {
  await db.transaction(async (tx) => {
    const n = new Map((await tx.select({ st: N.status, n: count() }).from(N).where(eq(N.postId, id)).groupBy(N.status)).map((r) => [r.st, r.n]));
    await tx.update(P).set({ status, ok: n.get("ok") ?? 0, gone: n.get("gone") ?? 0, fail: (n.get("fail") ?? 0) + (n.get("busy") ?? 0), photo: null, fileId: null, leaseUntil: null, doneAt: new Date() }).where(eq(P.id, id));
    await tx.delete(N).where(eq(N.postId, id));
  });
}

const free = () => or(isNull(P.leaseUntil), lt(P.leaseUntil, new Date()));
const live = inArray(P.status, ["sending", "stopping"]);

/** Кезекті жібереді. Басқа функция жіберіп жатса, ештеңе істемейді. ms — осы шақыруға берілген уақыт: Vercel функцияны 300 секундта тоқтатады. */
export async function runPost(db: Db, id: string, { ms = 240_000, pace = 1000 } = {}): Promise<void> {
  const until = Date.now() + ms;
  const hold = (at: number | null) => db.update(P).set({ leaseUntil: at === null ? null : new Date(at) }).where(and(eq(P.id, id), live)).returning({ status: P.status });
  const [p] = await db.update(P).set({ leaseUntil: new Date(Date.now() + LEASE) }).where(and(eq(P.id, id), live, free())).returning();
  if (!p) return;
  // Алдыңғы функция үзілгенде кетіп бара жатқандары: жеткен-жетпегені белгісіз, қайталанбайды
  await db.update(N).set({ status: "fail" }).where(and(eq(N.postId, id), eq(N.status, "busy")));
  let fileId = p.fileId;
  while (Date.now() < until) {
    const [on] = await hold(Date.now() + LEASE);
    if (on?.status !== "sending") return finish(db, id, "stopped");
    const t0 = Date.now(), mine = eq(N.postId, id);
    // Суреттің біріншісі жалғыз кетеді: қалғандарына оның file_id белгісі керек
    const rows = await db.update(N).set({ status: "busy" }).where(and(mine, eq(N.status, "wait"), inArray(N.tgUser, db.select({ x: N.tgUser }).from(N).where(and(mine, eq(N.status, "wait"))).limit(p.photo && !fileId ? 1 : BATCH)))).returning({ to: N.tgUser });
    if (!rows.length) return finish(db, id, "done");
    const out = await Promise.all(rows.map(async ({ to }) => ({ to, r: await send(p, to, fileId) })));
    const put = async (status: string, list: number[]) => { if (list.length) await db.update(N).set({ status }).where(and(mine, inArray(N.tgUser, list))); };
    const of = (f: (r: (typeof out)[number]["r"]) => boolean) => out.filter((x) => f(x.r)).map((x) => x.to);
    const gone = of((r) => !r.ok && !!r.gone);
    await put("ok", of((r) => r.ok)); await put("gone", gone); await put("wait", of((r) => !r.ok && !!r.wait)); await put("fail", of((r) => !r.ok && !r.gone && !r.wait));
    if (gone.length) await db.update(C).set({ blockedAt: new Date() }).where(inArray(C.tgUser, gone));
    const got = out.find((x) => x.r.ok && x.r.fileId)?.r;
    if (!fileId && got?.ok && got.fileId) { fileId = got.fileId; await db.update(P).set({ fileId }).where(eq(P.id, id)); }
    // Бірде-біреуі жетпей жатса, мәтіні не сілтемесі жарамсыз не Telegram істемей тұр: қалғандарына жібермейміз
    if ((await db.$count(N, and(mine, eq(N.status, "fail")))) >= 5 && !(await db.$count(N, and(mine, eq(N.status, "ok"))))) return finish(db, id, "stopped");
    const pause = Math.max(pace - (Date.now() - t0), ...out.map((x) => (!x.r.ok && x.r.wait) || 0));
    if (Date.now() + pause >= until) { await hold(Date.now() + pause); return; }
    if (pause > 0) { await hold(Date.now() + pause + LEASE); await new Promise((go) => setTimeout(go, pause)); }
  }
  await hold(null);
}

/** Тәуліктік cron: үзіліп қалғандарын жалғастырады, жылдан асқандарын өшіреді. */
export async function resumePosts(db: Db): Promise<void> {
  await db.delete(P).where(and(inArray(P.status, ["done", "stopped"]), lt(P.createdAt, new Date(Date.now() - 365 * DAY))));
  if (!canPush()) return;
  for (const p of await db.select({ id: P.id }).from(P).where(and(live, free())).limit(5)) await runPost(db, p.id, { ms: 50_000 });
}

/* ───────────── Әкімшінің беті ───────────── */

export async function postsState(db: Db, me: Me, now = Date.now()): Promise<PostsState> {
  const n = (a: Audience) => db.$count(C, reach(db, a, now));
  const [all, fresh, member, muted, blocked, sale, staff, rows, queue] = await Promise.all([
    n("all"), n("new"), n("member"), db.$count(C, isNotNull(C.mutedAt)), db.$count(C, and(isNull(C.mutedAt), isNotNull(C.blockedAt))), saleOn(db),
    db.$count(s.tgStaff, eq(s.tgStaff.userId, me.id)),
    db.select({ p: P, first: s.users.firstName, nick: s.profiles.nick }).from(P).leftJoin(s.users, eq(s.users.id, P.by)).leftJoin(s.profiles, eq(s.profiles.userId, P.by)).orderBy(desc(P.createdAt)).limit(30),
    db.select({ id: N.postId, st: N.status, n: count() }).from(N).groupBy(N.postId, N.status),
  ]);
  return {
    ready: canPush(), sale, linked: staff > 0, counts: { all, new: fresh, member }, muted, blocked,
    posts: rows.map(({ p, first, nick }) => {
      const on = p.status === "sending" || p.status === "stopping", q = (st: string) => queue.find((x) => x.id === p.id && x.st === st)?.n ?? 0;
      return { id: p.id, text: p.text, hasPhoto: p.hasPhoto, button: p.button, audience: p.audience, status: p.status, total: p.total, ok: on ? q("ok") : p.ok, gone: on ? q("gone") : p.gone, fail: on ? q("fail") : p.fail, by: first ?? nick, at: p.createdAt.getTime(), idle: on && (!p.leaseUntil || p.leaseUntil.getTime() < now) };
    }),
  };
}
