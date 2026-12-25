import assert from "node:assert/strict";
import { before, test } from "node:test";
import { eq } from "drizzle-orm";
import { DEVICE_MANY, deviceLabel, deviceNames } from "@/lib/device";
import { type Db, connect, schema as s } from "@/server/db";
import { migrateDb } from "@/server/db/migrate";
import { claimDevice, devicesOf, isMoved, videoMark } from "@/server/device";
import { leadDetail, leadList } from "@/server/sales";
import { type Me, accountSchema, createUser, deleteUser, findUser, setRole } from "@/server/users";

/* Бір аккаунт — бір құрылғы. Мұндағы атаулар — тек тексеруге арналған сынақ деректері. */

let db: Db;
const who: Record<string, Me> = {};
const PASS = "uzyn-qupiya-soz", DAY = 86_400_000;
const PHONE = "Mozilla/5.0 (Linux; Android 14; SM-A546E) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36";
const PC = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 Edg/130.0.0.0";
const key = (n: number) => `qurylgy-kody-${String(n).padStart(6, "0")}`;
const now = (id: string) => findUser(db, id);
const row = async (id: string) => (await db.select().from(s.userDevices).where(eq(s.userDevices.userId, id)))[0];

before(async () => {
  db = await connect("pglite:memory");
  await migrateDb(db, "pglite:memory");
  for (const [login, role] of [["bas", "admin"], ["menedzher", "manager"], ["ustaz", "teacher"], ["aru", "student"], ["dana", "student"], ["eski", "student"], ["ketti", "student"]] as const)
    who[login] = (await findUser(db, await createUser(db, accountSchema.parse({ login, password: PASS, nick: login, grade: "11-сынып" }), role)))!;
});

test("құрылғы түрі User-Agent жолынан түсінікті атаумен шығады", () => {
  assert.equal(deviceLabel(PHONE), "Android телефон, Chrome");
  assert.equal(deviceLabel(PC), "Windows компьютер, Edge");
  assert.equal(deviceLabel("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"), "iPhone, Safari");
  assert.equal(deviceLabel("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 350.0"), "iPhone, Instagram");
  assert.equal(deviceLabel("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15"), "Mac не iPad, Safari");
  assert.equal(deviceLabel("Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Safari/537.36"), "Android планшет, Samsung браузері");
  assert.equal(deviceLabel(null), "Белгісіз құрылғы");
});

test("екінші құрылғы кіргенде біріншісінің кіруі жабылады, қайта кірсе керісінше", async () => {
  const id = who.aru.id;
  const a = await claimDevice(db, who.aru, key(1), PHONE), b0 = await now(id);
  assert.ok(a && a.length >= 20);
  assert.equal(isMoved(b0, a), false);
  const b = await claimDevice(db, who.aru, key(2), PC);
  assert.notEqual(a, b);
  assert.deepEqual([isMoved(await now(id), a), isMoved(await now(id), b)], [true, false], "ескі құрылғы шықты, жаңасы қалды");
  const c = await claimDevice(db, who.aru, key(1), PHONE);
  assert.deepEqual([isMoved(await now(id), a), isMoved(await now(id), b), isMoved(await now(id), c)], [true, true, false], "бұрынғы токен қайта жарамды болып кетпейді");
  assert.equal(isMoved(await now(id), undefined), true, "белгісі жоқ ескі токен де жабылады");
  const x = await row(id);
  assert.ok(!JSON.stringify(x).includes(key(1)), "браузердің коды ашық сақталмайды");
  assert.deepEqual(x.recent.map((r) => r.label), ["Android телефон, Chrome", "Windows компьютер, Edge"], "бір құрылғы екі рет саналмайды");
});

test("екі құрылғы қатар кірсе де, біреуі ғана қалады", async () => {
  const sids = await Promise.all([claimDevice(db, who.dana, key(11), PHONE), claimDevice(db, who.dana, key(12), PC)]);
  const me = await now(who.dana.id);
  assert.equal(sids.filter((x) => !isMoved(me, x)).length, 1);
});

test("ереже қосылғалы кірмеген оқушы шығып қалмайды, қызметкерлерге шек жоқ", async () => {
  assert.equal(isMoved(await now(who.eski.id), undefined), false);
  assert.equal(isMoved(null, undefined), false);
  for (const x of ["bas", "menedzher", "ustaz"]) {
    assert.equal(await claimDevice(db, who[x], key(3), PC), undefined);
    assert.equal(await row(who[x].id), undefined);
    assert.equal(isMoved(await now(who[x].id), undefined), false);
  }
  // Оқушы қызметкер болса, екі құрылғыдан кіре алады
  await claimDevice(db, who.eski, key(4), PC); await setRole(db, who.bas, who.eski.id, "teacher");
  assert.equal(isMoved(await now(who.eski.id), "basqa-belgi"), false);
  await setRole(db, who.bas, who.eski.id, "student");
  assert.equal(isMoved(await now(who.eski.id), "basqa-belgi"), true);
});

test("менеджер құрылғы санын, соңғы құрылғысын және видеодағы кодын көреді", async () => {
  const id = who.dana.id, t = Date.now();
  await claimDevice(db, who.dana, key(20), PC, t - 40 * DAY);
  for (const n of [21, 22, 23]) await claimDevice(db, who.dana, key(n), PHONE, t + n);
  const info = (await devicesOf(db, [id], t + 100)).get(id)!;
  assert.equal(info.label, "Android телефон, Chrome"); assert.equal(info.since, t + 23);
  assert.ok(info.many >= DEVICE_MANY); assert.equal(info.seen.length, info.many); assert.equal(deviceNames(info.seen), "Android телефон, Chrome (4); Windows компьютер, Edge"); assert.equal((await devicesOf(db, [id], t + 60 * DAY)).get(id)!.many, 0, "30 күннен ескісі саналмайды");
  const { list } = await leadList(db, who.menedzher), r = list.find((x) => x.userId === id)!;
  assert.deepEqual([r.device?.label, r.mark], ["Android телефон, Chrome", videoMark(id)]);
  assert.equal((await leadDetail(db, who.menedzher, r.id)).row.device?.since, t + 23);
  assert.equal(list.find((x) => x.userId === who.ketti.id)!.device, null, "әлі кірмеген оқушы");
  assert.ok(!JSON.stringify(list).includes((await row(id)).sid), "кіру белгісі менеджерге берілмейді");
});

test("тізім шексіз өспейді", async () => {
  for (let n = 0; n < 30; n++) await claimDevice(db, who.dana, key(100 + n), PC);
  assert.equal((await row(who.dana.id)).recent.length, 20);
});

test("видеодағы код тұрақты, әр оқушыда бөлек және атынан белгі бермейді", () => {
  const marks = [who.aru, who.dana, who.eski].map((x) => videoMark(x.id));
  assert.equal(new Set(marks).size, 3); assert.equal(marks[0], videoMark(who.aru.id));
  for (const m of marks) assert.match(m, /^[2-9A-HJ-NP-Z]{6}$/);
});

test("аккаунт өшсе, құрылғы дерегі де өшеді", async () => {
  await claimDevice(db, who.ketti, key(9), PHONE); assert.ok(await row(who.ketti.id));
  await deleteUser(db, who.ketti, PASS); assert.equal(await row(who.ketti.id), undefined);
});
