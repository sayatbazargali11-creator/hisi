import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { eq } from "drizzle-orm";
import { CALL, POLICY } from "@/lib/consent";
import { LEAD_STATUS, type LeadFrom, VERDICT, applySchema } from "@/lib/course";
import { type Filters, WATCH_STATES, toCsv } from "@/lib/report";
import { readSource, sourceName } from "@/lib/source";
import { DAY } from "@/lib/week";
import { courseState } from "@/server/course";
import { type Db, connect, schema as s } from "@/server/db";
import { migrateDb } from "@/server/db/migrate";
import { HttpError } from "@/server/http";
import { apply, saveCall, withdrawCall } from "@/server/leads";
import { analytics, certificates, exportCerts, exportStudents, exportWatch, filterSchema, studentDetail, students, watchReport } from "@/server/report";
import { callLead, exportLeads, leadDetail, leadList, leadPatch, patchLead, setAccess } from "@/server/sales";
import { confirmSignUp, requestSignUp } from "@/server/signup";
import { type Me, accountSchema, createUser, findUser, insertUser, listUsers, registerSchema } from "@/server/users";
import { createYoutubeVideo, saveCollection, videoView } from "@/server/videos";
import { startMobizon } from "./mobizon";

/* Тіркелу, келісім, өтінім, сату бөлімі және есептер. Нөмірлер мен аттар — жасанды, SMS ешқайда кетпейді. */

const PASS = "uzyn-qupiya-soz";
let db: Db, sms: Awaited<ReturnType<typeof startMobizon>>, n = 0, lesson = "", second = "";
const who: Record<string, Me> = {};
const is = (status: number, text = "") => (e: unknown) => e instanceof HttpError && e.status === status && e.message.includes(text);
const phone = () => `7707${String(3_000_000 + ++n)}`;
const send = (x: object = {}) => applySchema.parse({ key: randomUUID(), from: "home", ...x });
const cards = (me: Me) => db.select().from(s.leads).where(eq(s.leads.userId, me.id));
const events = async (me: Me) => (await db.select({ kind: s.leadEvents.kind, page: s.leadEvents.page, ref: s.leadEvents.ref }).from(s.leadEvents).innerJoin(s.leads, eq(s.leads.id, s.leadEvents.leadId)).where(eq(s.leads.userId, me.id)).orderBy(s.leadEvents.id));
const mine = async (me: Me) => (await leadList(db, who.menedzher)).list.find((x) => x.userId === me.id);

/** Телефоны расталған оқушы. */
async function pupil(x: { grade?: string; phone?: string | null; source?: object; name?: string } = {}): Promise<Me> {
  const id = await insertUser(db, { login: `oqushy.${++n}`, passwordHash: "x", nick: `Оқушы ${n}`, firstName: x.name ?? "Сынақ", grade: x.grade ?? "11-сынып", phone: x.phone === null ? null : x.phone ?? phone(), source: x.source ?? null });
  return (await findUser(db, id!))!;
}

before(async () => {
  db = await connect("pglite:memory");
  await migrateDb(db, "pglite:memory");
  sms = await startMobizon();
  Object.assign(process.env, { MOBIZON_URL: sms.url, MOBIZON_API_KEY: "test-key", AUTH_SECRET: "test-secret" });
  for (const [login, role] of [["bas", "admin"], ["menedzher", "manager"], ["ustaz", "teacher"]] as const) who[login] = (await findUser(db, await createUser(db, accountSchema.parse({ login, password: PASS, nick: login, grade: "Мұғалім" }), role)))!;
  const c = (await saveCollection(db, who.bas, null, { title: "Сынақ тобы", description: "", info: "", tone: "orange", ai: false, status: "published", n: 0 })).id;
  const mk = async (i: number) => (await createYoutubeVideo(db, who.bas, { collectionId: c, title: `${i}-сабақ`, description: "", era: null, status: "published", duration: 100, portrait: false, chapters: [], url: `https://youtu.be/Satu_Synaq${i}`, n: i }, async () => ({ title: "Сынақ", author: "Арна", portrait: false }))).id;
  lesson = await mk(1); second = await mk(2);
});
beforeEach(() => db.delete(s.rateLimits));
after(() => sms.close());

/* ───────────── Тіркелу ───────────── */

test("тіркелу: телефон расталған соң оқушы лидтер тізіміне өзі түседі, жазған деректері менеджерге көрінеді", async () => {
  // Жарнама сілтемесінен тек рұқсат етілген белгілер алынады
  const source = readSource("https://historica-platform.vercel.app/?utm_source=instagram&utm_campaign=reels&phone=87071234567&token=qupiya&utm_term=87071234567", "https://l.instagram.com/path?u=1", "historica-platform.vercel.app");
  assert.deepEqual(source, { utm_source: "instagram", utm_campaign: "reels", ref: "l.instagram.com", page: "/" });
  const x = registerSchema.parse({ firstName: "Сынақова Аружан", phone: "8 (707) 111-22-33", grade: "10-сынып", password: PASS, agree: POLICY, source }); assert.equal(x.phone, "77071112233", "нөмір бірыңғай пішінде");
  const r = await requestSignUp(db, x);
  const found = async () => (await leadList(db, who.menedzher)).list.filter((l) => l.name === "Сынақова Аружан");
  assert.equal((await found()).length, 0, "расталмаған нөмір тізімге түспейді");
  await confirmSignUp(db, r.ticket, sms.got.at(-1)!.code); await confirmSignUp(db, r.ticket, sms.got.at(-1)!.code).catch(() => null);
  const list = await found(); assert.equal(list.length, 1); const [l] = list;
  assert.deepEqual([l.contact.phone, l.grade, l.source, l.status, l.verdict, l.certs, l.nick], ["+7 707 111 22 33", "10-сынып", sourceName(source), "new", null, null, null], "автоматты ойын аты менеджерге шықпайды");
  assert.ok(Math.abs(l.registeredAt - Date.now()) < 60_000);
  const row = (await students(db, who.bas)).find((u) => u.id === l.userId)!; assert.deepEqual([row.name, row.opened, row.watch, row.status], ["Сынақова Аружан", 0, null, "new"], "видео ашпаған оқушы да көрінеді");
});

test("лидтер тізімінде тіркелген әр оқушы бір рет тұрады, қызметкер тұрмайды", async () => {
  const no = await pupil({ phone: null }), yes = await pupil();
  const { list } = await leadList(db, who.menedzher), ids = list.map((l) => l.userId);
  assert.equal(new Set(ids).size, ids.length); assert.equal(ids.length, (await db.select().from(s.users).where(eq(s.users.role, "student"))).length);
  for (const x of [no, yes]) assert.ok(ids.includes(x.id)); for (const x of [who.bas, who.menedzher, who.ustaz]) assert.ok(!ids.includes(x.id));
  // Қатар ашылған екі бет карточканы екі рет жасамайды
  const she = await pupil(); await Promise.all([leadList(db, who.menedzher), leadList(db, who.bas)]); assert.equal((await cards(she)).length, 1);
});

/* ───────────── Өтінім ───────────── */

test("курсқа қосылу батырмасы қайта-қайта басылса да бір рет саналады, беті мен сабағы сақталады, менеджер тізіміне шықпайды", async () => {
  const me = await pupil(), one = send({ from: "lesson", ref: second, call: CALL.v, source: { utm_source: "tiktok", phone: "87071234567" } });
  await Promise.all([apply(db, me, one), apply(db, me, one), apply(db, me, send({ from: "ai" }))]); await apply(db, me, one);
  assert.equal((await cards(me)).length, 1);
  const ev = await events(me); assert.equal(ev.filter((x) => x.kind === "apply").length, 2, "бір басу — бір жазба, екінші беттегі қызығушылық тарихта"); assert.ok(ev.some((x) => x.kind === "apply" && x.page === "lesson" && x.ref === second));
  assert.ok(!JSON.stringify(await db.select({ x: s.leadEvents.source }).from(s.leadEvents)).includes("8707"));
  const st = await courseState(db, me); assert.deepEqual([st.lead !== null, st.me.phone !== null, st.me.name], [true, true, "Сынақ"]);
  const row = (await mine(me))!; assert.equal(row.status, "new"); assert.ok((await cards(me))[0].appliedAt); assert.ok(!/applied|prefer|"from"/.test(JSON.stringify(row)));
  await assert.rejects(apply(db, who.bas, send()), is(409)); assert.equal(applySchema.safeParse({ key: randomUUID(), from: "basqa" }).success, false); assert.equal(applySchema.safeParse({ from: "home" }).success, false);
  // Бөтен оқушының белгісімен карточкаға қосылуға болмайды
  await assert.rejects(apply(db, await pupil(), one), is(409));
});

/* ───────────── Менеджердің жұмысы ───────────── */

test("қоңырау күйі мен түсініктеме бөлек қойылады, әр өзгеріс тарихта, қайта жүктегенде сақталады", async () => {
  assert.deepEqual(Object.values(LEAD_STATUS), ["Қоңырау шалынбады", "Қоңырау шалынды"]); assert.deepEqual([...Object.values(VERDICT)].sort(), ["Ойлану үстінде", "Алуы мүмкін", "Алды", "Курсы бар", "Басқа"].sort());
  const me = await pupil(); await apply(db, me, send({ call: CALL.v })); const id = (await mine(me))!.id, now = Date.now(), M = who.menedzher;
  await patchLead(db, M, id, { status: "contacted" }); let row = (await mine(me))!; assert.deepEqual([row.status, row.verdict], ["contacted", null]);
  await patchLead(db, M, id, { verdict: "thinking" }); await patchLead(db, M, id, { note: "Кешке қоңырау күтеді" }); row = (await mine(me))!; assert.deepEqual([row.status, row.verdict, row.note], ["contacted", "thinking", "Кешке қоңырау күтеді"]);
  await assert.rejects(patchLead(db, M, id, { callbackAt: now - 1 }, now), is(400)); await assert.rejects(patchLead(db, M, id, { managerId: me.id }), is(400));
  await patchLead(db, M, id, { callbackAt: now + DAY, managerId: M.id }, now); row = (await mine(me))!; assert.deepEqual([row.callbackAt, row.managerId], [now + DAY, M.id]);
  // Екі белгі қатар басылса, бірі бірін өшірмейді; белгіні алып тастауға болады
  await Promise.all([patchLead(db, M, id, { status: "new" }), patchLead(db, M, id, { verdict: "maybe" })]); row = (await mine(me))!; assert.deepEqual([row.status, row.verdict], ["new", "maybe"]);
  await patchLead(db, M, id, { verdict: null }); assert.equal((await mine(me))!.verdict, null);
  for (const x of [{ status: "enrolled" }, { status: "callback" }, { verdict: "basqa" }, { note: "x".repeat(1001) }]) assert.equal(leadPatch.safeParse(x).success, false, JSON.stringify(x).slice(0, 40));
  const { events: ev } = await leadDetail(db, M, id); for (const k of ["apply", "consent", "callback", "assign", "note", "status", "verdict"]) assert.ok(ev.some((e) => e.kind === k), k); assert.ok(ev.filter((e) => e.kind === "status").every((e) => e.by === "menedzher"));
  assert.ok((await db.select().from(s.adminLogs)).some((x) => x.action === "Лидті өзгерту" && x.userId === M.id));
  for (const x of [who.ustaz, me]) { await assert.rejects(leadList(db, x), is(403)); await assert.rejects(patchLead(db, x, id, { verdict: "bought" }), is(403)); await assert.rejects(callLead(db, x, me.id), is(403)); await assert.rejects(exportLeads(db, x, [id]), is(403)); }
});

test("рұқсатты менеджер береді: «Алды» деген белгі сабақты ашпайды, батырма ашады, екі рет басылса да, бір рет жазылады", async () => {
  const me = await pupil(), M = who.menedzher, id = (await mine(me))!.id, live = () => db.select().from(s.courseAccess).where(eq(s.courseAccess.userId, me.id));
  await patchLead(db, M, id, { verdict: "bought" }); assert.equal((await videoView(db, me, lesson)).locked, true); assert.equal((await mine(me))!.access, null);
  for (const x of [who.ustaz, me]) await assert.rejects(setAccess(db, x, id, true), is(403));
  await assert.rejects(setAccess(db, M, randomUUID(), true), is(404));
  // Екі менеджер қатар басса да, бір рұқсат, бір хабарлама
  await Promise.all([setAccess(db, M, id, true), setAccess(db, who.bas, id, true)]);
  assert.equal((await live()).length, 1); assert.equal((await videoView(db, me, lesson)).youtube, "Satu_Synaq1"); assert.equal((await videoView(db, me, second)).state, "locked", "сабақтар ретімен ашылады");
  assert.equal((await db.select().from(s.notifications).where(eq(s.notifications.userId, me.id))).filter((x) => x.title === "Сабақтарың ашылды").length, 1);
  const row = (await mine(me))!; assert.ok(row.access); assert.equal(row.verdict, "bought", "менеджердің белгісі сақталады"); assert.equal((await studentDetail(db, M, me.id)).row.access, true);
  assert.equal((await courseState(db, me)).invite, false); await assert.rejects(apply(db, me, send()), is(409));
  assert.ok((await exportLeads(db, M, [id])).includes("Ашық"));
  const off = await setAccess(db, M, id, false); assert.equal(off.row.access, null); assert.deepEqual(off.events.filter((e) => e.kind === "access").map((e) => e.detail), ["Жабылды", "Ашылды"]);
  assert.equal((await videoView(db, me, lesson)).locked, true); const [a] = await live(); assert.ok(a.revokedAt); assert.equal(a.revokedBy, M.id);
  const log = (await db.select().from(s.adminLogs)).filter((x) => x.target === me.id).map((x) => x.action); assert.ok(log.includes("Сабақтарға рұқсат беру") && log.includes("Сабақтарға рұқсатты жабу"));
});

test("экспорт: экрандағы жолдар ғана, келісімі жоқ нөмір файлға түспейді", async () => {
  const a = await pupil({ name: "=HYPERLINK(1)" }), b = await pupil(); await saveCall(db, a, { page: "profile" });
  const [ra, rb] = [(await mine(a))!, (await mine(b))!]; await patchLead(db, who.menedzher, ra.id, { status: "contacted", verdict: "maybe" });
  const lines = (await exportLeads(db, who.menedzher, [ra.id, rb.id])).split("\r\n"); assert.equal(lines.length, 3);
  const la = lines.find((l) => l.includes("HYPERLINK"))!; assert.ok(la.includes("'=HYPERLINK(1)"), "кесте формуласы орындалмайды"); assert.ok(la.includes("Қоңырау шалынды") && la.includes("Алуы мүмкін") && la.includes(ra.contact.phone!));
  const [{ phone: pb }] = await db.select({ phone: s.users.phone }).from(s.users).where(eq(s.users.id, b.id)); assert.ok(!lines.join("").replace(/\D/g, "").includes(pb!.slice(1)));
});

/* ───────────── Келісімді қайтару ───────────── */

test("келісім қайтарылса, нөмір, қоңырау және экспорт бірден жабылады, оқушы тізімде қалады", async () => {
  const me = await pupil(), now = Date.now();
  await apply(db, me, send({ call: CALL.v })); const id = (await mine(me))!.id;
  await patchLead(db, who.menedzher, id, { callbackAt: now + DAY }, now);
  const c = await callLead(db, who.menedzher, me.id); assert.match(c.tel, /^tel:\+77\d{9}$/);
  const digits = c.phone; assert.ok((await exportLeads(db, who.menedzher, [id])).includes(digits));
  await withdrawCall(db, me.id, "profile");
  const row = (await mine(me))!; assert.deepEqual([row.contact.phone, row.contact.why, row.callbackAt], [null, "consent", null]);
  await assert.rejects(callLead(db, who.menedzher, me.id), is(409)); await assert.rejects(callLead(db, who.bas, me.id), is(409), "әкімшіге де жабық"); await assert.rejects(patchLead(db, who.menedzher, id, { callbackAt: now + DAY }, now), is(409, "рұқсат жоқ"));
  assert.ok(!(await exportLeads(db, who.menedzher, [id])).includes(digits));
  assert.ok(!JSON.stringify([await leadList(db, who.menedzher), await studentDetail(db, who.menedzher, me.id), await students(db, who.bas)]).includes(digits.slice(-5)));
  // Мақсаты, мәтіні, нұсқасы, берілген және қайтарылған уақыты тіркеледі, қайта берілсе, жаңа жазба
  let k = await db.select().from(s.contactConsents).where(eq(s.contactConsents.userId, me.id)); assert.equal(k.length, 1);
  assert.deepEqual([k[0].purpose, k[0].version, k[0].text, k[0].by, k[0].withdrawnFrom], [CALL.purpose, CALL.v, CALL.text, "self", "profile"]); assert.ok(k[0].withdrawnAt! >= k[0].givenAt);
  await saveCall(db, me, { page: "profile" }); k = await db.select().from(s.contactConsents).where(eq(s.contactConsents.userId, me.id)); assert.equal(k.length, 2); assert.equal((await mine(me))!.contact.phone, digits);
  const log = (await db.select().from(s.adminLogs)).map((x) => x.action); for (const a of ["Қоңырауға келісім берілді", "Қоңырауға келісім қайтарылды", "Қоңырау шалу", "Лидтер экспорты", "Лидтерді қарау"]) assert.ok(log.includes(a), a);
});

test("келісімсіз де өтінім беруге болады; өтінімнің өзі келісім емес", async () => {
  const me = await pupil(); await apply(db, me, send());
  const row = (await mine(me))!; assert.deepEqual([row.contact.phone, row.contact.why], [null, "consent"]); await assert.rejects(callLead(db, who.menedzher, me.id), is(409));
  const no = await pupil({ phone: null }); await apply(db, no, send({ call: CALL.v })); assert.equal((await mine(no))!.contact.why, "none"); await assert.rejects(callLead(db, who.menedzher, no.id), is(409, "расталған нөмірі жоқ"));
});

/* ───────────── Есептер мен рөлдер ───────────── */

test("есептердің рөлі серверде тексеріледі, қарау мен экспорт журналға түседі, файлда телефон жоқ", async () => {
  const me = await pupil({ name: "=HYPERLINK(1)" }); await saveCall(db, me, { page: "profile" });
  for (const x of [who.menedzher, who.ustaz, me]) for (const fn of [() => students(db, x), () => watchReport(db, x, null), () => exportStudents(db, x, null), () => exportWatch(db, x, lesson), () => analytics(db, x, filterSchema.parse({ from: "2026-01-01", to: "2026-12-31" }))]) await assert.rejects(fn(), is(403));
  for (const x of [who.ustaz, me]) { await assert.rejects(certificates(db, x), is(403)); await assert.rejects(exportCerts(db, x, []), is(403)); await assert.rejects(studentDetail(db, x, me.id), is(403)); }
  assert.equal((await studentDetail(db, who.menedzher, me.id)).contact.why, null);
  const [{ phone: p }] = await db.select({ phone: s.users.phone }).from(s.users).where(eq(s.users.id, me.id)), file = await exportStudents(db, who.bas, null);
  assert.ok(!file.replace(/\D/g, "").includes(p!.slice(1))); assert.ok(file.includes("'=HYPERLINK(1)"), "кесте формуласы орындалмайды"); assert.equal((await exportStudents(db, who.bas, [me.id])).split("\r\n").length, 2);
  assert.equal(toCsv(["a"], [['x;"y"']]), '\uFEFFa\r\n"x;""y"""');
  const log = (await db.select().from(s.adminLogs)).map((x) => x.action); for (const a of ["Оқушылар тізімін қарау", "Оқушы карточкасын қарау", "Оқушылар экспорты"]) assert.ok(log.includes(a), a);
  assert.equal((await db.select().from(s.adminLogs)).filter((x) => x.action === "Оқушылар тізімін қарау").length, 1, "бір бөлімді қарау 10 минутта бір рет жазылады");
  assert.ok(!JSON.stringify(await listUsers(db)).includes(p!), "басқа тізімдерде нөмір ашық тұрмайды");
});

test("видеосабақ есебі: әр күй бөлек, бұрынғы дерексіз көру «Дерек жоқ» болып қалады", async () => {
  const at = new Date(), mk = async (x: Partial<typeof s.videoProgress.$inferInsert> | null) => { const u = await pupil(); if (x) await db.insert(s.videoProgress).values({ userId: u.id, videoId: lesson, ...x }); return u; };
  const list = [["none", null, 0], ["opened", { openedAt: at }, 0], ["started", { openedAt: at, startedAt: at, seen: [[0, 10]] }, 10], ["half", { openedAt: at, startedAt: at, halfAt: at, seen: [[0, 60]] }, 60], ["done", { openedAt: at, startedAt: at, halfAt: at, watchedAt: at, done: true, seen: [[0, 95]] }, 95], ["done", { done: true }, null]] as const;
  const us: Me[] = []; for (const [, x] of list) us.push(await mk(x as never));
  const r = await watchReport(db, who.bas, lesson);
  list.forEach(([state, , pct], i) => { const row = r.rows.find((x) => x.userId === us[i].id)!; assert.deepEqual([row.state, row.pct], [state, pct], `${i}: ${WATCH_STATES[state]}`); });
  assert.ok((await exportWatch(db, who.bas, lesson)).includes("Дерек жоқ"));
});

test("аналитика: әр саты алдыңғыдан өткендерден ғана, тікелей келген өтінімдер бөлек, курс алғаны менеджердің белгісінен", async () => {
  const src = { utm_source: "voronka" }, at = new Date(), made: Me[] = [];
  const watch = (u: Me, x: object) => db.insert(s.videoProgress).values({ userId: u.id, videoId: lesson, openedAt: at, startedAt: at, seen: [[0, 20]], ...x });
  const done = { done: true, watchedAt: at, seen: [[0, 95]] as [number, number][] }, quiz = { ...done, firstGot: 2, firstMax: 3 };
  for (let i = 0; i < 7; i++) made.push(await pupil({ source: src, grade: i < 6 ? "10-сынып" : "9-сынып" }));
  const [, b, c, d, e, f] = made;
  await watch(b, {}); await watch(c, done); await watch(d, quiz); await watch(e, quiz); await watch(f, quiz);
  await apply(db, e, send({ from: "tasks" })); await apply(db, f, send({ from: "ubt" })); await apply(db, b, send({ from: "ai" }));
  await patchLead(db, who.menedzher, (await mine(f))!.id, { verdict: "bought" }); await patchLead(db, who.menedzher, (await mine(b))!.id, { verdict: "has" });
  const day = (t: number) => new Date(t + 5 * 3_600_000).toISOString().slice(0, 10), now = Date.now();
  const f0 = (x: Partial<Filters> = {}) => filterSchema.parse({ from: day(now), to: day(now), source: "voronka", ...x });
  const a = await analytics(db, who.bas, f0());
  assert.deepEqual(a.funnel, [{ key: "registered", n: 7 }, { key: "started", n: 5 }, { key: "finished", n: 4 }, { key: "tasks", n: 3 }, { key: "applied", n: 2 }, { key: "enrolled", n: 1 }]);
  assert.deepEqual([a.total, a.applied, a.enrolled], [7, 3, 1], "негізгі екі үлес тіркелгендердің ішінен");
  const of = (k: LeadFrom) => a.from.find((x) => x.key === k)!; assert.deepEqual([of("ai").n, of("ai").direct, of("tasks").direct, of("ubt").n], [1, 1, 0, 1], "AI-дан тікелей келген өтінім бөлек");
  assert.equal((await analytics(db, who.bas, f0({ grade: "9-сынып" }))).total, 1); assert.equal((await analytics(db, who.bas, f0({ lesson: second }))).funnel[1].n, 0); assert.equal((await analytics(db, who.bas, f0({ from: "2026-01-01", to: "2026-01-02" }))).total, 0);
  assert.equal((await analytics(db, who.bas, f0({ manager: who.menedzher.id }))).total, 0);
  const sent = JSON.stringify(a); assert.ok(!/77\d{9}|\+7 7/.test(sent)); assert.ok(!sent.includes("Оқушы "), "аналитикада оқушының аты жоқ"); assert.equal(filterSchema.safeParse({ from: "2026-12-31", to: "2026-01-01" }).success, false);
});
