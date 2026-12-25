import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { before, test } from "node:test";
import { eq } from "drizzle-orm";
import { POLICY } from "@/lib/consent";
import { BUY_TEXT, DEFAULT_OFFER, offerSchema, toWhatsapp, whatsappLink } from "@/lib/course";
import { tasksFromIds } from "@/games/tasks";
import { GAME_GROUPS, PRACTICE } from "@/lib/games";
import { loginHref, safeNext, signUpHref } from "@/lib/next";
import { GRADES } from "@/lib/progress";
import { SECTIONS, MEMBER_SECTIONS, OTHER_GAMES, SECTIONS_OFF, type SectionId, isCards, isMemberPath, offIn, sectionOf } from "@/lib/sections";
import { isMember, needMember } from "@/server/access";
import { contentFor, loadLive, seedContent } from "@/server/content";
import { agree, buyOf, courseState, needGame, readOffer, saveOffer } from "@/server/course";
import { type Db, connect, schema as s } from "@/server/db";
import { migrateDb } from "@/server/db/migrate";
import { HttpError } from "@/server/http";
import { callState } from "@/server/leads";
import { saveRun } from "@/server/progress";
import { leadList, patchLead, setAccess } from "@/server/sales";
import { needSection, openHref, readSections, saveSections } from "@/server/settings";
import { type Me, accountSchema, createUser, findUser, profileSchema } from "@/server/users";
import { collectionView, createYoutubeVideo, lessonFor, publicTopics, quizStart, saveCollection, setEnrolled, setProgress, videoView, videosHome } from "@/server/videos";

/* Менеджердің рұқсатымен ашылатын материал, курсқа шақыру және бөлімдер. Оқушылар мен сабақтар — жасанды. */

let db: Db, l1 = "", l2 = "";
const who: Record<string, Me> = {};
const is = (status: number, text = "") => (e: unknown) => e instanceof HttpError && e.status === status && e.message.includes(text);
const DAY1 = "2026-12-24";
const GAME_MODES = ["timeline", "map", "who", "match", "detective", "puzzle", "quiz", "truth", "boss", "daily"];
/** Менеджер «Тіркелгендер» тізімінен рұқсат береді не жабады. */
const allow = async (me: Me, on: boolean) => setAccess(db, who.menedzher, (await leadList(db, who.menedzher)).list.find((x) => x.userId === me.id)!.id, on);
const KINDS = ["questions", "events", "people", "pairs", "places", "cases", "puzzles"] as const;

before(async () => {
  db = await connect("pglite:memory");
  await migrateDb(db, "pglite:memory");
  await seedContent(db);
  for (const [login, role] of [["bas", "admin"], ["menedzher", "manager"], ["ustaz", "teacher"], ["oqushy", "student"], ["eski", "student"]] as const) {
    who[login] = (await findUser(db, await createUser(db, accountSchema.parse({ login, password: "uzyn-qupiya-soz", nick: login, grade: login === "eski" ? "ҰБТ тапсырушы" : "9-сынып" }), role)))!;
  }
  const c = (await saveCollection(db, who.bas, null, { title: "Сынақ курсы", description: "", info: "", tone: "orange", ai: false, status: "published", n: 0 })).id;
  const mk = async (i: number) => (await createYoutubeVideo(db, who.bas, { collectionId: c, title: `${i}-сабақ`, description: `Сипаттама ${i}`, era: null, status: "published", duration: 100, portrait: false, chapters: [], url: `https://youtu.be/Kurs_Synaq${i}`, n: i }, async () => ({ title: "Сынақ", author: "Арна", portrait: false }))).id;
  [l1, l2] = [await mk(1), await mk(2)];
});

/* ───────────── Кіру және сабаққа қайту ───────────── */

test("таңдалған сабақтың мекенжайы тіркелуден өтеді, сыртқы мекенжай өтпейді", () => {
  const to = `/videos/${randomUUID()}/${randomUUID()}`;
  const next = new URL(`https://x.kz${loginHref(to)}`).searchParams.get("next");
  assert.equal(safeNext(next), to);
  assert.equal(loginHref("/app"), "/login"); assert.ok(new URL(`https://x.kz${signUpHref}`).searchParams.has("new"));
  for (const x of ["https://evil.example/videos", "//evil.example", "/\\evil.example", "/api/admin/users", "/app?x=1", "/videos/../admin", "javascript:alert(1)", "", null, undefined]) assert.equal(safeNext(x), null, String(x));
});

test("сынып таңдауы: тек 9, 10, 11; бұрын «ҰБТ тапсырушы» болған оқушының рұқсаты сыныбына байланбайды", async () => {
  assert.deepEqual([...GRADES], ["9-сынып", "10-сынып", "11-сынып"]);
  for (const grade of ["Мұғалім", "ҰБТ тапсырушы", "8-сынып"]) assert.equal(profileSchema.safeParse({ grade }).success, false, grade);
  await allow(who.eski, true); assert.equal((await videoView(db, who.eski, l1)).youtube, "Kurs_Synaq1"); assert.equal((await courseState(db, who.eski)).staff, false);
});

/* ───────────── Ашық материал ───────────── */

test("қонаққа да, рұқсаты жоқ оқушыға да тапсырма берілмейді, рұқсаты барға толық банк ашық", async () => {
  const guest = await contentFor(db, false, false, DAY1), mine = await contentFor(db, true, false, DAY1), live = await loadLive(db);
  for (const k of KINDS) { assert.equal(guest.content[k].length, 0, k); assert.equal(mine.content[k].length, live[k].length, k); }
  assert.deepEqual(guest.daily.ids, []); assert.ok(mine.daily.ids.length > 0);
  assert.deepEqual([await isMember(db, who.oqushy), await isMember(db, who.ustaz), await isMember(db, who.menedzher), await isMember(db, who.bas)], [false, true, true, true]);
  assert.ok(!JSON.stringify(guest).includes('"answer"'), "қонаққа жауап кілті де кетпейді");
  assert.equal(mine.content.lessons.length, 0, "мәтіндік сабақтар «Саяхат» бөлімімен бірге жабық");
});

test("ойын нәтижесі рұқсаты бар оқушыдан ғана қабылданады, жаттығу ҰБТ-сы бұл жолмен тапсырылмайды", async () => {
  await assert.rejects(needMember(db, who.oqushy), is(403, "менеджер рұқсат берген соң")); await allow(who.oqushy, true); await needMember(db, who.oqushy);
  // «Ойындарда» төрт жаттығу ғана: қалған режимнің нәтижесі «Басқа ойындар» бөлімі қосылса ғана қабылданады
  for (const m of ["dates", "map", "context", "people", "retry"]) await needGame(db, m);
  for (const m of GAME_MODES) if (m !== "map") await assert.rejects(needGame(db, m), is(403, "уақытша жабық"), m);
  await saveSections(db, who.bas, { ...SECTIONS_OFF, games: true }); for (const m of GAME_MODES) await needGame(db, m); await saveSections(db, who.bas, SECTIONS_OFF);
  await assert.rejects(needGame(db, "ubt"), is(410));
  const q = (await loadLive(db)).questions.slice(-4);
  assert.ok((await saveRun(db, who.oqushy.id, { id: randomUUID(), mode: "boss", ms: 9000, answers: q.map((x) => ({ t: "q" as const, id: x.id, v: x.answer })) })).xp > 0);
});

test("«Ойындар» беті: төрт жаттығу, тұлғалардың әрқайсысынан тапсырма құрылады", async () => {
  assert.deepEqual(PRACTICE.map((x) => [x.title, x.href]), [["Тарихи даталар", "/play/drill/dates"], ["Карта", "/play/map/all"], ["Контекстік тапсырма", "/play/drill/context"], ["Тарихи тұлғалар", "/play/drill/people"]]);
  for (const x of PRACTICE) assert.equal(offIn(SECTIONS_OFF, x.href), false, x.href);
  assert.deepEqual([...OTHER_GAMES, "map"].sort(), [...GAME_MODES].sort());
  const live = await loadLive(db), ids = live.people.map((x) => x.id); assert.ok(ids.length > 0);
  assert.deepEqual(tasksFromIds(live, ids, 1).map((t) => [t.type, t.key]), ids.map((id) => ["quiz", id]), "төрт нұсқалы сұрақ");
  for (const t of tasksFromIds(live, ids, 1)) if (t.type === "quiz") { assert.equal(t.quiz.q.split("«").length, 2, t.quiz.q); assert.equal(new Set(t.quiz.options).size, 4, t.key); }
});

test("қалған ойындар: үш топ, әр ойын бір-ақ рет", () => {
  assert.deepEqual(GAME_GROUPS.map((g) => [g.title, [...g.modes]]), [["Уақыт пен кеңістік", ["timeline", "map"]], ["Тұлғалар мен оқиғалар", ["who", "match", "detective", "puzzle"]], ["Біліміңді тексер", ["quiz", "truth", "boss", "daily"]]]);
  const all = GAME_GROUPS.flatMap((g) => [...g.modes] as string[]);
  assert.equal(new Set(all).size, all.length); assert.deepEqual([...all].sort(), [...GAME_MODES].sort());
});

test("рұқсатсыз оқушыға сабақтың атауы ғана көрінеді: видеосы да, прогресі де, тапсырмасы да, файлы да жабық", async () => {
  const me = who.oqushy; await allow(me, false);
  const v = await videoView(db, me, l1); assert.deepEqual([v.title, v.state, v.locked, v.youtube, v.kinescope, v.src, v.chapters, v.bonuses, v.quiz.attempt], ["1-сабақ", "closed", true, null, null, null, [], [], null]);
  const h = await videosHome(db, me); assert.equal(h.hero, null); assert.ok(!JSON.stringify(h).includes("Kurs_Synaq")); assert.ok(h.topics[0].lessons.every((l) => l.state === "closed"));
  const c = await collectionView(db, me, h.topics[0].card.id); assert.deepEqual(c.lessons.map((l) => l.state), ["closed", "closed"]);
  for (const run of [() => lessonFor(db, me, l1), () => setProgress(db, me, l1, { pos: 5, played: [[0, 5]] }), () => quizStart(db, me, l1), () => setEnrolled(db, me, c.id, true)]) await assert.rejects(run(), is(403, "менеджер рұқсат берген соң"));
  // Қызметкерге рұқсат керек емес
  assert.equal((await videoView(db, who.ustaz, l1)).youtube, "Kurs_Synaq1");
});

test("рұқсат жабылып, қайта ашылса, прогресс сақталады; мерзімі өткен рұқсат жұмыс істемейді", async () => {
  const me = who.eski, now = Date.now(); await allow(me, true);
  await setProgress(db, me, l1, { pos: 3, played: [[0, 3]] }, now + 60_000); const pos = (await videoView(db, me, l1)).pos; assert.equal(pos, 3);
  await allow(me, false); assert.equal((await videoView(db, me, l1)).state, "closed"); await allow(me, true); assert.deepEqual([(await videoView(db, me, l1)).state, (await videoView(db, me, l1)).pos], ["open", 3]);
  await db.update(s.courseAccess).set({ endsAt: new Date(now - 1000) }).where(eq(s.courseAccess.userId, me.id)); assert.equal(await isMember(db, me), false); await allow(me, true); assert.equal(await isMember(db, me), true);
});

test("ойын беттеріне рұқсат керек, диагностика мен профильге керек емес", () => {
  for (const x of ["/play/map", "/play/map/all", "/play/drill/dates", "/play/drill/people", "/play/quiz", "/duel", "/duel/search", "/duel/cards", "/review/go", "/journey/e3", "/lesson/l1", "/library/people", "/arena/ABCDEF"]) assert.equal(isMemberPath(x), true, x);
  for (const x of ["/app", "/play", "/play/", "/play?x=1", "/videos", "/ubt", "/ubt/week/1", "/ubt/cert/1", "/profile", "/shop", "/rating", "/achievements", "/", "/player"]) assert.equal(isMemberPath(x), false, x);
  assert.deepEqual([...MEMBER_SECTIONS].sort(), ["arena", "cards", "duel", "games", "journey", "library", "review"]);
});

test("видео қонаққа көрінбейді, рұқсаты бар оқушыға бірінші сабақ бірден ашық, келесісі ретімен", async () => {
  await allow(who.oqushy, true); const topics = JSON.stringify(await publicTopics(db)); assert.ok(topics.includes("2-сабақ")); assert.ok(!topics.includes("Kurs_Synaq"));
  assert.equal((await videoView(db, who.oqushy, l1)).youtube, "Kurs_Synaq1");
  const v = await videoView(db, who.oqushy, l2); assert.deepEqual([v.title, v.locked, v.youtube, v.kinescope, v.src], ["2-сабақ", true, null, null, null]);
  await assert.rejects(lessonFor(db, who.oqushy, l2), is(403, "алдыңғы видеоны"));
  const h = await videosHome(db, who.oqushy); assert.ok(!JSON.stringify(h).includes("Kurs_Synaq")); assert.deepEqual([h.hero?.kind, h.hero?.lesson.id], ["start", l1]);
});

/* ───────────── Курсқа шақыру және келісім ───────────── */

test("шақыру рұқсаты жоқ оқушыға көрінеді, сабақтары ашылса, жасырылады; түсініктеме рұқсатты өзгертпейді", async () => {
  const me = who.oqushy, id = (await leadList(db, who.menedzher)).list.find((x) => x.userId === me.id)!.id;
  await allow(me, false); assert.equal((await courseState(db, me)).invite, true);
  for (const [verdict, invite] of [["thinking", true], ["maybe", true], ["other", true], ["bought", true], ["has", true], [null, true]] as const) { await patchLead(db, who.menedzher, id, { verdict }); assert.equal((await courseState(db, me)).invite, invite, String(verdict)); }
  assert.equal(await isMember(db, me), false); await allow(me, true); assert.equal((await courseState(db, me)).invite, false);
  assert.equal((await courseState(db, who.menedzher)).invite, false);
  // Шақыру мәтінін тек әкімші өзгертеді, «тегін» сөзі бастапқы мәтінде жоқ
  const offer = await readOffer(db); assert.ok(!/тегін/i.test(`${offer.title} ${offer.text}`)); assert.ok(offerSchema.safeParse(offer).success); assert.deepEqual(offer, DEFAULT_OFFER);
  for (const x of [me, who.menedzher, who.ustaz]) await assert.rejects(saveOffer(db, x, offer), is(403));
});

test("WhatsApp сілтемесін әкімші қояды: нөмір де, дайын сілтеме де жарайды, бөтен сайт өтпейді", async () => {
  const hi = "Сәлем! Курс", q = `text=${encodeURIComponent(hi)}`, to = (whatsapp: string) => whatsappLink(whatsapp, hi);
  assert.equal(to(""), null, "сілтеме қойылмаса, батырма шықпайды");
  for (const x of ["+7 707 123 45 67", "8 707 123 45 67", "77071234567"]) assert.equal(toWhatsapp(x), "77071234567");
  assert.equal(to("77071234567"), `https://wa.me/77071234567?${q}`);
  // Нөмірге апаратын сілтемеге хаттың басы қосылады, әкімшінің өз мәтіні мен топтың сілтемесі өзгермейді
  for (const [raw, out] of [
    ["https://wa.me/77071234567", `https://wa.me/77071234567?${q}`], ["wa.me/+77071234567", `https://wa.me/77071234567?${q}`], ["http://api.whatsapp.com/send?phone=77071234567", `https://api.whatsapp.com/send?phone=77071234567&${q}`],
    ["https://wa.me/77071234567?text=Kurs", "https://wa.me/77071234567?text=Kurs"], ["https://wa.me/message/ABC123", "https://wa.me/message/ABC123"], ["https://chat.whatsapp.com/AbCd1234", "https://chat.whatsapp.com/AbCd1234"], ["https://wa.link/kurs01", "https://wa.link/kurs01"],
  ]) { const v = toWhatsapp(raw); assert.ok(v, raw); assert.equal(toWhatsapp(v), v, "сақталғаны қайта оқылғанда өзгермейді"); assert.equal(to(v), out); }
  for (const x of ["https://evil.example/wa.me/77071234567", "https://wa.me.evil.kz/7707", "https://wa.me", "javascript:alert(1)", "https://user@wa.me/77071234567", "жай мәтін", "12345"]) { assert.equal(toWhatsapp(x), null, x); assert.equal(offerSchema.safeParse({ ...DEFAULT_OFFER, whatsapp: x }).success, false); }
  const offer = offerSchema.parse({ ...DEFAULT_OFFER, whatsapp: "https://wa.me/77071234567" }); await saveOffer(db, who.bas, offer);
  assert.equal(whatsappLink((await courseState(db, who.oqushy)).offer.whatsapp, hi), `https://wa.me/77071234567?${q}`); await saveOffer(db, who.bas, DEFAULT_OFFER);
});

test("Доступы жоқ оқушыға курсты сататын Telegram, доступы ашылғанға менеджердің WhatsApp-ы келеді", async () => {
  const me = who.oqushy, wa = "https://wa.me/77071234567", offer = offerSchema.parse({ ...DEFAULT_OFFER, whatsapp: wa });
  await saveOffer(db, who.bas, offer); await allow(me, false);
  const sale = (link: string | null) => db.insert(s.settings).values({ key: "tg_sale", value: { link } }).onConflictDoUpdate({ target: s.settings.key, set: { value: { link } } });
  const old = { bot: process.env.TELEGRAM_BOT, secret: process.env.TELEGRAM_SECRET, token: process.env.TELEGRAM_TOKEN };
  try {
    Object.assign(process.env, { TELEGRAM_BOT: "hisi_synaq_bot", TELEGRAM_SECRET: "x", TELEGRAM_TOKEN: "x" });
    // Бот төлем қабылдамай тұрса, шақыру WhatsApp-та қалады
    await sale(null); let st = await courseState(db, me); assert.deepEqual([st.buy, st.offer.whatsapp, st.offer.text], [null, wa, DEFAULT_OFFER.text]);
    // Сату қосулы: батырма ботқа апарады, менеджердің нөмірі доступы жоқ оқушыға жіберілмейді
    await sale("https://pay.kaspi.kz/pay/x"); st = await courseState(db, me);
    assert.deepEqual(st.buy, { href: "https://t.me/hisi_synaq_bot?start=kurs", price: 990, until: "2027 жылғы 1 шілдеге дейін" }); assert.deepEqual([st.invite, st.offer.whatsapp, st.offer.text], [true, "", BUY_TEXT]);
    assert.ok(!JSON.stringify(st).includes("77071234567")); assert.equal(await buyOf(db, offer, Date.parse("2027-07-01T00:00:00+05:00")), null, "мерзімі біткен соң сатылмайды");
    // Доступы ашылды: Telegram кетеді, WhatsApp келеді. Қызметкерге де солай
    await allow(me, true); st = await courseState(db, me); assert.deepEqual([st.invite, st.buy, st.offer.whatsapp], [false, null, wa]);
    assert.deepEqual([(await courseState(db, who.menedzher)).buy, (await courseState(db, who.menedzher)).offer.whatsapp], [null, wa]);
    await allow(me, false); assert.ok((await courseState(db, me)).buy, "доступ жабылса, Telegram қайта шығады");
    // Әкімші арнаның мекенжайын қойса, ботқа емес, соған апарады. Өзінің мәтіні өзгермейді
    for (const [raw, href] of [["@hisi_arna", "https://t.me/hisi_arna"], ["https://t.me/hisi_arna", "https://t.me/hisi_arna"], ["https://t.me/+AbCdEf123456", "https://t.me/+AbCdEf123456"]]) assert.deepEqual(await buyOf(db, offerSchema.parse({ ...offer, telegram: raw })), { href, price: null, until: null });
    for (const x of ["https://evil.example/hisi_arna", "javascript:alert(1)", "+12", "hisi arna"]) assert.equal(offerSchema.safeParse({ ...offer, telegram: x }).success, false, x);
    await saveOffer(db, who.bas, { ...offer, text: "Өз мәтініміз" }); assert.equal((await courseState(db, me)).offer.text, "Өз мәтініміз");
  } finally {
    for (const [k, v] of [["TELEGRAM_BOT", old.bot], ["TELEGRAM_SECRET", old.secret], ["TELEGRAM_TOKEN", old.token]] as const) if (v === undefined) delete process.env[k]; else process.env[k] = v;
    await sale(null); await saveOffer(db, who.bas, DEFAULT_OFFER);
  }
});

test("бұрын тіркелген оқушыдан келісім бір рет сұралады, белгі қойғанша менеджерге нөмірі жабық", async () => {
  const me = who.eski; await db.update(s.users).set({ phone: "77079990011" }).where(eq(s.users.id, me.id));
  const row = async () => (await leadList(db, who.menedzher)).list.find((x) => x.userId === me.id)!;
  assert.equal((await courseState(db, me)).policy, true); assert.deepEqual([(await row()).contact.phone, (await row()).contact.why], [null, "consent"]);
  const st = await agree(db, me); assert.equal(st.policy, false); assert.equal((await callState(db, me.id)).on, true); assert.equal((await row()).contact.phone, "+7 707 999 00 11");
  const [u] = await db.select({ c: s.users.consent }).from(s.users).where(eq(s.users.id, me.id)); assert.equal(u.c?.v, POLICY);
  assert.equal((await courseState(db, who.menedzher)).policy, false, "қызметкерден сұралмайды");
});

/* ───────────── Бөлімдер ───────────── */

test("тоғыз бөлім бастапқыда өшірулі, әрқайсысы бөлек қосылады және басқасына әсер етпейді", async () => {
  assert.deepEqual(await readSections(db), SECTIONS_OFF); assert.equal(SECTIONS.length, 9);
  const paths: Record<SectionId, string[]> = { journey: ["/journey", "/journey/e3", "/lesson/l1"], review: ["/review"], library: ["/library/people"], arena: ["/arena/ABCDEF"], games: ["/play/daily", "/play/boss/e3", "/play/quiz?x=1"], duel: ["/duel/bot?x=1", "/duel"], cards: ["/duel/cards", "/duel/cards/bot", "/duel/c/ABCDEF"], ai: ["/hisi-ai", "/hisi-ai/notes"], olympiad: ["/olympiad/1"] };
  for (const { id } of SECTIONS) {
    const on = await saveSections(db, who.bas, { ...SECTIONS_OFF, [id]: true });
    assert.deepEqual(await readSections(db), on);
    for (const x of SECTIONS) {
      if (x.id === id) await needSection(db, x.id); else await assert.rejects(needSection(db, x.id), is(403, "уақытша жабық"));
      for (const href of paths[x.id]) { assert.equal(sectionOf(href), x.id); assert.equal(offIn(on, href), x.id !== id, href); assert.equal(openHref(on)({ href }), x.id === id, `хабарлама ${href}`); }
    }
    for (const href of ["/app", "/videos", "/ubt", "/play", "/play/map/all", "/play/drill/people", "/rating", "/shop", "/profile", "/achievements"]) assert.equal(offIn(on, href), false, href);
  }
  await assert.rejects(saveSections(db, who.ustaz, SECTIONS_OFF), is(403));
  // Мәтіндік сабақтар «Саяхатпен» бірге ғана беріледі, жабық бөлімнің нәтижесі де қабылданбайды
  await saveSections(db, who.bas, { ...SECTIONS_OFF, review: true });
  await needGame(db, "review"); await assert.rejects(needGame(db, "lesson", "l1"), is(403)); await assert.rejects(needGame(db, "arena"), is(403));
  await saveSections(db, who.bas, { ...SECTIONS_OFF, journey: true }); assert.ok((await contentFor(db, true, true, DAY1)).content.lessons.length > 0);
  await saveSections(db, who.bas, SECTIONS_OFF);
});

test("«Тарих карточкасы» — бөлек, жабық бөлім: ескі баптауда аты болмаса да жабық, дуэльге байланбайды", async () => {
  const { cards: _, games: __, ...old } = { ...SECTIONS_OFF, duel: true }; void _; void __;
  await db.insert(s.settings).values({ key: "sections", value: old }).onConflictDoUpdate({ target: s.settings.key, set: { value: old } });
  const now = await readSections(db); assert.deepEqual([now.duel, now.cards, now.games], [true, false, false]); await assert.rejects(needSection(db, "cards"), is(403, "уақытша жабық"));
  await saveSections(db, who.bas, SECTIONS_OFF);
  for (const href of ["/duel/cards", "/duel/cards/bot", "/duel/c/ABCDEF", "/duel/cards?x=1"]) { assert.ok(isCards(href), href); assert.equal(sectionOf(href), "cards"); assert.equal(offIn(SECTIONS_OFF, href), true); assert.equal(openHref(SECTIONS_OFF)({ href }), false, "шақыру хабарламасы да көрінбейді"); }
  for (const href of ["/duel", "/duel/bot", "/duel/cardsx", "/duel/m/1"]) { assert.equal(isCards(href), false, href); assert.equal(offIn(SECTIONS_OFF, href), true); }
});
