import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { sql } from "drizzle-orm";
import { type Db, connect, schema } from "@/server/db";
import { migrateDb } from "@/server/db/migrate";
import { readProfile } from "@/server/progress";
import { leadList } from "@/server/sales";
import { readLimits, readSections } from "@/server/settings";
import { authenticate, findUser, hashPassword } from "@/server/users";
import { videoView, videosHome } from "@/server/videos";
import { watchReport } from "@/server/report";

/* 0016 мен 0017 көшіруі: 0015-тегі деректі базада жүреді, бұрынғы аккаунт, прогресс, XP және сертификат жоғалмайды. */

const dir = mkdtempSync(join(tmpdir(), "historica-mig-"));
after(() => rmSync(dir, { recursive: true, force: true }));
const rows = async <T,>(db: Db, q: ReturnType<typeof sql>) => ((await db.execute(q)) as unknown as { rows: T[] }).rows;

test("деректі базада 0015 → 0017: аккаунт, XP, прогресс пен сертификат сақталады, сабақты менеджер ашады, тіркелген оқушы лид болады", async () => {
  // Бұрынғы миграциялар ғана: журнал 0015-ке дейін қысқартылады
  cpSync("drizzle", dir, { recursive: true });
  const file = join(dir, "meta", "_journal.json"), journal = JSON.parse(readFileSync(file, "utf8"));
  journal.entries = journal.entries.filter((e: { idx: number }) => e.idx <= 15); writeFileSync(file, JSON.stringify(journal));
  const db = await connect("pglite:memory");
  await migrateDb(db, "pglite:memory", dir);
  assert.equal((await rows<{ n: number }>(db, sql`select count(*)::int n from information_schema.tables where table_name = 'course_access'`))[0].n, 0);

  const hash = await hashPassword("uzyn-qupiya-soz");
  const [u] = await rows<{ id: string }>(db, sql`insert into users (login, phone, password_hash, role) values ('eski', '77071234567', ${hash}, 'student') returning id`);
  const [boss] = await rows<{ id: string }>(db, sql`insert into users (login, password_hash, role) values ('bas', ${hash}, 'admin') returning id`);
  await db.execute(sql`insert into profiles (user_id, nick, grade, xp) values (${u.id}, 'Ескі оқушы', '11-сынып', 640), (${boss.id}, 'Бас', 'Мұғалім', 0)`);
  const [c] = await rows<{ id: string }>(db, sql`insert into video_collections (title, status, n) values ('Топ', 'published', 0) returning id`);
  await db.execute(sql`insert into video_collections (title, status, n) values ('Нобай топ', 'draft', -1)`);
  const v = async (n: number, status: string) => (await rows<{ id: string }>(db, sql`insert into videos (collection_id, title, duration, mime, size, file, storage, status, n) values (${c.id}, ${`${n}-сабақ`}, 100, 'video/youtube', 0, ${`Eski_Synaq${n}`}, 'youtube', ${status}, ${n}) returning id`))[0].id;
  await v(0, "draft"); const l1 = await v(1, "published"), l2 = await v(2, "published");
  await db.execute(sql`insert into video_progress (user_id, video_id, pos, done, seen, first_got, first_max, xp) values (${u.id}, ${l1}, 88, true, '[[0, 92]]', 2, 3, 40), (${u.id}, ${l2}, 30, false, '[]', null, null, 0)`);
  const [g] = await rows<{ id: string }>(db, sql`insert into game_sessions (id, user_id, mode, total, correct, xp, ms) values (gen_random_uuid(), ${u.id}, 'ubt', 20, 15, 75, 60000) returning id`);
  await db.execute(sql`insert into ubt_certificates (code, session_id, user_id, attempt, rows) values ('HST-2026-ABCD-EFGH', ${g.id}, ${u.id}, 1, '[]')`);

  await migrateDb(db, "pglite:memory"); await migrateDb(db, "pglite:memory");
  assert.equal((await authenticate(db, "+7 707 123 45 67", "uzyn-qupiya-soz"))?.id, u.id, "логин, телефон, құпиясөз бұрынғыдай");
  const me = (await findUser(db, u.id))!; assert.equal((await readProfile(db, u.id)).xp, 640);
  assert.equal((await videoView(db, me, l1)).state, "closed", "рұқсатты менеджер береді"); await db.insert(schema.courseAccess).values({ userId: u.id, courseId: "historica" });
  const one = await videoView(db, me, l1); assert.deepEqual([one.youtube, one.pos], ["Eski_Synaq1", 88]); assert.equal((await videoView(db, me, l2)).locked, false, "1-сабақты бітірген оқушыға 2-сабақ ашық");
  assert.equal((await rows<{ pos: number }>(db, sql`select pos from video_progress where user_id = ${u.id} and video_id = ${l2}`))[0].pos, 30, "тоқтаған орны сақталады");
  assert.ok((await videosHome(db, me)).hero);
  const w = (await watchReport(db, (await findUser(db, boss.id))!, l1)).rows[0]; assert.deepEqual([w.state, w.pct, w.started], ["done", 92, null], "бұрын жиналмаған уақыт ойдан қойылмайды");
  assert.deepEqual(await rows(db, sql`select code, title, name from ubt_certificates`), [{ code: "HST-2026-ABCD-EFGH", title: null, name: null }]);
  // Бұрын тіркелген оқушы да менеджердің тізімінде: келісімі болмағандықтан нөмірі жабық
  const { list } = await leadList(db, (await findUser(db, boss.id))!); assert.deepEqual(list.map((x) => [x.userId, x.status, x.verdict, x.certs, x.contact.phone, x.contact.why]), [[u.id, "new", null, { n: 1, got: 15, max: 20 }, null, "consent"]]);
  assert.deepEqual(await rows(db, sql`select count(*)::int n from game_sessions where hidden_at is not null`), [{ n: 0 }], "көшіру ештеңені өзі жасырмайды");
  assert.ok(Object.values(await readSections(db)).every((x) => !x)); assert.equal((await readLimits(db)).bonusMb, 30);
});
