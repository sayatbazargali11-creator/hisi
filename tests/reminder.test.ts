import assert from "node:assert/strict";
import { before, test } from "node:test";
import { REMIND_DEFAULT, readState } from "@/lib/reminder";
import { type Db, connect, schema as s } from "@/server/db";
import { migrateDb } from "@/server/db/migrate";
import { dailyDone, dayOf } from "@/server/progress";
import { accountSchema, createUser } from "@/server/users";

let db: Db;
let aru = "";

before(async () => {
  db = await connect("pglite:memory");
  await migrateDb(db, "pglite:memory");
  aru = await createUser(db, accountSchema.parse({ login: "aru", password: "uzyn-qupiya-soz", nick: "Ару", grade: "11-сынып" }), "student");
});

test("еске салғыш: бүгінгі (UTC+5) Күн тапсырмасы ғана есептеледі", async () => {
  const now = Date.UTC(2026, 11, 19, 14); // Астанада 19:00
  assert.equal(await dailyDone(db, aru, now), false);
  await db.insert(s.userProgress).values({ userId: aru, kind: "daily", ref: dayOf(now - 86_400_000), value: 5 });
  assert.equal(await dailyDone(db, aru, now), false, "кешегі сынақ бүгінге есептелмейді");
  await db.insert(s.userProgress).values({ userId: aru, kind: "lesson", ref: dayOf(now), value: 1 });
  assert.equal(await dailyDone(db, aru, now), false, "басқа түрдегі жол есептелмейді");
  await db.insert(s.userProgress).values({ userId: aru, kind: "daily", ref: dayOf(now), value: 4 });
  assert.equal(await dailyDone(db, aru, now), true);
  // Астанада түн жарымынан кейін жаңа күн басталады
  assert.equal(await dailyDone(db, aru, Date.UTC(2026, 11, 19, 19, 30)), false);
});

test("қолданбаның жауабы тексеріліп оқылады", () => {
  assert.deepEqual(readState(JSON.stringify({ t: "state", on: true, hour: 20, minute: 0, perm: "granted" })), { on: true, hour: 20, minute: 0, perm: "granted" });
  assert.deepEqual(readState(JSON.stringify({ t: "state", on: "yes", hour: 99, minute: 7, perm: "x" })), { on: false, hour: REMIND_DEFAULT, minute: 0, perm: "ask" });
  assert.equal(readState(JSON.stringify({ t: "other" })), null);
  assert.equal(readState("{бұзық"), null);
  assert.equal(readState(undefined), null);
});
