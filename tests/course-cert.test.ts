import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { before, test } from "node:test";
import fontkit from "@pdf-lib/fontkit";
import { and, eq, like } from "drizzle-orm";
import { PDFDocument } from "pdf-lib";
import { type Face, type Shape, measure } from "@/lib/cert";
import { certPdf } from "@/lib/cert-pdf";
import { COURSE } from "@/lib/course";
import { type CourseCert, SHEET, certPercent, courseCertShapes, longDate } from "@/lib/course-cert";
import type { Task } from "@/lib/olympiad";
import { codeSchema } from "@/server/cert";
import { bestOf, courseCertByCode, courseCertFor, initialsOf, nameCourseCert } from "@/server/course-cert";
import { type Db, connect, schema as s } from "@/server/db";
import { migrateDb } from "@/server/db/migrate";
import { HttpError } from "@/server/http";
import { courseCertRows, courseCertSheet, renameCourseCert } from "@/server/report";
import { type Me, accountSchema, createUser, findUser } from "@/server/users";
import { collectionSchema, collectionView, lessonFor, quizAnswer, quizStart, saveCollection, setProgress } from "@/server/videos";

/* Мұндағы атаулар мен оқушылар — тек тексеруге арналған сынақ деректері. */

const T = Date.UTC(2026, 11, 25, 20);
const links = { site: "https://historica-platform.vercel.app", verify: "https://historica-platform.vercel.app/cert/HST-2026-7BMJ-X55V" };
const base: CourseCert = { code: "HST-2026-7BMJ-X55V", at: T, nick: "Тарихшы 1234", title: "Қазақстан тарихы", lessons: 14, seconds: 24_000, got: 92, max: 100, teacher: "Сынақ Мұғалім" };
const NAMES = ["", "Ә. А.", "Әбдірова Аружан", "Әбдірова Аружан Серікқызы", "Абдрахманова-Жанкелдиева Айгерім-Нұрсұлу Серікболатқызы", "Абдрахманова-Жанкелдиева Айгерім-Нұрсұлу Серікболатқызы Мұхамеджанқызы Гүлнар 😀"];
const TITLES = ["Қазақстан тарихы", "Қазақ хандығының құрылуы және Керей мен Жәнібек хандардың сыртқы, ішкі саясаты мен Әбілқайыр хандығымен күресі: 11-сынып", "Ә".repeat(120)];
type Text = Extract<Shape, { k: "text" }>;
const texts = (x: Shape[]) => x.flatMap((q) => (q.k === "text" ? [q] : []));
const span = (x: Text) => { const w = measure(x.s, x.face, x.size), left = x.align === "l" ? x.x : x.x - w; return { left, right: left + w, top: x.y - x.size * 0.98, bottom: x.y + x.size * 0.24 }; };
const font = (f: string) => readFileSync(`public/fonts/cert/hisi-${f}.ttf`);

const SAYS = "History Alibek авторлық методикалық курсын сәтті аяқтағанын растаймыз!";

test("курс сертификаты: мәтін суретке, шетке және бір-біріне тимейді", () => {
  for (const name of NAMES) for (const title of TITLES) {
    const shapes = courseCertShapes({ ...base, title, teacher: "Абдрахманова-Жанкелдиева Айгерім-Нұрсұлу Серікболатқызы" }, name, links);
    const list = texts(shapes).map((x) => ({ ...x, ...span(x) }));
    for (const x of list) {
      assert.ok(x.s && !/\{|undefined|NaN/.test(x.s), JSON.stringify(x.s));
      assert.ok(x.left >= 60 && x.right <= 649 && x.top > 40 && x.bottom < SHEET.h - 36, `${name}: «${x.s}» ${x.left.toFixed()}..${x.right.toFixed()} @${x.y.toFixed()}`);
    }
    const label = list.find((x) => x.s === "Осы сертификат иесі")!, who = list.filter((x) => x.face === "n"), end = who[who.length - 1];
    assert.ok(who.length === 1 || who.length === 2);
    assert.ok(who.every((x) => x.size >= 20) && who[0].y - who[0].size * 0.72 > label.y);
    const body = list.filter((x) => x.y > end.y && x.y < 560);
    assert.equal(body.map((x) => x.s).join(" "), SAYS);
    assert.ok(body.every((x) => x.y - x.size * 0.72 > end.y + end.size * 0.2 && x.bottom < 560), "мәтін аты-жөні мен QR-ға тимейді");
    assert.equal(new Set(body.map((x) => x.y)).size, 2, "екі жол");
  }
});

test("курс сертификаты: керек жазулар бар, сандық нәтиже жоқ", () => {
  const all = (c: CourseCert, name = "Әбдірова Аружан") => texts(courseCertShapes(c, name, links)).map((x) => x.s).join("|");
  const a = all(base);
  for (const x of ["Сертификат", "Әбдірова Аружан", "History Alibek", "2026 жылғы 26 желтоқсан", "Сынақ Мұғалім", "№ HST-2026-7BMJ-X55V", "historica-platform.vercel.app/cert/HST-2026-7BMJ-X55V", "Мемлекеттік үлгідегі білім туралы құжат емес."]) assert.ok(a.includes(x), x);
  for (const x of ["видеосабақ", "тест нәтижесі", "ұзақтығы", "92%", "сағ"]) assert.ok(!a.includes(x), x);
  assert.ok(!a.includes("Тарихшы 1234"), "аты-жөні болса, бүркеншік ат жазылмайды");
  assert.ok(all(base, "").includes("Тарихшы 1234"));
  assert.ok(!all({ ...base, teacher: "" }).includes("Курс мұғалімі"));
  const sample = courseCertShapes({ ...base, code: "" }, "Оқушының аты-жөні", links);
  assert.ok(texts(sample).some((x) => x.s === "Үлгі") && sample.some((x) => x.k === "qr" && x.value === links.site), "үлгіде жалған нөмір жоқ");
  assert.equal(longDate(Date.UTC(2026, 0, 1, 18, 59)), "2026 жылғы 1 қаңтар");
  assert.equal(certPercent({ got: 919, max: 1000 }), 91);
  assert.equal(initialsOf("Әбдірова  аружан"), "Ә. А.");
});
test("курс сертификаты: PDF көлденең A4, өлшемі экранмен бірдей", async () => {
  const doc0 = await PDFDocument.create();
  doc0.registerFontkit(fontkit);
  for (const f of ["h", "n", "t", "tb"] as Face[]) {
    const x = await doc0.embedFont(font(f));
    for (const str of ["Сертификат", "Әбдірова Аружан", "«Қазақ» ғқңөұүһі ҒҚҢӨҰҮҺІ", "92% № 6 сағ"]) assert.ok(Math.abs(x.widthOfTextAtSize(str, 100) - measure(str, f, 100)) < 0.05, `${f} ${str}`);
  }
  const shapes = courseCertShapes(base, "Әбдірова Аружан", links), art = shapes.find((x) => x.k === "img")!;
  const bytes = await certPdf(shapes, { fonts: { h: font("h"), n: font("n"), t: font("t"), tb: font("tb") }, images: { [art.k === "img" ? art.src : ""]: readFileSync("public/brand/cert-course.jpg") }, logo: readFileSync("public/brand/hisi.png") }, { title: "HiSi · test" }, SHEET);
  const doc = await PDFDocument.load(bytes);
  assert.equal(doc.getPageCount(), 1);
  assert.deepEqual(doc.getPage(0).getSize(), { width: 841.89, height: 595.28 });
  assert.ok(bytes.length < 600_000, String(bytes.length));
});

/* ───────────── Сервер ───────────── */

let db: Db;
const who: Record<string, Me> = {};
const is = (status: number) => (e: unknown) => e instanceof HttpError && e.status === status;
const task: Task = { kind: "quiz", q: "Сынақ сұрағы?", options: ["Дұрыс", "Қате", "Қате 2", "Қате 3"], right: 0, points: 1 };

before(async () => {
  db = await connect("pglite:memory");
  await migrateDb(db, "pglite:memory");
  for (const [login, role] of [["bas", "admin"], ["menedzher", "manager"], ["aru", "student"], ["dana", "student"], ["eski", "student"]] as const) {
    const id = await createUser(db, accountSchema.parse({ login, password: "uzyn-qupiya-soz", nick: login, grade: "11-сынып" }), role);
    who[login] = (await findUser(db, id))!;
    if (role === "student") await db.insert(s.courseAccess).values({ userId: id, courseId: COURSE });
  }
});

async function course(title: string, lessons: { tasks?: Task[]; status?: "draft" | "published"; teacher?: string }[]) {
  const [c] = await db.insert(s.videoCollections).values({ title, status: "published" }).returning({ id: s.videoCollections.id });
  const ids: string[] = [];
  for (const [n, l] of lessons.entries()) {
    const [v] = await db.insert(s.videos).values({ collectionId: c.id, title: `${n + 1}-сынақ сабағы`, duration: 100, mime: "video/youtube", size: 0, file: `Synaq_${n}`, storage: "youtube", status: l.status ?? "published", n, tasks: l.tasks ?? [], teacher: l.teacher ?? "Сынақ Мұғалім" }).returning({ id: s.videos.id });
    ids.push(v.id);
  }
  return { id: c.id, ids };
}
/** Видеоны нақты уақытпен соңына дейін көру. */
async function watch(me: Me, id: string, at: number) {
  await setProgress(db, me, id, { pos: 0 }, at);
  return await setProgress(db, me, id, { pos: 100, played: [[0, 100]] }, at + 120_000);
}
/** Барлық тапсырмаға дұрыс не қате жауап беру. */
async function answer(me: Me, id: string, right: boolean, at: number) {
  const { attempt } = await quizStart(db, me, id);
  const t = attempt!.tasks[0];
  if (!("options" in t)) throw new Error("күтпеген тапсырма");
  const list = t.options as string[], pick = list.findIndex((x) => (x === "Дұрыс") === right);
  return (await quizAnswer(db, me, id, 0, pick, at)).result!;
}
const count = async () => (await db.select({ code: s.courseCerts.code }).from(s.courseCerts)).length;

test("сабақ нәтижесінің жоғарысы алынады", () => {
  assert.deepEqual(bestOf({ got: 1, max: 4 }, { got: 3, max: 4 }), { got: 3, max: 4 });
  assert.deepEqual(bestOf({ got: 4, max: 4 }, { got: 3, max: 4 }), { got: 4, max: 4 });
  assert.deepEqual(bestOf({ got: 2, max: 4 }, null), { got: 2, max: 4 });
  assert.deepEqual(bestOf(null, null), { got: 0, max: 0 });
});

test("сертификат барлық сабақ аяқталғанда бір рет беріледі, мәліметі кейін өзгермейді", async () => {
  const { id, ids } = await course("Сынақ курсы", [{}, { tasks: [task] }, { status: "draft" }]);
  const me = who.aru;
  await assert.rejects(courseCertFor(db, me, id), is(409), "басталмаған курс");
  await watch(me, ids[0], T);
  await assert.rejects(courseCertFor(db, me, id), is(409), "бір сабақ қалды");
  await watch(me, ids[1], T + 600_000);
  assert.equal((await answer(me, ids[1], false, T + 800_000)).passed, false);
  assert.equal((await collectionView(db, me, id)).cert, false);
  await assert.rejects(courseCertFor(db, me, id), is(409), "тапсырмадан өтпеді");
  assert.equal(await count(), 0);

  const r = await answer(me, ids[1], true, T + 900_000);
  assert.deepEqual([r.passed, r.finished], [true, true]);
  assert.equal(await count(), 1, "сұратпай-ақ берілді");
  const note = (await db.select().from(s.notifications).where(eq(s.notifications.userId, me.id))).find((n) => n.title === "Курс аяқталды!")!;
  assert.equal(note.href, `/videos/${id}/certificate`);
  assert.match(note.text, /Сертификатың дайын/);

  const own = await courseCertFor(db, me, id);
  assert.equal(own.state, "name");
  assert.ok(codeSchema.safeParse(own.cert.code).success);
  assert.deepEqual({ ...own.cert, code: "" }, { code: "", at: T + 900_000, nick: "aru", title: "Сынақ курсы", lessons: 2, seconds: 200, got: 1, max: 1, teacher: "Сынақ Мұғалім" });

  // Қайта тапсыру, жаңа сабақ, атауын өзгерту — сертификат сол күйінде
  await answer(me, ids[1], false, T + 1_000_000);
  await db.update(s.videoCollections).set({ title: "Жаңа атау" }).where(eq(s.videoCollections.id, id));
  await db.update(s.videos).set({ status: "published" }).where(eq(s.videos.id, ids[2]));
  const later = await collectionView(db, me, id);
  assert.deepEqual([later.done, later.count, later.cert], [2, 3, true]);
  assert.deepEqual((await courseCertFor(db, me, id)).cert, own.cert);
  assert.equal(await count(), 1);
  // Менеджер рұқсатты жапса, сабақ жабылады, сертификат қалады
  await db.delete(s.courseAccess).where(eq(s.courseAccess.userId, me.id));
  await assert.rejects(lessonFor(db, me, ids[0]), is(403));
  assert.equal((await courseCertFor(db, me, id)).cert.code, own.cert.code);
});

test("аты-жөні бір рет расталады, тексеру бетінде бас әріптері ғана, қатесін менеджер түзетеді", async () => {
  const [{ id, code }] = await db.select({ id: s.courseCerts.collectionId, code: s.courseCerts.code }).from(s.courseCerts).where(eq(s.courseCerts.userId, who.aru.id));
  assert.equal((await courseCertByCode(db, code))!.initials, "");
  await assert.rejects(courseCertSheet(db, who.menedzher, code), is(409), "аты-жөні әлі расталмаған");
  await assert.rejects(nameCourseCert(db, who.dana, id!, "Бөтен Оқушы"), is(409), "басқа оқушы біреудің сертификатын ала алмайды");
  const own = await nameCourseCert(db, who.aru, id!, "Сынақ Аружан");
  assert.deepEqual([own.state, own.name], ["ready", "Сынақ Аружан"]);
  await assert.rejects(nameCourseCert(db, who.aru, id!, "Басқа Есім"), is(409));
  const [u] = await db.select({ full: s.users.fullName }).from(s.users).where(eq(s.users.id, who.aru.id));
  assert.equal(u.full, "Сынақ Аружан");

  const open = (await courseCertByCode(db, code))!;
  assert.equal(open.initials, "С. А.");
  assert.ok(!JSON.stringify(open).includes("Аружан"), "толық аты-жөні ашық бетке шықпайды");
  assert.equal(await courseCertByCode(db, "HST-2026-AAAA-AAAA"), null);

  await assert.rejects(courseCertRows(db, who.aru), is(403));
  await assert.rejects(renameCourseCert(db, who.aru, code, "Сынақ Аружана"), is(403));
  await renameCourseCert(db, who.menedzher, code, "Сынақова Аружан");
  assert.equal((await courseCertSheet(db, who.menedzher, code)).name, "Сынақова Аружан");
  const [row] = await courseCertRows(db, who.menedzher);
  assert.deepEqual([row.code, row.name, row.course, row.lessons, row.contact.phone], [code, "Сынақова Аружан", "Сынақ курсы", 2, null]);
  const logs = await db.select().from(s.adminLogs).where(like(s.adminLogs.action, "Курс сертификат%"));
  assert.ok(logs.some((l) => l.action === "Курс сертификатындағы аты-жөнін түзету" && l.target === code));
  assert.ok(!JSON.stringify(logs).includes("Аружан"), "журналға аты-жөні жазылмайды");
});

test("бұрын аяқтаған оқушыға алғаш сұрағанда беріледі, күні — соңғы сабақ аяқталған күн", async () => {
  const { id, ids } = await course("Ескі курс", [{ tasks: [task], teacher: "Бірінші" }, { teacher: "Екінші" }]);
  const me = who.eski, day = 86_400_000;
  await db.insert(s.videoProgress).values([{ userId: me.id, videoId: ids[0], done: true, completedAt: new Date(T - 3 * day), firstGot: 3, firstMax: 4 }, { userId: me.id, videoId: ids[1], done: true, completedAt: new Date(T - 5 * day) }]);
  assert.equal((await collectionView(db, me, id)).cert, true);
  const [a, b] = await Promise.all([courseCertFor(db, me, id), courseCertFor(db, me, id)]);
  assert.equal(a.cert.code, b.cert.code, "қатар сұрауда да бір сертификат");
  assert.deepEqual([a.cert.at, a.cert.got, a.cert.max, a.cert.teacher], [T - 3 * day, 3, 4, ""]);
  assert.equal((await db.select().from(s.courseCerts).where(and(eq(s.courseCerts.userId, me.id), eq(s.courseCerts.collectionId, id)))).length, 1);
  // Әкімшіге үлгі: базаға жазылмайды
  const n = await count(), sample = await courseCertFor(db, who.bas, id);
  assert.deepEqual([sample.state, sample.cert.code, sample.cert.lessons, await count()], ["sample", "", 2, n]);
  await assert.rejects(nameCourseCert(db, who.bas, id, "Бас Әкімші"), is(409));
  await assert.rejects(courseCertFor(db, me, "қате"), is(404));
  await db.update(s.videoCollections).set({ status: "draft" }).where(eq(s.videoCollections.id, id));
  await assert.rejects(courseCertFor(db, who.dana, id), is(404));
  assert.equal((await courseCertFor(db, me, id)).cert.code, a.cert.code, "курс жасырылса да, берілген сертификат қалады");
});

test("сертификаты өшірулі курс: аяқтағанда берілмейді, курс толып, белгі қосылған соң беріледі", async () => {
  const { id, ids } = await course("Толмаған курс", [{}, { status: "draft" }]);
  const me = who.dana, set = (certs: boolean) => saveCollection(db, who.bas, id, collectionSchema.parse({ title: "Толмаған курс", status: "published", certs }));
  const notes = async () => (await db.select().from(s.notifications).where(eq(s.notifications.userId, me.id))).filter((n) => n.title === "Курс аяқталды!" && n.text.includes("Толмаған курс"));
  const before = await count();
  assert.equal((await collectionView(db, who.bas, (await saveCollection(db, who.bas, null, collectionSchema.parse({ title: "Жаңа курс" }))).id)).certs, true, "бастапқыда қосулы");
  await set(false);
  const { completed } = await watch(me, ids[0], T);
  assert.deepEqual([completed?.finished, completed?.cert], [true, false]);
  assert.equal(await count(), before);
  await assert.rejects(courseCertFor(db, me, id), (e: unknown) => is(409)(e) && (e as Error).message.includes("әзірге берілмейді"));
  const view = await collectionView(db, me, id);
  assert.deepEqual([view.certs, view.cert, view.done], [false, false, 1]);
  let [note] = await notes();
  assert.equal(note.href, `/videos/${id}`);
  assert.ok(!note.text.includes("Сертификат"));
  assert.equal((await courseCertFor(db, who.bas, id)).state, "sample", "әкімші үлгіні бәрібір көреді");

  await db.update(s.videos).set({ status: "published" }).where(eq(s.videos.id, ids[1]));
  await set(true);
  assert.equal((await collectionView(db, me, id)).cert, false, "жаңа сабақ қалды");
  const end = await watch(me, ids[1], T + 600_000);
  assert.deepEqual([end.completed?.finished, end.completed?.cert], [true, true]);
  assert.equal(await count(), before + 1);
  const all = await notes();
  assert.equal(all.length, 2);
  note = all.find((n) => n.href.endsWith("/certificate"))!;
  assert.match(note.text, /Сертификатың дайын/);
  assert.equal((await courseCertFor(db, me, id)).cert.lessons, 2);
  // Кейін өшірілсе де, берілгені қалады
  await set(false);
  assert.equal((await collectionView(db, me, id)).cert, true);
  assert.equal((await courseCertFor(db, me, id)).cert.lessons, 2);
});
