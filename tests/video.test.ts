import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { and, eq, like } from "drizzle-orm";
import { COURSE } from "@/lib/course";
import { type Task, type TaskView } from "@/lib/olympiad";
import {
  CREDIT_MAX, KS_MIME, PlayLog, type QuizAttempt, YT_MIME, addPlayed, addRange, chapterAt, creditAt, fmtLength, fmtTime, lessonXp, lessonXpMax, parseChapters, parseClock, parseKinescope, parseVideoLink, parseYoutube, passed, rangeSum, seenPct,
} from "@/lib/videos";
import { bonusCreateSchema, bonusPath, bonusUploadRule, confirmBonus, createBonus, deleteBonus, editBonus, writeBonusPart } from "@/server/bonus";
import { type Db, connect, schema as s } from "@/server/db";
import { migrateDb } from "@/server/db/migrate";
import { videoMark } from "@/server/device";
import { HttpError } from "@/server/http";
import { bonusBytes, saveLimits } from "@/server/settings";
import { type Me, accountSchema, createUser, findUser } from "@/server/users";
import {
  type KinescopeCheck, type YoutubeCheck, adminVideos, blobUploadRule, bonusFile, collectionView, confirmVideo, createKinescopeVideo, createVideo, createYoutubeVideo, deleteCollection, deleteVideo, editVideo, lessonFor, lessonTasksSchema,
  quizAnswer, quizStart, saveCollection, saveVideoTasks, serveVideo, setEnrolled, setProgress, setVideoCover, videoFor, videoView, videosHome, writeVideoPart, youtubeInfo, kinescopeInfo, kinescopePage,
} from "@/server/videos";

/* Мұндағы атаулар мен «видеолар» — тек тексеруге арналған сынақ деректері. */

const dir = mkdtempSync(join(tmpdir(), "hisi-video-"));
process.env.AI_FILES_DIR = dir;
delete process.env.BLOB_READ_WRITE_TOKEN;
delete process.env.VERCEL;

let db: Db;
const who: Record<string, Me> = {};
const is = (status: number) => (e: unknown) => e instanceof HttpError && e.status === status;
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

/** MP4-ке ұқсайтын сынақ файлы: 4–7 байтта «ftyp». */
function fakeMp4(size: number) {
  const b = new Uint8Array(size);
  b.set([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70], 0);
  for (let i = 8; i < size; i++) b[i] = i % 251;
  return b;
}

before(async () => {
  db = await connect("pglite:memory");
  await migrateDb(db, "pglite:memory");
  for (const [login, role] of [["bas", "admin"], ["ustaz", "teacher"], ["oqushy", "student"], ["ekinshi", "student"]] as const) {
    const id = await createUser(db, accountSchema.parse({ login, password: "uzyn-qupiya-soz", nick: login, grade: "11-сынып" }), role);
    who[login] = (await findUser(db, id))!;
    if (role === "student") await db.insert(s.courseAccess).values({ userId: id, courseId: COURSE });
  }
});

after(() => rmSync(dir, { recursive: true, force: true }));

test("тайм-кодтар мен уақыт пішімі", () => {
  const r = parseChapters("0:00 Кіріспе\n1:05 — Шайқас\n\nқате жол\n0:30 Себептері\n1:05 Қайталанған\n2:70 Қате секунд\n1:02:03 Ұзын", 3725);
  assert.deepEqual(r.chapters, [{ t: 0, title: "Кіріспе" }, { t: 30, title: "Себептері" }, { t: 65, title: "Шайқас" }, { t: 3723, title: "Ұзын" }]);
  assert.deepEqual(r.bad, [4, 7]);
  assert.deepEqual(parseChapters("5:00 Видеодан тыс", 120).bad, [1]);
  assert.equal(fmtTime(95), "1:35");
  assert.equal(fmtTime(3725), "1:02:05");
  assert.equal(fmtLength(130), "2 мин");
  assert.equal(fmtLength(3900), "1 сағ 5 мин");
  assert.equal(chapterAt([{ t: 0, title: "a" }, { t: 30, title: "b" }], 29), 0);
  assert.equal(chapterAt([{ t: 0, title: "a" }, { t: 30, title: "b" }], 30), 1);
  assert.equal(chapterAt([{ t: 10, title: "a" }], 3), -1);
});

let col = "";
let ai = "";
let vid = "";
const SIZE = 7 * 1024 * 1024 + 123;

test("тек әкімші топ пен видео қосады", async () => {
  const data = { title: "Сынақ тобы", description: "Қысқа", info: "Толық", tone: "orange" as const, ai: false, status: "draft" as const, n: 0 };
  await assert.rejects(saveCollection(db, who.oqushy, null, data), is(403));
  await assert.rejects(saveCollection(db, who.ustaz, null, data), is(403));
  col = (await saveCollection(db, who.bas, null, { ...data, cover: PNG })).id;
  ai = (await saveCollection(db, who.bas, null, { ...data, title: "ЖИ сынақ тобы", ai: true, n: 1 })).id;
  await assert.rejects(createVideo(db, who.oqushy, { collectionId: col, title: "Видео", description: "", era: null, chapters: [], status: "draft", duration: 100, portrait: true, mime: "video/mp4", size: SIZE }), is(403));
  const r = await createVideo(db, who.bas, {
    collectionId: col, title: "Бірінші видео", description: "Сипаттама", era: "e3", status: "draft", duration: 100, portrait: true, mime: "video/mp4", size: SIZE,
    chapters: [{ t: 50, title: "Екінші" }, { t: 0, title: "Бірінші" }, { t: 500, title: "Видеодан тыс" }],
  });
  assert.equal(r.storage, "disk");
  assert.equal(r.path, null);
  vid = r.id;
  const [row] = await db.select({ chapters: s.videos.chapters, n: s.videos.n }).from(s.videos).where(eq(s.videos.id, vid));
  assert.deepEqual(row.chapters, [{ t: 0, title: "Бірінші" }, { t: 50, title: "Екінші" }]);
  const logs = await db.select({ action: s.adminLogs.action }).from(s.adminLogs).where(like(s.adminLogs.action, "video.%"));
  assert.deepEqual(logs.map((l) => l.action).sort(), ["video.collection.create", "video.collection.create", "video.create"]);
});

test("файл бөліктеп жүктеледі, тексеріледі, бекітіледі", async () => {
  const file = fakeMp4(SIZE);
  const P = 3 * 1024 * 1024;
  await assert.rejects(writeVideoPart(db, who.oqushy, vid, 0, file.subarray(0, P)), is(403));
  await assert.rejects(writeVideoPart(db, who.bas, vid, 0, new Uint8Array(P).fill(7)), is(415));
  await assert.rejects(writeVideoPart(db, who.bas, vid, 0, new Uint8Array(P + 1)), is(413));
  assert.equal(await writeVideoPart(db, who.bas, vid, 0, file.subarray(0, P)), P);
  assert.equal(await writeVideoPart(db, who.bas, vid, 0, file.subarray(0, P)), P); // басынан қайта басталды
  await assert.rejects(writeVideoPart(db, who.bas, vid, P * 2, file.subarray(P * 2)), is(409));
  assert.equal(await writeVideoPart(db, who.bas, vid, P, file.subarray(P, P * 2)), P * 2);
  assert.equal(await writeVideoPart(db, who.bas, vid, P, file.subarray(P, P * 2)), P * 2); // қайталанған бөлік
  await assert.rejects(confirmVideo(db, who.bas, vid), is(409)); // әлі толық емес
  await assert.rejects(writeVideoPart(db, who.bas, vid, P * 2, fakeMp4(SIZE - P * 2 + 1)), is(400));
  assert.equal(await writeVideoPart(db, who.bas, vid, P * 2, file.subarray(P * 2)), SIZE);
  await confirmVideo(db, who.bas, vid);
  await assert.rejects(writeVideoPart(db, who.bas, vid, 0, file.subarray(0, P)), is(409));
  await assert.rejects(blobUploadRule(db, who.bas, `videos/${vid}.mp4`, vid), is(403)); // бұл видео дискте
});

test("оқушыға тек жарияланған топ пен видео көрінеді, сабақ курстағы оқушыға ғана ашылады", async () => {
  assert.deepEqual((await videosHome(db, who.oqushy)).topics, []);
  assert.equal((await videosHome(db, who.oqushy)).hero, null, "жарияланған сабақ жоқ: бос күй");
  await assert.rejects(collectionView(db, who.oqushy, col), is(404));
  await assert.rejects(setEnrolled(db, who.oqushy, col, true), is(404), "оқушыға көрінбейтін топқа жазылу жоқ");
  await assert.rejects(videoView(db, who.oqushy, vid), is(404));
  await assert.rejects(collectionView(db, who.oqushy, "қате"), is(404));
  // Әкімші жобаны да көреді, сабағы жоқ топ көрсетілмейді
  assert.deepEqual((await videosHome(db, who.bas)).topics.map((t) => t.card.id), [col]);

  await saveCollection(db, who.bas, col, { title: "Сынақ тобы", description: "Қысқа", info: "Толық", tone: "orange", ai: false, status: "published", n: 0 });
  assert.deepEqual((await videosHome(db, who.oqushy)).topics, [], "видеосы жоқ топ көрсетілмейді");
  await assert.rejects(setEnrolled(db, who.oqushy, col, true), is(409), "сабағы жоқ топқа жазылу жоқ");
  await editVideo(db, who.bas, vid, { title: "Бірінші видео", description: "Сипаттама", era: "e3", chapters: [{ t: 10, title: "Жаңа" }], status: "published" });
  // Файлы жүктелмеген видео жарияланса да көрінбейді
  const half = await createVideo(db, who.bas, { collectionId: col, title: "Жартылай", description: "", era: null, chapters: [], status: "published", duration: 60, portrait: false, mime: "video/webm", size: 1000 });

  const home = await videosHome(db, who.oqushy);
  assert.equal(home.topics.length, 1);
  assert.equal(home.topics[0].card.count, 1);
  assert.equal(home.topics[0].card.seconds, 100);
  assert.equal(home.topics[0].card.enrolled, false);
  assert.match(home.topics[0].card.cover ?? "", /^\/api\/videos\/c\/.+\/cover\?v=\d+$/);
  assert.deepEqual([home.hero?.kind, home.hero?.lesson.id, home.mine.length], ["start", vid, 0], "жаңа оқушыға бірден сабақ ұсынылады");
  const cv = await collectionView(db, who.oqushy, col);
  assert.equal(cv.info, "Толық");
  assert.deepEqual(cv.lessons.map((v) => [v.title, v.no, v.state]), [["Бірінші видео", 1, "open"]]);
  await assert.rejects(videoView(db, who.oqushy, half.id), is(404));
  // Тіркелген кез келген оқушыға бірінші сабақ бірден ашық: рұқсат та, жазылу да сұралмайды
  const seen = await videoView(db, who.ekinshi, vid);
  assert.deepEqual([seen.title, seen.locked, !!seen.src], ["Бірінші видео", false, true]); assert.ok(await lessonFor(db, who.ekinshi, vid));

  await setEnrolled(db, who.oqushy, col, true);
  const v = await videoView(db, who.oqushy, vid);
  assert.deepEqual(v.chapters, [{ t: 10, title: "Жаңа" }]);
  assert.equal(v.collection.title, "Сынақ тобы");
  assert.equal(v.collection.enrolled, true);
  assert.equal(v.state, "open");
  assert.match(v.src ?? "", /^\/api\/videos\/v\/.+\/file\?v=\d+$/);
  assert.equal(v.youtube, null);
  await deleteVideo(db, who.bas, half.id);
});

test("видео бөліктеп беріледі (Range)", async () => {
  const v = await videoFor(db, who.oqushy, vid);
  const full = fakeMp4(SIZE);
  const open = await serveVideo(v, new Request("http://x/f", { headers: { Range: "bytes=0-" } }));
  assert.equal(open.status, 206);
  assert.equal(open.headers.get("Content-Range"), `bytes 0-${3 * 1024 * 1024 - 1}/${SIZE}`);
  assert.equal(open.headers.get("Content-Type"), "video/mp4");
  const b1 = new Uint8Array(await open.arrayBuffer());
  assert.equal(b1.length, 3 * 1024 * 1024);
  assert.deepEqual(b1.subarray(0, 16), full.subarray(0, 16));
  const tail = await serveVideo(v, new Request("http://x/f", { headers: { Range: "bytes=-100" } }));
  assert.equal(tail.headers.get("Content-Range"), `bytes ${SIZE - 100}-${SIZE - 1}/${SIZE}`);
  assert.deepEqual(new Uint8Array(await tail.arrayBuffer()), full.subarray(SIZE - 100));
  const bad = await serveVideo(v, new Request("http://x/f", { headers: { Range: `bytes=${SIZE}-` } }));
  assert.equal(bad.status, 416);
  const none = await serveVideo(v, new Request("http://x/f"));
  assert.equal(none.status, 206, "үлкен файл бір жауаппен берілмейді");
});

test("көрілген аралықтар мен XP есебі", () => {
  let r = addRange([], 10, 20);
  r = addRange(r, 30, 40);
  assert.deepEqual(r, [[10, 20], [30, 40]]);
  assert.deepEqual(addRange(r, 15, 32), [[10, 40]]);
  assert.deepEqual(addRange([[0, 5]], 5, 9), [[0, 9]]);
  assert.deepEqual(addRange([[50, 60]], 0, 10), [[0, 10], [50, 60]]);
  assert.equal(rangeSum([[0, 10], [50, 60]]), 20);
  assert.equal(seenPct([[0, 45]], 50), 90);
  // Сервер: хабарланған аралық өткен нақты уақыттан аспайды
  assert.equal(creditAt(0, 10_000), 21);
  assert.equal(creditAt(0, 3_600_000), CREDIT_MAX, "бетті бір сағат ашық қалдыру пайызды өсірмейді");
  assert.deepEqual(addPlayed([], [[0, 10]], 21, 100), { seen: [[0, 10]], left: 11, used: 10 });
  assert.deepEqual(addPlayed([], [[0, 100]], 21, 100).seen, [[0, 21]], "«бәрін көрдім» деген жалған хабар қормен шектеледі");
  assert.deepEqual(addPlayed([[0, 10]], [[0, 10]], 21, 100), { seen: [[0, 10]], left: 11, used: 10 }, "қайталау пайызды екінші рет өсірмейді");
  assert.deepEqual(addPlayed([], [[90, 500], [-5, 3]], 90, 100).seen, [[0, 3], [90, 100]]);
  // Браузер: секіру, кідіріс пен жасырын қойынды жаңа аралық бастайды
  const log = new PlayLog();
  log.tick(0, 0); log.tick(1, 1000); log.tick(2, 2000);
  log.tick(80, 3000); log.tick(81, 4000);
  log.cut(); log.tick(90, 60_000); log.tick(91, 61_000);
  log.tick(91, 90_000); // тұрып қалды
  assert.deepEqual(log.take(), [[0, 2], [80, 81], [90, 91]]);
  assert.deepEqual(log.take(), []);
  log.put([[0, 2]]); log.put([[1, 3]]);
  assert.equal(log.seconds, 3, "жіберілмей қалған аралық қайтады, қиылысқаны бір рет саналады");
  assert.equal(lessonXp(0, 0), 20);
  assert.equal(lessonXp(2, 3), 40);
  assert.equal(lessonXp(3, 3), 50);
  assert.equal(lessonXpMax(0), 20);
  assert.equal(lessonXpMax(4), 50);
  assert.equal(passed(7, 10), true);
  assert.equal(passed(6, 10), false);
  assert.equal(passed(0, 0), true);
});

/** Сабақты 10 секунд сайын соңына дейін «көру» (ойнатқыш осылай хабарлайды). completed — жол бойы сабақ аяқталған сәттің нәтижесі (90%-да). */
async function watch(me: Me, id: string, from: number, to: number, t0: number) {
  let p = await setProgress(db, me, id, { pos: from }, t0);
  let completed = p.completed;
  for (let at = from, t = t0; at < to;) { const till = Math.min(to, at + 10); t += 10_000; p = await setProgress(db, me, id, { pos: till, played: [[at, till]] }, t); completed ??= p.completed; at = till; }
  return { ...p, completed };
}
const xpOf = async (me: Me) => (await db.select({ xp: s.profiles.xp }).from(s.profiles).where(eq(s.profiles.userId, me.id)))[0].xp;
const pick = <K extends TaskView["kind"]>(a: QuizAttempt, k: K) => a.tasks.find((t) => t.kind === k) as Extract<TaskView, { kind: K }>;
const ORDER = ["Бір", "Екі", "Үш", "Төрт"];

test("курс: жазылу, сабақтар ретімен ашылады, сұрақтар, XP бір рет", async () => {
  const ok: YoutubeCheck = async () => ({ title: "Сынақ", author: "Сынақ арна", portrait: false });
  const c = (await saveCollection(db, who.bas, null, { title: "Курс сынағы", description: "Қысқа", info: "Толық ақпарат", tone: "teal", ai: false, status: "published", n: 5 })).id;
  const mk = async (i: number) => (await createYoutubeVideo(db, who.bas, { collectionId: c, title: `${i}-сабақ`, description: "", era: null, status: "published", duration: 100, portrait: false, chapters: [], url: `https://youtu.be/Kurs_Synaq${i}`, n: i }, ok)).id;
  const l1 = await mk(1), l2 = await mk(2), l3 = await mk(3);
  const tasks = lessonTasksSchema.parse([
    { kind: "quiz", points: 1, q: "Сынақ сұрағы?", options: ["Дұрыс", "Қате бір", "Қате екі", "Қате үш"], right: 0 },
    { kind: "order", points: 2, q: "Ретімен қой.", items: ORDER },
  ]) as Task[];
  await assert.rejects(saveVideoTasks(db, who.ustaz, l1, tasks), is(403));
  await saveVideoTasks(db, who.bas, l1, tasks);
  await saveVideoTasks(db, who.bas, l3, [tasks[0]]);
  assert.equal(lessonTasksSchema.safeParse(Array(21).fill(tasks[0])).success, false, "бір сабаққа 20 сұрақтан аспайды");
  const me = who.ekinshi;
  const xp0 = await xpOf(me);

  // Курсқа жазылу да, рұқсат та керек емес: 1-сабақ бірден ашық, қалғаны ретімен
  let cv = await collectionView(db, me, c);
  assert.deepEqual(cv.lessons.map((l) => l.state), ["open", "locked", "locked"]);
  assert.deepEqual([cv.count, cv.tasks, cv.xpMax, cv.enrolled], [3, 3, 50 + 20 + 50, false]);
  assert.equal(cv.cover, null, "мұқабасы жоқ топ, сабақтарында да мұқаба жоқ");
  assert.deepEqual((await videosHome(db, me)).mine, []);

  // Жазылу
  cv = await setEnrolled(db, me, c, true);
  await setEnrolled(db, me, c, true); // қайта басу қате емес
  assert.equal(cv.enrolled, true);
  assert.deepEqual(cv.lessons.map((l) => l.state), ["open", "locked", "locked"]);
  assert.deepEqual(cv.next, { id: l1, title: "1-сабақ", no: 1, goal: "" });
  const l2shut = await videoView(db, me, l2);
  assert.deepEqual([l2shut.locked, l2shut.youtube, l2shut.quiz.attempt], [true, null, null], "2-сабақ әзірге жабық");
  await assert.rejects(setProgress(db, me, l2, { pos: 5 }), is(403));
  await assert.rejects(quizStart(db, me, l1), is(409), "видео көрілмей сұрақ ашылмайды");
  assert.deepEqual((await collectionView(db, who.oqushy, c)).lessons.map((l) => l.state), ["open", "locked", "locked"], "басқа оқушыға бөлек");

  // Көру: алға секірген бөлік саналмайды
  const T = 1_900_000_000_000;
  await setProgress(db, me, l1, { pos: 0 }, T);
  let p = await setProgress(db, me, l1, { pos: 10, played: [[0, 10]] }, T + 10_000);
  assert.deepEqual([p.pos, p.seen, p.watched], [10, 10, false]);
  p = await setProgress(db, me, l1, { pos: 95 }, T + 11_000);
  assert.deepEqual([p.pos, p.seen, p.watched], [95, 10, false], "соңына секірді");
  assert.equal((await videoView(db, me, l2)).locked, true, "соңына секіріп, келесі сабақты ашуға болмайды");
  p = await setProgress(db, me, l1, { pos: 100, played: [[10, 100]] }, T + 16_000);
  assert.ok(p.seen < 40 && !p.watched, "браузер «бәрін ойнаттым» десе де, сервер өткен уақытпен шектейді");
  assert.deepEqual([(await videosHome(db, me)).hero?.kind, (await videosHome(db, me)).hero?.lesson.id], ["resume", l1], "аяқталмаған сабақ бірінші тұрады");
  p = await watch(me, l1, 10, 100, T + 20_000);
  assert.deepEqual([p.seen, p.watched, p.completed], [100, true, null], "сұрағы бар сабақ видеомен ғана аяқталмайды");
  assert.equal((await setProgress(db, me, l1, { pos: 3 }, T + 200_000)).watched, true, "қайта көрсе де «көрілді» қалады");

  // 1-тапсыру: тест қате, хронология дұрыс → 2/3 = 67% < 70%
  let v = await videoView(db, me, l1);
  assert.deepEqual([v.watched, v.quiz.count, v.quiz.attempt], [true, 2, null]);
  // Видео соңына дейін көрілді: тапсырмасы қалса да, 2-сабақ ашылады, 3-сабақ әлі жабық
  assert.deepEqual((await collectionView(db, me, c)).lessons.map((l) => l.state), ["open", "open", "locked"]);
  assert.deepEqual([(await videoView(db, me, l2)).locked, (await videoView(db, me, l3)).youtube], [false, null]); await assert.rejects(lessonFor(db, me, l3), is(403), "3-сабақтың видеосы берілмейді");
  let q = await quizStart(db, me, l1);
  assert.ok(!JSON.stringify(q.attempt).includes("right"), "дұрыс жауап алдын ала жіберілмейді");
  assert.deepEqual((await quizStart(db, me, l1)).attempt?.tasks, q.attempt?.tasks, "басталған тапсыру жалғасады");
  let quiz = pick(q.attempt!, "quiz");
  const good = (t: typeof quiz) => t.options.indexOf("Дұрыс");
  let r = await quizAnswer(db, me, l1, quiz.n, (good(quiz) + 1) % 4);
  assert.deepEqual(r.mark, { got: 0, max: 1, key: good(quiz) });
  assert.equal(r.result, null);
  await assert.rejects(quizAnswer(db, me, l1, quiz.n, good(quiz)), is(409), "жауап өзгертілмейді");
  await assert.rejects(quizAnswer(db, me, l1, 7, 0), is(400));
  v = await videoView(db, me, l1);
  assert.equal(v.quiz.attempt?.marks[quiz.n]?.got, 0, "жауап берілген сұрақтың белгісі сақталады");
  let order = pick(q.attempt!, "order");
  r = await quizAnswer(db, me, l1, order.n, ORDER.map((x) => order.items.indexOf(x)));
  assert.equal(r.mark.got, 2);
  assert.deepEqual([r.result?.got, r.result?.max, r.result?.passed, r.result?.xp, r.result?.first], [2, 3, false, 0, true]);
  assert.equal(await xpOf(me), xp0, "өтпесе XP жоқ");
  assert.deepEqual((await collectionView(db, me, c)).lessons.map((l) => l.state), ["open", "open", "locked"], "тапсырмадан өтпесе де, келесі видео ашық қалады");

  // 2-тапсыру: бәрі дұрыс → өтті; XP бірінші тапсыруға қарай: 20 + 30·2/3 = 40
  q = await quizStart(db, me, l1);
  assert.deepEqual(q.attempt?.answers, {}, "жаңа тапсыру");
  quiz = pick(q.attempt!, "quiz");
  order = pick(q.attempt!, "order");
  await quizAnswer(db, me, l1, quiz.n, good(quiz));
  r = await quizAnswer(db, me, l1, order.n, ORDER.map((x) => order.items.indexOf(x)));
  assert.deepEqual([r.result?.percent, r.result?.passed, r.result?.xp, r.result?.first, r.result?.next?.id, r.result?.finished], [100, true, 40, false, l2, false]);
  assert.equal(await xpOf(me), xp0 + 40);
  cv = await collectionView(db, me, c);
  assert.deepEqual(cv.lessons.map((l) => l.state), ["done", "open", "locked"]);
  assert.deepEqual([cv.done, cv.xp], [1, 40]);
  // Карточкадағы үш сабақ: келесі сабақтың алдыңғысынан басталады; дәуірі белгісіз сабақтарда — null
  const card = (await videosHome(db, me)).topics.map((x) => x.card).find((x) => x.id === c)!;
  assert.deepEqual(card.peek.map((l) => [l.no, l.state]), [[1, "done"], [2, "open"], [3, "locked"]]);
  assert.equal(card.era, null);
  v = await videoView(db, me, l1);
  assert.deepEqual([v.done, v.xp, v.quiz.tries, v.quiz.attempt?.result?.passed], [true, 40, 2, true]);

  // Қайта тапсыру: XP қосылмайды
  q = await quizStart(db, me, l1);
  quiz = pick(q.attempt!, "quiz");
  order = pick(q.attempt!, "order");
  await quizAnswer(db, me, l1, quiz.n, good(quiz));
  r = await quizAnswer(db, me, l1, order.n, ORDER.map((x) => order.items.indexOf(x)));
  assert.deepEqual([r.result?.passed, r.result?.xp], [true, 0]);
  assert.equal(await xpOf(me), xp0 + 40);

  // 2-сабақ: сұрағы жоқ, видеоны көрсе аяқталады (+20 XP)
  await assert.rejects(quizStart(db, me, l2), is(409));
  p = await watch(me, l2, 0, 100, T + 400_000);
  assert.deepEqual([p.completed?.xp, p.completed?.next?.id, p.completed?.finished], [20, l3, false]);
  assert.equal((await watch(me, l2, 0, 100, T + 600_000)).completed, null, "XP екінші рет берілмейді");

  // 3-сабақ: соңғысы → топ аяқталды, хабарлама
  await watch(me, l3, 0, 100, T + 800_000);
  q = await quizStart(db, me, l3);
  quiz = pick(q.attempt!, "quiz");
  r = await quizAnswer(db, me, l3, quiz.n, good(quiz));
  assert.deepEqual([r.result?.xp, r.result?.next, r.result?.finished], [50, null, true]);
  assert.equal(await xpOf(me), xp0 + 110);
  const [en] = await db.select({ doneAt: s.videoEnrollments.doneAt }).from(s.videoEnrollments).where(and(eq(s.videoEnrollments.userId, me.id), eq(s.videoEnrollments.collectionId, c)));
  assert.ok(en.doneAt instanceof Date);
  const notes = await db.select({ title: s.notifications.title, text: s.notifications.text }).from(s.notifications).where(eq(s.notifications.userId, me.id));
  assert.equal(notes.filter((n) => n.title === "Курс аяқталды!").length, 1);
  assert.match(notes.find((n) => n.title === "Курс аяқталды!")!.text, /110/);
  const xs = await db.select({ amount: s.xpTransactions.amount, reason: s.xpTransactions.reason }).from(s.xpTransactions).where(and(eq(s.xpTransactions.userId, me.id), like(s.xpTransactions.reason, "Видеосабақ:%")));
  assert.deepEqual(xs.map((x) => x.amount).sort((a, b) => a - b), [20, 40, 50]);
  const mine = await videosHome(db, me);
  const full = mine.topics.map((x) => x.card).find((x) => x.id === c)!;
  assert.deepEqual([mine.done, mine.xp, mine.mine.map((l) => l.id), full.next], [3, 110, [l3, l2, l1], null]);
  assert.deepEqual([mine.hero?.kind, mine.hero?.lesson.id], ["next", vid], "топты бітірді: келесі қолжетімді сабақ ұсынылады");
  assert.deepEqual(full.peek.map((l) => l.no), [1, 2, 3], "аяқталған курста — алғашқы үшеуі");
  // Дәуір: сабақтарда ең жиі кездесетіні, тең болса — ертерегі
  await editVideo(db, who.bas, l2, { title: "2-сабақ", description: "", era: "e4", chapters: [], status: "published" });
  await editVideo(db, who.bas, l3, { title: "3-сабақ", description: "", era: "e3", chapters: [], status: "published" });
  assert.equal((await collectionView(db, me, c)).era, "e3");
  await editVideo(db, who.bas, l1, { title: "1-сабақ", description: "", era: "e4", chapters: [], status: "published" });
  assert.equal((await collectionView(db, me, c)).era, "e4");
  await editVideo(db, who.bas, l1, { title: "1-сабақ", description: "", era: null, chapters: [], status: "published" });
  await editVideo(db, who.bas, l2, { title: "2-сабақ", description: "", era: null, chapters: [], status: "published" });
  await editVideo(db, who.bas, l3, { title: "3-сабақ", description: "", era: null, chapters: [], status: "published" });

  // Әкімші сұрақтарды өзгертсе: ескі тапсыру жарамсыз, өткен сабақ сақталады
  await saveVideoTasks(db, who.bas, l1, [tasks[0]]);
  v = await videoView(db, me, l1);
  assert.deepEqual([v.done, v.quiz.count, v.quiz.attempt], [true, 1, null]);

  // Жазылудан шықса да, өткен сабақтары мен XP-і сақталады
  cv = await setEnrolled(db, me, c, false);
  assert.deepEqual([cv.enrolled, cv.done, cv.xp], [false, 3, 110]);
  cv = await setEnrolled(db, me, c, true);
  assert.deepEqual(cv.lessons.map((l) => l.state), ["done", "done", "done"]);

  // Әкімші жазылмай қарайды: бәрі ашық, ештеңе сақталмайды
  const av = await videoView(db, who.bas, l3);
  assert.deepEqual([av.preview, av.lessons.map((l) => l.state).join()], [true, "open,open,open"]);
  assert.deepEqual(await setProgress(db, who.bas, l3, { pos: 50 }), { pos: 50, seen: 0, watched: false, completed: null });
  await assert.rejects(quizStart(db, who.bas, l3), is(403));
  assert.equal((await db.select().from(s.videoProgress).where(eq(s.videoProgress.userId, who.bas.id))).length, 0);
  const adm = (await adminVideos(db, who.bas)).collections.find((x) => x.id === c)!;
  assert.deepEqual([adm.enrolled, adm.videos.map((x) => x.quiz.length).join()], [1, "1,0,1"]);
  const logs = await db.select({ action: s.adminLogs.action }).from(s.adminLogs).where(eq(s.adminLogs.action, "video.tasks"));
  assert.equal(logs.length, 3);

  for (const id of [l1, l2, l3]) await deleteVideo(db, who.bas, id);
  await deleteCollection(db, who.bas, c);
  assert.equal((await db.select().from(s.videoEnrollments).where(eq(s.videoEnrollments.collectionId, c))).length, 0);
});

test("видео астындағы бонус PDF: жүктеу, рұқсат, сабақтан кейін ашылу, өшіру", async () => {
  const ok: YoutubeCheck = async () => ({ title: "Сынақ", author: "Сынақ арна", portrait: false });
  const c = (await saveCollection(db, who.bas, null, { title: "Бонус сынағы", description: "", info: "", tone: "blue", ai: false, status: "published", n: 7 })).id;
  const mk = async (i: number) => (await createYoutubeVideo(db, who.bas, { collectionId: c, title: `${i}-сабақ`, description: "", era: null, status: "published", duration: 100, portrait: false, chapters: [], url: `https://youtu.be/Bonus_Synq${i}`, n: i }, ok)).id;
  const l1 = await mk(1), l2 = await mk(2);
  await saveVideoTasks(db, who.bas, l1, lessonTasksSchema.parse([
    { kind: "truth", points: 1, q: "Сынақ", right: true }, { kind: "truth", points: 1, q: "Сынақ екі", right: true }, { kind: "point", points: 1, q: "Қайда?", name: "Сынақ", lon: 70, lat: 45, km: 50 },
  ]) as Task[]);
  const SIZE = 4 * 1024 * 1024 + 77;
  const pdf = new Uint8Array(SIZE).fill(65);
  pdf.set(new TextEncoder().encode("%PDF-1.7"), 0);
  const add = async (video: string, title: string, reward: boolean, bytes = pdf) => {
    const b = await createBonus(db, who.bas, { videoId: video, title, reward, size: bytes.length });
    for (let at = 0; at < bytes.length; at += 3 * 1024 * 1024) await writeBonusPart(db, who.bas, b.id, at, bytes.subarray(at, at + 3 * 1024 * 1024));
    await confirmBonus(db, who.bas, b.id);
    return b.id;
  };

  await assert.rejects(createBonus(db, who.ustaz, { videoId: l1, title: "Конспект", reward: false, size: 200 }), is(403), "тек әкімші");
  // Шек: бұрынғы 10 МБ + 20 МБ = 30 МБ. Дәл шегі өтеді, 1 байт артығы өтпейді, әкімші бір баптаумен өзгертеді
  const MB = 1024 * 1024;
  assert.equal(await bonusBytes(db), 30 * MB);
  await assert.rejects(createBonus(db, who.bas, { videoId: l1, title: "Үлкен", reward: false, size: 30 * MB + 1 }), is(413));
  assert.ok((await createBonus(db, who.bas, { videoId: l1, title: "Дәл шегі", reward: false, size: 30 * MB })).id);
  await assert.rejects(saveLimits(db, who.ustaz, { bonusMb: 90 }), is(403));
  await saveLimits(db, who.bas, { bonusMb: 20 });
  await assert.rejects(createBonus(db, who.bas, { videoId: l1, title: "Үлкен", reward: false, size: 20 * MB + 1 }), is(413));
  await saveLimits(db, who.bas, { bonusMb: 30 });
  assert.equal(await bonusBytes(db), 30 * MB, "мән қайта қосылмайды");
  // PDF емес файл мен жартылай жүктелген файл өтпейді
  const bad = await createBonus(db, who.bas, { videoId: l1, title: "Сурет", reward: false, size: 200 });
  await assert.rejects(writeBonusPart(db, who.bas, bad.id, 0, new Uint8Array(200)), is(415));
  await assert.rejects(confirmBonus(db, who.bas, bad.id), is(409));
  await assert.rejects(bonusUploadRule(db, who.bas, bonusPath(bad.id), bad.id), is(403), "дискілік файлға Blob рұқсаты берілмейді");
  const open = await add(l1, "Конспект: 1-бөлім", false);
  const gift = await add(l1, "Жауаптар кестесі", true);
  const next = await add(l2, "2-сабақтың конспектісі", false);
  assert.deepEqual((await db.select({ id: s.videoBonuses.id }).from(s.videoBonuses).where(eq(s.videoBonuses.videoId, l1))).map((x) => x.id).sort(), [open, gift].sort(), "бітпеген жүктеу тазаланады");

  const me = who.oqushy;
  const get = (id: string, h: Record<string, string> = {}, save = false) => bonusFile(db, me, id, new Request("http://x/b", { headers: h }), save);
  await assert.rejects(get(next), is(403), "алдыңғы видео көрілмейінше келесі сабақтың файлы тікелей сілтемемен де берілмейді");
  const cv = await setEnrolled(db, me, c, true);
  assert.deepEqual([cv.bonus, cv.lessons.map((l) => l.bonus), cv.lessons[0].games, cv.games], [3, [2, 1], ["truth", "point"], ["truth", "point"]]);
  let v = await videoView(db, me, l1);
  assert.deepEqual(v.bonuses, [
    { id: open, title: "Конспект: 1-бөлім", kind: "pdf", size: SIZE, reward: false, url: `/api/videos/bonus/${open}` },
    { id: gift, title: "Жауаптар кестесі", kind: "pdf", size: SIZE, reward: true, url: null },
  ]);
  const r = await get(open, { range: "bytes=0-7" }, true);
  assert.equal(r.status, 206);
  assert.equal(r.headers.get("content-type"), "application/pdf");
  assert.match(r.headers.get("content-disposition") ?? "", /^attachment; filename="hisi-bonus\.pdf"; filename\*=UTF-8''/);
  assert.equal(await r.text(), "%PDF-1.7");
  assert.equal((await (await get(open)).arrayBuffer()).byteLength, SIZE);
  await assert.rejects(get(gift), is(403), "сабақ аяқталмайынша жабық");
  await assert.rejects(get(next), is(403), "келесі сабақ әлі жабық");
  await assert.rejects(get("00000000-0000-4000-8000-000000000000"), is(404));

  // Сабақты аяқтау: видео + жаңа ойындар (картадағы нүкте де)
  await watch(me, l1, 0, 100, 1_950_000_000_000);
  const a = (await quizStart(db, me, l1)).attempt!;
  let last: Awaited<ReturnType<typeof quizAnswer>> | null = null;
  for (const t of a.tasks) last = await quizAnswer(db, me, l1, t.n, t.kind === "point" ? { lon: 70.2, lat: 45.1 } : 0);
  assert.equal(last?.result?.passed, true);
  v = await videoView(db, me, l1);
  assert.equal(v.bonuses[1].url, `/api/videos/bonus/${gift}`);
  assert.equal((await get(gift)).status, 200);
  assert.equal((await get(next)).status, 200, "2-сабақ ашылды");

  await editBonus(db, who.bas, next, { title: "Жаңа атау", reward: true });
  await assert.rejects(get(next), is(403));
  for (let i = 0; i < 3; i++) await add(l1, `Қосымша ${i}`, false, pdf.subarray(0, 300));
  await assert.rejects(createBonus(db, who.bas, { videoId: l1, title: "Алтыншы", reward: false, size: 300 }), is(409), "бір сабаққа бес файл");
  await deleteBonus(db, who.bas, open);
  assert.equal(existsSync(join(dir, `${open}.pdf`)), false, "файл дискіден де өшті");
  await deleteVideo(db, who.bas, l1);
  assert.equal(existsSync(join(dir, `${gift}.pdf`)), false, "видео өшсе, бонустары да өшеді");
  await deleteVideo(db, who.bas, l2);
  await deleteCollection(db, who.bas, c);
  const logs = await db.select({ action: s.adminLogs.action }).from(s.adminLogs).where(like(s.adminLogs.action, "video.bonus.%"));
  for (const x of ["create", "edit", "delete"]) assert.ok(logs.some((l) => l.action === `video.bonus.${x}`), x);
});

/** Файлдарының аты ғана бар ZIP: сервер архивтің басы мен соңындағы тізімді қарайды. */
function zipOf(names: string[], pad = 0): Uint8Array {
  const e = (x: string) => Buffer.from(x, "latin1");
  return new Uint8Array(Buffer.concat([e("PK\x03\x04"), Buffer.alloc(200 + pad, 65), ...names.map((n) => e(`PK\x01\x02${"\0".repeat(42)}${n}`)), e(`PK\x05\x06${"\0".repeat(18)}`)]));
}

test("видео астындағы бонус PPTX: тек нағыз презентация өтеді, оқушыға жүктеледі", async () => {
  const ok: YoutubeCheck = async () => ({ title: "Сынақ", author: "Сынақ арна", portrait: false });
  const c = (await saveCollection(db, who.bas, null, { title: "PPTX сынағы", description: "", info: "", tone: "blue", ai: false, status: "published", n: 8 })).id;
  const l = (await createYoutubeVideo(db, who.bas, { collectionId: c, title: "1-сабақ", description: "", era: null, status: "published", duration: 100, portrait: false, chapters: [], url: "https://youtu.be/Bonus_Pptx1", n: 1 }, ok)).id;
  const PART = 3 * 1024 * 1024;
  const add = async (title: string, bytes: Uint8Array, kind: "pdf" | "pptx" = "pptx") => {
    const b = await createBonus(db, who.bas, { videoId: l, title, reward: false, kind, size: bytes.length });
    assert.equal(b.path, `bonus/${b.id}.${kind}`);
    for (let at = 0; at < bytes.length; at += PART) await writeBonusPart(db, who.bas, b.id, at, bytes.subarray(at, at + PART));
    await confirmBonus(db, who.bas, b.id, kind);
    return b.id;
  };
  const deck = zipOf(["[Content_Types].xml", "ppt/presentation.xml", "ppt/slides/slide1.xml"], 4 * 1024 * 1024);

  await assert.rejects(add("Word құжаты", zipOf(["[Content_Types].xml", "word/document.xml"])), is(415), "Word файлы презентация емес");
  await assert.rejects(add("Макрос", zipOf(["ppt/presentation.xml", "ppt/vbaProject.bin"])), is(415), "макросы бар файл өтпейді");
  await assert.rejects(add("PDF деп берілген PPTX", deck, "pdf"), is(415), "түрі мазмұнына сай болуы керек");
  assert.equal((await db.select({ id: s.videoBonuses.id }).from(s.videoBonuses).where(eq(s.videoBonuses.videoId, l))).length, 0, "өтпеген файлдың жазбасы қалмайды");
  assert.equal(bonusCreateSchema.safeParse({ videoId: l, title: "Ескі", reward: false, kind: "ppt", size: 500 }).success, false);

  const id = await add("Қасым хан: слайдтар", deck);
  const me = who.oqushy;
  await setEnrolled(db, me, c, true);
  assert.deepEqual((await videoView(db, me, l)).bonuses, [{ id, title: "Қасым хан: слайдтар", kind: "pptx", size: deck.length, reward: false, url: `/api/videos/bonus/${id}` }]);
  for (const save of [true, false]) {
    const r = await bonusFile(db, me, id, new Request("http://x/b"), save);
    assert.equal(r.headers.get("content-type"), "application/vnd.openxmlformats-officedocument.presentationml.presentation");
    assert.equal(r.headers.get("content-disposition"), `attachment; filename="hisi-bonus.pptx"; filename*=UTF-8''${encodeURIComponent("Қасым хан  слайдтар.pptx")}`);
    assert.deepEqual(new Uint8Array(await r.arrayBuffer()), deck, "файл өзгеріссіз беріледі");
  }
  await deleteVideo(db, who.bas, l);
  assert.equal(existsSync(join(dir, `${id}.pdf`)), false, "видео өшсе, презентация да өшеді");
  await deleteCollection(db, who.bas, c);
});

test("Blob-қа жүктеу рұқсаты: тек өз жолы мен өз түрі", async () => {
  const ok: YoutubeCheck = async () => ({ title: "Сынақ", author: "Сынақ арна", portrait: false });
  const c = (await saveCollection(db, who.bas, null, { title: "Blob сынағы", description: "", info: "", tone: "blue", ai: false, status: "draft", n: 9 })).id;
  const l = (await createYoutubeVideo(db, who.bas, { collectionId: c, title: "1-сабақ", description: "", era: null, status: "draft", duration: 100, portrait: false, chapters: [], url: "https://youtu.be/Bonus_Blob1", n: 1 }, ok)).id;
  const [b] = await db.insert(s.videoBonuses).values({ videoId: l, title: "Слайд", size: 5000, storage: "blob" }).returning({ id: s.videoBonuses.id });
  const pptx = await bonusUploadRule(db, who.bas, bonusPath(b.id, "pptx"), b.id);
  assert.deepEqual([pptx.allowedContentTypes, pptx.maximumSizeInBytes], [["application/vnd.openxmlformats-officedocument.presentationml.presentation"], 5000]);
  assert.deepEqual((await bonusUploadRule(db, who.bas, bonusPath(b.id), b.id)).allowedContentTypes, ["application/pdf"]);
  await assert.rejects(bonusUploadRule(db, who.bas, `bonus/${b.id}.exe`, b.id), is(403));
  await assert.rejects(bonusUploadRule(db, who.ustaz, bonusPath(b.id, "pptx"), b.id), is(403), "тек әкімші");
  await db.delete(s.videoBonuses).where(eq(s.videoBonuses.id, b.id));
  await deleteVideo(db, who.bas, l);
  await deleteCollection(db, who.bas, c);
});

test("басқару: мұқаба, ауыстыру, өшіру", async () => {
  await setVideoCover(db, who.bas, vid, PNG);
  await editVideo(db, who.bas, vid, { title: "Бірінші видео", description: "", era: null, chapters: [], status: "published", collectionId: ai });
  const adm = await adminVideos(db, who.bas);
  assert.equal(adm.storage, "disk");
  const aiCol = adm.collections.find((c) => c.id === ai)!;
  assert.equal(aiCol.ai, true);
  assert.equal(aiCol.videos[0].hasFile, true);
  assert.deepEqual(aiCol.videos[0].quiz, []);
  assert.match(aiCol.videos[0].cover ?? "", /^\/api\/videos\/v\//);
  // Топтың өз мұқабасы жоқ: 1-сабақтың мұқабасы алынады (бір сурет, коллаж жоқ)
  const card = (await videosHome(db, who.bas)).topics.map((t) => t.card).find((c) => c.id === ai)!;
  assert.match(card.cover ?? "", /^\/api\/videos\/v\/.+\/cover\?v=\d+$/);
  await assert.rejects(adminVideos(db, who.ustaz), is(403));

  await assert.rejects(deleteCollection(db, who.bas, ai), is(409));
  await deleteVideo(db, who.bas, vid);
  await assert.rejects(videoFor(db, who.bas, vid), is(404));
  await deleteCollection(db, who.bas, ai);
  await deleteCollection(db, who.bas, col);
  assert.deepEqual((await adminVideos(db, who.bas)).collections, []);
  const logs = await db.select({ action: s.adminLogs.action }).from(s.adminLogs).where(like(s.adminLogs.action, "video.%"));
  for (const a of ["video.file", "video.edit", "video.cover", "video.delete", "video.collection.edit", "video.collection.delete"]) assert.ok(logs.some((l) => l.action === a), a);
});

/* YouTube: «Abc_DEF-123» — ойдан алынған сынақ id-і, YouTube-қа сұрау жіберілмейді (тексеру орнына сынақ функциясы). */
const YT = "Abc_DEF-123";

test("YouTube сілтемесі мен уақыт жазуы танылады", () => {
  for (const u of [YT, `https://www.youtube.com/watch?v=${YT}`, `youtube.com/watch?v=${YT}&t=42s`, `https://youtu.be/${YT}?si=xyz`, `https://m.youtube.com/watch?v=${YT}`,
    `https://www.youtube.com/embed/${YT}`, `https://www.youtube-nocookie.com/embed/${YT}`, `https://www.youtube.com/live/${YT}`]) assert.deepEqual(parseYoutube(u), { id: YT, short: false }, u);
  assert.deepEqual(parseYoutube(`https://www.youtube.com/shorts/${YT}`), { id: YT, short: true });
  for (const u of ["", "https://vimeo.com/123", "https://www.youtube.com/watch?v=qysqa", `https://evil.example/watch?v=${YT}`, "javascript:alert(1)", "https://www.youtube.com/@arna",
    `https://youtube.com.evil.example/watch?v=${YT}`, `ftp://youtube.com/watch?v=${YT}`]) assert.equal(parseYoutube(u), null, u);
  assert.equal(parseClock("12:30"), 750);
  assert.equal(parseClock("1:02:05"), 3725);
  assert.equal(parseClock("95"), 95);
  assert.equal(parseClock("1:75"), null);
  assert.equal(parseClock("сағат"), null);
});

test("YouTube видеосы сілтемемен қосылады, оқушыға YouTube ойнатқышымен беріледі", async () => {
  const asked: string[] = [];
  const ok: YoutubeCheck = async (id) => { asked.push(id); return { title: "Сынақ", author: "Сынақ арна", portrait: false }; };
  const gone: YoutubeCheck = async () => { throw new HttpError(404, "YouTube-та мұндай видео табылмады."); };
  const yc = (await saveCollection(db, who.bas, null, { title: "YouTube сынақ тобы", description: "", info: "", tone: "blue", ai: false, status: "published", n: 2 })).id;
  const base = {
    collectionId: yc, title: "Толық сабақ", description: "", era: "e5", status: "published" as const, duration: 1500, portrait: false,
    chapters: [{ t: 0, title: "Кіріспе" }, { t: 600, title: "Негізгі бөлім" }, { t: 2000, title: "Видеодан тыс" }],
  };
  const url = `https://youtu.be/${YT}?si=share`;
  await assert.rejects(createYoutubeVideo(db, who.ustaz, { ...base, url }, ok), is(403));
  await assert.rejects(youtubeInfo(who.oqushy, url, ok), is(403));
  await assert.rejects(youtubeInfo(who.bas, "https://vimeo.com/1", ok), is(400));
  await assert.rejects(createYoutubeVideo(db, who.bas, { ...base, url: "https://vimeo.com/1" }, ok), is(400));
  await assert.rejects(createYoutubeVideo(db, who.bas, { ...base, url }, gone), is(404), "YouTube-та жоқ видео қосылмайды");
  const { id } = await createYoutubeVideo(db, who.bas, { ...base, url }, ok);
  assert.deepEqual(asked, [YT]);
  await assert.rejects(createYoutubeVideo(db, who.bas, { ...base, url: `https://www.youtube.com/watch?v=${YT}` }, ok), is(409), "бір топқа бір видео бір рет");
  const [row] = await db.select().from(s.videos).where(eq(s.videos.id, id));
  assert.deepEqual([row.storage, row.file, row.mime, row.size], ["youtube", YT, YT_MIME, 0]);
  assert.deepEqual(row.chapters, [{ t: 0, title: "Кіріспе" }, { t: 600, title: "Негізгі бөлім" }]);

  const cv = await setEnrolled(db, who.oqushy, yc, true);
  assert.deepEqual(cv.lessons.map((v) => [v.id, v.state]), [[id, "open"]]);
  assert.equal(cv.seconds, 1500);
  const v = await videoView(db, who.oqushy, id);
  assert.equal(v.youtube, YT);
  assert.equal(v.src, null);
  await assert.rejects(serveVideo(await videoFor(db, who.oqushy, id), new Request("http://x/f")), is(404), "YouTube видеосын сайт өзі бермейді");
  assert.deepEqual(await setProgress(db, who.oqushy, id, { pos: 700.4 }), { pos: 700, seen: 0, watched: false, completed: null });
  assert.equal((await setProgress(db, who.oqushy, id, { pos: 1400 })).watched, false, "алға секіріп «көрілді» болмайды");

  await editVideo(db, who.bas, id, { title: "Толық сабақ", description: "", era: "e5", chapters: [{ t: 1700, title: "Соңы" }], status: "published", duration: 1800 });
  const [r2] = await db.select({ duration: s.videos.duration, chapters: s.videos.chapters }).from(s.videos).where(eq(s.videos.id, id));
  assert.equal(r2.duration, 1800, "YouTube видеосының ұзақтығын әкімші түзей алады");
  assert.deepEqual(r2.chapters, [{ t: 1700, title: "Соңы" }]);
  const adm = (await adminVideos(db, who.bas)).collections.find((c) => c.id === yc)!;
  assert.equal(adm.videos[0].youtube, YT);
  assert.equal(adm.videos[0].hasFile, true);

  await deleteVideo(db, who.bas, id);
  await assert.rejects(videoFor(db, who.bas, id), is(404));
  await deleteCollection(db, who.bas, yc);
  const logs = await db.select({ action: s.adminLogs.action }).from(s.adminLogs).where(and(eq(s.adminLogs.action, "video.youtube"), eq(s.adminLogs.target, id)));
  assert.equal(logs.length, 1);
});

/* Kinescope: «Synaq1Kinescope2Id3» — ойдан алынған сынақ id-і, Kinescope-қа сұрау жіберілмейді. */
const KS = "Synaq1Kinescope2Id3";

test("Kinescope сілтемесі танылады", () => {
  for (const u of [`https://kinescope.io/${KS}`, `kinescope.io/${KS}`, `https://kinescope.io/embed/${KS}`, `https://www.kinescope.io/${KS}?t=30`, `http://kinescope.io/watch/${KS}`]) assert.equal(parseKinescope(u), KS, u);
  assert.equal(parseKinescope("https://kinescope.io/embed/f8c8841c-ac69-4503-aa69-39fadefd20de"), "f8c8841c-ac69-4503-aa69-39fadefd20de");
  for (const u of ["", KS, "https://kinescope.io/", "https://kinescope.io/embed/", `https://evil.example/${KS}`, `https://kinescope.io.evil.example/${KS}`, `ftp://kinescope.io/${KS}`,
    "javascript:alert(1)", "https://kinescope.io/a/b/c", "https://kinescope.io/<script>", "https://kinescope.io/oembed"]) assert.equal(parseKinescope(u), null, u);
  assert.deepEqual(parseVideoLink(`https://kinescope.io/${KS}`), { kind: "kinescope", id: KS, short: false });
  assert.deepEqual(parseVideoLink(`https://youtu.be/${YT}`), { kind: "youtube", id: YT, short: false });
  assert.equal(parseVideoLink("https://vimeo.com/123"), null);
});

test("Kinescope видеосы сілтемемен қосылады, оқушыға Kinescope ойнатқышымен беріледі", async () => {
  const asked: string[] = [];
  const ok: KinescopeCheck = async (id) => { asked.push(id); return { title: "Сынақ", duration: 270, portrait: false, poster: null }; };
  const gone: KinescopeCheck = async () => { throw new HttpError(404, "Kinescope-та мұндай видео табылмады."); };
  const kc = (await saveCollection(db, who.bas, null, { title: "Kinescope сынақ тобы", description: "", info: "", tone: "blue", ai: false, status: "published", n: 2 })).id;
  const base = { collectionId: kc, title: "Қазақстан тарихы база", description: "", era: null, status: "published" as const, duration: 270, portrait: false, chapters: [] };
  const url = `https://kinescope.io/${KS}`;
  await assert.rejects(createKinescopeVideo(db, who.ustaz, { ...base, url }, ok), is(403));
  await assert.rejects(kinescopeInfo(who.oqushy, url, ok), is(403));
  await assert.rejects(kinescopeInfo(who.bas, `https://youtu.be/${YT}`, ok), is(400));
  await assert.rejects(createKinescopeVideo(db, who.bas, { ...base, url: "https://vimeo.com/1" }, ok), is(400));
  await assert.rejects(createKinescopeVideo(db, who.bas, { ...base, url }, gone), is(404), "Kinescope-та жоқ видео қосылмайды");
  const info = await kinescopeInfo(who.bas, url, ok);
  assert.deepEqual([info.id, info.title, info.duration, info.portrait, info.thumb], [KS, "Сынақ", 270, false, null]);
  const { id } = await createKinescopeVideo(db, who.bas, { ...base, url }, ok);
  assert.deepEqual(asked, [KS, KS]);
  await assert.rejects(createKinescopeVideo(db, who.bas, { ...base, url: `https://kinescope.io/embed/${KS}` }, ok), is(409), "бір топқа бір видео бір рет");
  const [row] = await db.select().from(s.videos).where(eq(s.videos.id, id));
  assert.deepEqual([row.storage, row.file, row.mime, row.size], ["kinescope", KS, KS_MIME, 0]);

  await setEnrolled(db, who.oqushy, kc, true);
  const v = await videoView(db, who.oqushy, id);
  assert.deepEqual([v.kinescope, v.youtube, v.src], [KS, null, null]);
  assert.deepEqual([v.mark, (await videoView(db, who.bas, id)).mark], [videoMark(who.oqushy.id), null], "видеоның үстіне оқушының жеке коды шығады, қызметкерге шықпайды");
  await assert.rejects(serveVideo(await videoFor(db, who.oqushy, id), new Request("http://x/f")), is(404), "Kinescope видеосын сайт өзі бермейді");
  // Көру есебі YouTube-тағыдай: алға секірген бөлік саналмайды
  const T = 1_950_000_000_000;
  assert.equal((await setProgress(db, who.oqushy, id, { pos: 5, played: [[0, 5]] }, T)).seen, 1);
  assert.equal((await setProgress(db, who.oqushy, id, { pos: 260 }, T + 5000)).watched, false, "алға секіріп «көрілді» болмайды");

  await editVideo(db, who.bas, id, { title: "Қазақстан тарихы база", description: "", era: null, chapters: [], status: "published", duration: 275 });
  const [r2] = await db.select({ duration: s.videos.duration }).from(s.videos).where(eq(s.videos.id, id));
  assert.equal(r2.duration, 275, "Kinescope видеосының ұзақтығын әкімші түзей алады");
  const adm = (await adminVideos(db, who.bas)).collections.find((c) => c.id === kc)!;
  assert.deepEqual([adm.videos[0].kinescope, adm.videos[0].youtube, adm.videos[0].hasFile], [KS, null, true]);

  await deleteVideo(db, who.bas, id);
  await deleteCollection(db, who.bas, kc);
  const logs = await db.select({ action: s.adminLogs.action }).from(s.adminLogs).where(and(eq(s.adminLogs.action, "video.kinescope"), eq(s.adminLogs.target, id)));
  assert.equal(logs.length, 1);
});

test("Kinescope беті: атауы, ұзақтығы, тік пе, мұқабасы ендіру бетінің og-тегтерінен", async () => {
  const real = globalThis.fetch;
  const page = (extra = "") => `<html><head><meta property="og:title" content="1. Қазақстан тарихы &amp; база" /><meta property="og:image" content="https://edge-msk-8.kinescopecdn.net/x/poster.jpg">
    <meta property="og:video:duration" content="270" /><meta property="og:video:width" content="1080"><meta property="og:video:height" content="1920">${extra}</head></html>`;
  try {
    globalThis.fetch = (async (u: string | URL) => { assert.equal(String(u), `https://kinescope.io/embed/${KS}`); return new Response(page(), { status: 200 }); }) as typeof fetch;
    assert.deepEqual(await kinescopePage(KS), { title: "1. Қазақстан тарихы & база", duration: 270, portrait: true, poster: "https://edge-msk-8.kinescopecdn.net/x/poster.jpg" });
    globalThis.fetch = (async () => new Response(page().replace("kinescopecdn.net", "evil.example"), { status: 200 })) as typeof fetch;
    assert.equal((await kinescopePage(KS)).poster, null, "мұқаба тек kinescopecdn.net-тен");
    globalThis.fetch = (async () => new Response("", { status: 404 })) as typeof fetch;
    await assert.rejects(kinescopePage(KS), is(404));
    globalThis.fetch = (async () => new Response("", { status: 400 })) as typeof fetch;
    await assert.rejects(kinescopePage(KS), is(404));
    globalThis.fetch = (async () => new Response("", { status: 403 })) as typeof fetch;
    await assert.rejects(kinescopePage(KS), is(400));
    globalThis.fetch = (async () => { throw new Error("желі жоқ"); }) as typeof fetch;
    await assert.rejects(kinescopePage(KS), is(502));
  } finally { globalThis.fetch = real; }
});

test("видео файлы Blob-қа тек VIDEO_BLOB=on болса жүктеледі (HiSi AI кітаптарын қорғау)", async () => {
  const c = (await saveCollection(db, who.bas, null, { title: "Blob сынақ", description: "", info: "", tone: "violet", ai: false, status: "draft", n: 3 })).id;
  const file = { collectionId: c, title: "Файл", description: "", era: null, chapters: [], status: "draft" as const, duration: 60, portrait: false, mime: "video/mp4" as const, size: 1000 };
  // Файлдың ұзақтығы файлдан алынған: өңдегенде өзгермейді
  const d = await createVideo(db, who.bas, file);
  await editVideo(db, who.bas, d.id, { title: "Файл", description: "", era: null, chapters: [], status: "draft", duration: 5 });
  const [r] = await db.select({ duration: s.videos.duration }).from(s.videos).where(eq(s.videos.id, d.id));
  assert.equal(r.duration, 60);
  await deleteVideo(db, who.bas, d.id);

  process.env.BLOB_READ_WRITE_TOKEN = "synaq"; // сынақ мәні: Blob-қа сұрау жіберілмейді
  try {
    assert.equal((await adminVideos(db, who.bas)).storage, "off");
    await assert.rejects(createVideo(db, who.bas, file), is(409));
    process.env.VIDEO_BLOB = "on";
    assert.equal((await adminVideos(db, who.bas)).storage, "blob");
    const b = await createVideo(db, who.bas, file);
    assert.equal(b.storage, "blob");
    assert.match(b.path ?? "", /^videos\/.+\.mp4$/);
    await db.delete(s.videos).where(eq(s.videos.id, b.id)); // файлы жоқ, Blob-қа өшіру сұрауы керек емес
  } finally {
    delete process.env.BLOB_READ_WRITE_TOKEN;
    delete process.env.VIDEO_BLOB;
  }
  await deleteCollection(db, who.bas, c);
});
