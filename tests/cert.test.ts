import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { before, test } from "node:test";
import { eq } from "drizzle-orm";
import { PDFDocument } from "pdf-lib";
import { seed } from "@/content";
import { type Cert, PAGE, certShapes, clean, eraRows, measure } from "@/lib/cert";
import { certPdf } from "@/lib/cert-pdf";
import { certByCode, certForOwner, codeSchema, nameCert, newCode } from "@/server/cert";
import { seedContent } from "@/server/content";
import { type Db, connect, schema as s } from "@/server/db";
import { migrateDb } from "@/server/db/migrate";
import { HttpError } from "@/server/http";
import { saveRun } from "@/server/progress";
import { accountSchema, createUser } from "@/server/users";

const T = Date.UTC(2026, 11, 18, 9);
let db: Db;
const who: Record<string, string> = {};
const certOf = async (user: string, id: string) => (await certForOwner(db, user, id)).cert;
const is = (status: number) => (e: unknown) => e instanceof HttpError && e.status === status;
const exam = () => {
  const qs = seed.eras.flatMap((e) => seed.questions.filter((q) => q.kind === "mcq" && q.era === e.id).slice(0, 3));
  return qs.map((q, i) => ({ t: "q" as const, id: q.id, v: i % 4 === 3 ? (q.answer + 1) % q.options.length : q.answer }));
};

before(async () => {
  db = await connect("pglite:memory");
  await migrateDb(db, "pglite:memory");
  await seedContent(db);
  for (const login of ["aru", "dana"]) who[login] = await createUser(db, accountSchema.parse({ login, password: "uzyn-qupiya-soz", nick: login === "aru" ? "Ару" : "Дана", grade: "11-сынып" }), "student");
});

test("дәуірлер бойынша нәтиже жалпы нәтижемен сәйкес", () => {
  const a = exam();
  const graded = a.map((x) => ({ id: x.id, ok: seed.questions.find((q) => q.id === x.id)!.answer === x.v }));
  const rows = eraRows(seed, [...graded, { id: "joq-suraq", ok: true }]);
  assert.equal(rows.reduce((n, r) => n + r.n, 0), graded.length + 1);
  assert.equal(rows.reduce((n, r) => n + r.ok, 0), graded.filter((g) => g.ok).length + 1);
  assert.deepEqual(rows.slice(0, 6).map((r) => r.era), ["e1", "e2", "e3", "e4", "e5", "e6"]);
  assert.equal(rows.at(-1)!.title, "Басқа сұрақтар");
});

test("сертификат нөмірі шатасатын әріпсіз, тексеру пішімі қабылдайды", () => {
  for (let i = 0; i < 200; i++) { const c = newCode(T); assert.match(c, /^HST-2026-[2-9A-Z]{4}-[2-9A-Z]{4}$/); assert.doesNotMatch(c.slice(9), /[01ILO]/); assert.ok(codeSchema.safeParse(c.toLowerCase()).success); }
  for (const bad of ["HST-2026-AAAA", "HST-2026-AAAA-AAA0", "../etc", "HST-2026-AAAA-AAAA-AAAA"]) assert.ok(!codeSchema.safeParse(bad).success, bad);
});

const sample: Cert = { code: "HST-2026-K7Q4-2F9D", title: "1-апта: Қазақ хандығы", at: T, nick: "Ару", attempt: 3, correct: 18, total: 20, ms: 1_872_000, passed: true, rows: [{ era: "e1", title: "Ежелгі Қазақстан", n: 4, ok: 3 }, { era: "e2", title: "Орта ғасырлар", n: 3, ok: 3 }, { era: "e3", title: "Қазақ хандығы", n: 4, ok: 4 }, { era: "e4", title: "Жаңа заман", n: 3, ok: 2 }, { era: "e5", title: "XX ғасырдағы Қазақстан", n: 3, ok: 3 }, { era: "e6", title: "Тәуелсіз Қазақстан", n: 3, ok: 3 }] };
const links = { site: "https://historica-platform.vercel.app", verify: "https://historica-platform.vercel.app/cert/HST-2026-K7Q4-2F9D" };

test("парақтағы мәтін бет шетінен шықпайды, ұзын аты-жөні кішірейеді", () => {
  for (const name of ["", "Әбдірова Аружан Серікқызы", "Абдрахманова-Жанкелдиева Айгерім-Нұрсұлу Серікболатқызы 😀"]) {
    const shapes = certShapes({ ...sample, rows: [...sample.rows, { era: "", title: "Басқа сұрақтар", n: 1, ok: 0 }] }, name, links);
    for (const x of shapes) {
      if (x.k !== "text") continue;
      const w = measure(x.s, x.face, x.size), left = x.align === "l" ? x.x : x.align === "c" ? x.x - w / 2 : x.x - w;
      assert.ok(left >= 40 && left + w <= PAGE.w - 40 && x.y < PAGE.h - 40, `${x.s}: ${left.toFixed(1)}..${(left + w).toFixed(1)} @${x.y}`);
      assert.ok(!/\{|undefined|NaN/.test(x.s), x.s);
    }
    const qr = shapes.filter((x) => x.k === "qr");
    assert.equal(qr.length, 3);
    for (const q of qr) if (q.k === "qr") assert.ok(q.y + q.size < PAGE.h - 24);
  }
  assert.equal(clean("Ару 😀  Нұр"), "Ару Нұр");
});

test("PDF: бір A4 бет, шрифт ішіне енгізілген", async () => {
  const f = (n: string) => readFileSync(`public/fonts/cert/tinos-${n}.ttf`);
  const bytes = await certPdf(certShapes(sample, "Әбдірова Аружан", links), { fonts: { r: f("r"), b: f("b"), i: f("i"), bi: f("bi") }, logo: readFileSync("public/brand/hisi.png") }, { title: "HiSi · test" });
  assert.equal(Buffer.from(bytes.slice(0, 5)).toString("latin1"), "%PDF-");
  const doc = await PDFDocument.load(bytes);
  assert.equal(doc.getPageCount(), 1);
  assert.deepEqual(doc.getPage(0).getSize(), { width: 595.28, height: 841.89 });
  assert.equal(doc.getTitle(), "HiSi · test");
  assert.ok(bytes.length < 400_000, String(bytes.length));
});

test("ҰБТ сынағынан кейін сертификат беріледі, оны тек иесі ашады", async () => {
  const id = randomUUID();
  const p = await saveRun(db, who.aru, { id, mode: "ubt", answers: exam(), ms: 1_800_000 }, T);
  assert.equal(p.ubt[0].id, id);
  assert.equal((await certForOwner(db, who.aru, id)).state, "name", "алдымен аты-жөні сұралады");
  const c = await certOf(who.aru, id);
  assert.match(c.code, /^HST-2026-/);
  assert.equal(c.nick, "Ару");
  assert.equal(c.attempt, 1);
  assert.equal(c.rows.reduce((n, r) => n + r.ok, 0), c.correct);
  assert.equal(c.rows.reduce((n, r) => n + r.n, 0), c.total);
  assert.deepEqual(await nameCert(db, who.aru, id, "Сынақ Аты"), { state: "ready", cert: c, name: "Сынақ Аты" });
  await assert.rejects(nameCert(db, who.aru, id, "Басқа Ат"), is(409), "бекітілген аты-жөні өзгермейді");
  await assert.rejects(certForOwner(db, who.dana, id), is(404));
  await assert.rejects(nameCert(db, who.dana, id, "Бөтен Ат"), is(404));
  const pub = await certByCode(db, c.code);
  assert.deepEqual(pub, c);
  assert.ok(!/aru|Сынақ Аты/.test(JSON.stringify(pub)), "логин мен аты-жөні ашық тексеруде шықпайды");
  assert.equal(await certByCode(db, "HST-2026-AAAA-BBBB"), null);
  // Басқа ойын режиміне сертификат жоқ
  const q = randomUUID();
  await saveRun(db, who.aru, { id: q, mode: "quiz", answers: exam().slice(0, 3), ms: 9000 }, T + 1000);
  await assert.rejects(certForOwner(db, who.aru, q), is(404));
});

test("сертификат шыққанға дейінгі сынаққа ол бірінші сұрағанда жасалады", async () => {
  const id = randomUUID();
  await saveRun(db, who.aru, { id, mode: "ubt", answers: exam(), ms: 1_700_000 }, T + 60_000);
  await db.delete(s.ubtCertificates).where(eq(s.ubtCertificates.sessionId, id));
  const c = await certOf(who.aru, id);
  assert.equal(c.attempt, 2);
  assert.equal(c.rows.reduce((n, r) => n + r.ok, 0), c.correct);
  const again = await Promise.all([certOf(who.aru, id), certOf(who.aru, id)]);
  assert.equal(again[0].code, c.code); assert.equal(again[1].code, c.code);
});
