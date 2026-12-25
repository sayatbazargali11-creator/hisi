import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { eq, like } from "drizzle-orm";
import { type MaterialKind, byTopic } from "@/lib/materials";
import { type Db, connect, schema as s } from "@/server/db";
import { migrateDb } from "@/server/db/migrate";
import { HttpError } from "@/server/http";
import {
  adminMaterials, confirmMaterial, createMaterial, deleteMaterial, editMaterial, materialCreateSchema, materialEditSchema, materialFile, materialList, materialPath, materialUploadRule, orderMaterials, writeMaterialPart,
} from "@/server/materials";
import { leadList, setAccess } from "@/server/sales";
import { saveLimits } from "@/server/settings";
import { type Me, accountSchema, createUser, findUser } from "@/server/users";

/* «Материалдар» бөлімі. Мұндағы атаулар мен файлдар — тек тексеруге арналған сынақ деректері. */

const dir = mkdtempSync(join(tmpdir(), "hisi-material-"));
process.env.AI_FILES_DIR = dir;
delete process.env.BLOB_READ_WRITE_TOKEN;
delete process.env.VERCEL;

let db: Db;
const who: Record<string, Me> = {};
const is = (status: number, text = "") => (e: unknown) => e instanceof HttpError && e.status === status && e.message.includes(text);
const MB = 1024 * 1024, PART = 3 * MB;
const allow = async (me: Me, on: boolean) => setAccess(db, who.menedzher, (await leadList(db, who.menedzher)).list.find((x) => x.userId === me.id)!.id, on);

const e = (x: string) => Buffer.from(x, "latin1");
const pdf = (n = 400) => new Uint8Array(Buffer.concat([e("%PDF-1.7\n"), Buffer.alloc(n, 66)]));
const zip = (names: string[], pad = 0) => new Uint8Array(Buffer.concat([e("PK\x03\x04"), Buffer.alloc(200 + pad, 65), ...names.map((n) => e(`PK\x01\x02${"\0".repeat(42)}${n}`)), e(`PK\x05\x06${"\0".repeat(18)}`)]));
const WORD = ["[Content_Types].xml", "word/document.xml"], DECK = ["[Content_Types].xml", "ppt/presentation.xml"];

async function add(title: string, bytes: Uint8Array, kind: MaterialKind, topic = "") {
  const b = await createMaterial(db, who.bas, materialCreateSchema.parse({ title, topic, kind, size: bytes.length }));
  assert.deepEqual([b.storage, b.path], ["disk", `materials/${b.id}.${kind}`]);
  for (let at = 0; at < bytes.length; at += PART) await writeMaterialPart(db, who.bas, b.id, at, bytes.subarray(at, at + PART));
  await confirmMaterial(db, who.bas, b.id, kind);
  return b.id;
}
const get = (me: Me, id: string, save = false) => materialFile(db, me, id, new Request("http://x/m"), save);

before(async () => {
  db = await connect("pglite:memory");
  await migrateDb(db, "pglite:memory");
  for (const [login, role] of [["bas", "admin"], ["menedzher", "manager"], ["ustaz", "teacher"], ["oqushy", "student"], ["zhabyq", "student"]] as const) {
    who[login] = (await findUser(db, await createUser(db, accountSchema.parse({ login, password: "uzyn-qupiya-soz", nick: login, grade: "11-сынып" }), role)))!;
  }
  await allow(who.oqushy, true);
});
after(() => rmSync(dir, { recursive: true, force: true }));

test("атауын бәрі көреді, файлды тек рұқсаты бар оқушы мен қызметкер ашады", async () => {
  const file = pdf(4 * MB), id = await add("Қазақ хандығы: конспект", file, "pdf", "Қазақ хандығы");
  const item = { id, title: "Қазақ хандығы: конспект", topic: "Қазақ хандығы", kind: "pdf", size: file.length };
  assert.deepEqual(await materialList(db, who.oqushy), [{ ...item, url: `/api/materials/${id}` }]);
  assert.deepEqual(await materialList(db, who.zhabyq), [{ ...item, url: null }], "рұқсаты жоққа сілтеме келмейді");
  await assert.rejects(get(who.zhabyq, id), is(403));
  for (const me of [who.oqushy, who.ustaz, who.menedzher, who.bas]) {
    const r = await get(me, id);
    assert.equal(r.headers.get("content-type"), "application/pdf");
    assert.match(r.headers.get("content-disposition") ?? "", /^inline; filename="hisi-material\.pdf"/);
    assert.deepEqual(new Uint8Array(await r.arrayBuffer()), file, "файл өзгеріссіз беріледі");
  }
  assert.match((await get(who.oqushy, id, true)).headers.get("content-disposition") ?? "", /^attachment;/);
  // Рұқсат жабылса, файл да бірден жабылады, қайта берілсе ашылады
  await allow(who.oqushy, false); await assert.rejects(get(who.oqushy, id), is(403)); assert.equal((await materialList(db, who.oqushy))[0].url, null);
  await allow(who.oqushy, true); assert.equal((await get(who.oqushy, id)).status, 200);
  for (const bad of ["zhoq", "00000000-0000-4000-8000-000000000000"]) await assert.rejects(get(who.oqushy, bad), is(404));
});

test("PPTX пен DOCX әрқашан жүктеледі, мазмұны түріне сай келмейтін файл қалмайды", async () => {
  const word = await add("Кесте: ұлттық құрам", zip(WORD), "docx"), deck = await add("Слайдтар", zip(DECK, 4 * MB), "pptx");
  const types: Record<string, string> = { [word]: "wordprocessingml.document", [deck]: "presentationml.presentation" };
  for (const id of [word, deck]) { const r = await get(who.oqushy, id); assert.ok(r.headers.get("content-type")!.endsWith(types[id])); assert.match(r.headers.get("content-disposition") ?? "", /^attachment;/); }
  const n = (await db.select().from(s.materials)).length;
  await assert.rejects(add("Word деп берілген слайд", zip(DECK), "docx"), is(415, "Word құжаты"));
  await assert.rejects(add("Слайд деп берілген Word", zip(WORD), "pptx"), is(415, "презентация емес"));
  await assert.rejects(add("Макросы бар", zip([...WORD, "word/vbaProject.bin"]), "docx"), is(415, "макрос"));
  await assert.rejects(add("PDF деп берілген Word", zip(WORD), "pdf"), is(415, "PDF"));
  assert.equal((await db.select().from(s.materials)).length, n, "өтпеген файлдың жазбасы қалмайды");
  const raw = await createMaterial(db, who.bas, { title: "Сурет", topic: "", kind: "pdf", size: 300 });
  await assert.rejects(writeMaterialPart(db, who.bas, raw.id, 0, new Uint8Array(300)), is(415));
  await assert.rejects(confirmMaterial(db, who.bas, raw.id, "pdf"), is(409, "толық жүктелмеді"));
  assert.ok(!(await materialList(db, who.oqushy)).some((x) => x.id === raw.id), "жүктелмеген файл көрінбейді");
  await assert.rejects(get(who.bas, raw.id), is(404));
  // Үзілген жүктеу бір күннен кейін келесі файл қосылғанда тазаланады, жаңасына тимейді
  const fresh = await createMaterial(db, who.bas, { title: "Қатар жүктеу", topic: "", kind: "pdf", size: 300 });
  await db.update(s.materials).set({ createdAt: new Date(Date.now() - 25 * 3_600_000) }).where(eq(s.materials.id, raw.id));
  await createMaterial(db, who.bas, { title: "Келесі", topic: "", kind: "pdf", size: 300 });
  const left = (await db.select({ id: s.materials.id }).from(s.materials)).map((x) => x.id); assert.ok(!left.includes(raw.id)); assert.ok(left.includes(fresh.id));
});

test("тек әкімші қосады, өңдейді, ретін ауыстырады және өшіреді", async () => {
  const [first] = (await adminMaterials(db, who.bas)).list;
  for (const me of [who.ustaz, who.menedzher, who.oqushy]) {
    await assert.rejects(adminMaterials(db, me), is(403)); await assert.rejects(createMaterial(db, me, { title: "Бөтен", topic: "", kind: "pdf", size: 300 }), is(403));
    await assert.rejects(editMaterial(db, me, first.id, { title: "Бөтен", topic: "", hidden: true }), is(403)); await assert.rejects(orderMaterials(db, me, [first.id]), is(403)); await assert.rejects(deleteMaterial(db, me, first.id), is(403));
  }
  await saveLimits(db, who.bas, { bonusMb: 2 }); assert.equal((await adminMaterials(db, who.bas)).maxMb, 2);
  await assert.rejects(createMaterial(db, who.bas, { title: "Үлкен", topic: "", kind: "pdf", size: 2 * MB + 1 }), is(413, "2 МБ")); await saveLimits(db, who.bas, { bonusMb: 30 });

  const ids = (await adminMaterials(db, who.bas)).list.map((x) => x.id); assert.equal(ids.length, 3);
  await orderMaterials(db, who.bas, [...ids].reverse()); assert.deepEqual((await materialList(db, who.oqushy)).map((x) => x.id), [...ids].reverse());
  await add("Соңғы", pdf(), "pdf"); assert.equal((await materialList(db, who.oqushy)).at(-1)!.title, "Соңғы", "жаңа файл соңына қосылады");

  await editMaterial(db, who.bas, first.id, materialEditSchema.parse({ title: "  Жаңа атау ", topic: " Алтын   Орда ", hidden: true }));
  assert.ok(!(await materialList(db, who.oqushy)).some((x) => x.id === first.id)); await assert.rejects(get(who.oqushy, first.id), is(404)); assert.equal((await get(who.bas, first.id)).status, 200);
  const mine = (await adminMaterials(db, who.bas)).list.find((x) => x.id === first.id)!; assert.deepEqual([mine.title, mine.topic, mine.hidden], ["Жаңа атау", "Алтын Орда", true]);

  await deleteMaterial(db, who.bas, first.id); assert.equal(existsSync(join(dir, `${first.id}.pdf`)), false); await assert.rejects(get(who.bas, first.id), is(404));
  const logs = (await db.select({ action: s.adminLogs.action }).from(s.adminLogs).where(like(s.adminLogs.action, "material.%"))).map((x) => x.action);
  for (const x of ["create", "edit", "order", "delete"]) assert.ok(logs.includes(`material.${x}`), x);
  assert.equal(materialCreateSchema.safeParse({ title: "Ескі", topic: "", kind: "doc", size: 500 }).success, false);
});

test("Blob рұқсаты: тек әкімшіге, тек осы файлдың өз жолы мен түріне", async () => {
  const [b] = await db.insert(s.materials).values({ title: "Бұлт", size: 5000, storage: "blob" }).returning({ id: s.materials.id });
  const r = await materialUploadRule(db, who.bas, materialPath(b.id, "docx"), b.id);
  assert.deepEqual([r.allowedContentTypes, r.maximumSizeInBytes], [["application/vnd.openxmlformats-officedocument.wordprocessingml.document"], 5000]);
  for (const path of [`materials/${b.id}.exe`, `bonus/${b.id}.pdf`, "materials/x.pdf"]) await assert.rejects(materialUploadRule(db, who.bas, path, b.id), is(403));
  await assert.rejects(materialUploadRule(db, who.ustaz, materialPath(b.id, "pdf"), b.id), is(403));
});

test("тақырып бойынша топтау: реті сақталады, тақырыпсыздар соңында", () => {
  const l = [{ n: 1, topic: "" }, { n: 2, topic: "Алаш" }, { n: 3, topic: "Сақтар" }, { n: 4, topic: "Алаш" }];
  assert.deepEqual(byTopic(l).map((g) => [g.topic, g.list.map((x) => x.n)]), [["Алаш", [2, 4]], ["Сақтар", [3]], ["", [1]]]);
});
