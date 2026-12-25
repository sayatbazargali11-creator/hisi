import "server-only";
import { and, eq, lt, ne } from "drizzle-orm";
import { HOME } from "@/lib/cert";
import { AGREE, POLICY } from "@/lib/consent";
import { nameIssue } from "@/lib/kz";
import { showPhone, toPhone } from "@/lib/phone";
import { GRADES } from "@/lib/progress";
import { activeAccess } from "./access";
import { type Db, schema as s } from "./db";
import { dataPlace } from "./site";

/*
 * Боттағы тіркелу диалогы: келісім → аты-жөні → сыныбы → нөмірі → тексеру. Әр адамға бір жол (tg_drafts), келісім бергенше ештеңе сақталмайды.
 * Аккаунт та, доступ та бұл жерде ашылмайды: олар менеджер чекті растағанда ашылады (pay.ts). Диалог сату қосулы болғанда ғана жүреді (saleOn).
 */

const D = s.tgDrafts;
type Draft = typeof D.$inferSelect;
export type DraftStep = "name" | "grade" | "phone" | "check" | "done";

export const BTN = { agree: "Келісемін", share: "Нөмірімді жіберу", ok: "Бәрі дұрыс", redo: "Қайта толтыру" } as const;
/** Аяқталмаған өтінім бір аптадан соң өшеді. */
const KEEP = 7 * 86_400_000;

const keys = (rows: object[][]) => ({ keyboard: rows, resize_keyboard: true, one_time_keyboard: true });
const HIDE = { remove_keyboard: true };
/** wantsPhone: келесі жіберілетін контакт осы диалогқа тиесілі. done: диалог аяқталды, ары қарай төлем. */
export interface Say { text: string; markup: object; wantsPhone?: boolean; done?: boolean }

const site = () => (process.env.NEXT_PUBLIC_SITE_URL ?? HOME).replace(/\/$/, "");
const welcome = (): Say => ({
  text: `Сәлем! Бұл HiSi боты. Осы жерде видеосабақтар мен ойындарға тіркелесің.\n\nМен үш нәрсе сұраймын: аты-жөнің, сыныбың және телефон нөмірің.\n\n«${AGREE.join("")}»\n\nСаясат: ${site()}/privacy\n\nКеліссең, төмендегі батырманы бас.`,
  markup: keys([[{ text: BTN.agree }]]),
});

const card = (d: Draft) => `Аты-жөні: ${d.fullName}\nСыныбы: ${d.grade}\nНөмірі: ${showPhone(d.phone!)}`;

/** Қазіргі қадамның сұрағы. note — алдынан айтылатын ескерту. */
function ask(d: Draft, note = ""): Say {
  const say = (text: string, markup: object = HIDE, more: Partial<Say> = {}): Say => ({ text: note ? `${note}\n\n${text}` : text, markup, ...more });
  switch (d.step as DraftStep) {
    case "name": return say("1/3. Тегің мен атыңды толық жаз.\n\nМысалы: Сынақова Аружан");
    case "grade": return say("2/3. Нешінші сыныпта оқисың?", keys([GRADES.map((text) => ({ text }))]));
    case "phone": return say("3/3. Енді телефон нөміріңді жібер. Оны қолмен жазбай, төмендегі «Нөмірімді жіберу» батырмасын бас.", keys([[{ text: BTN.share, request_contact: true }]]), { wantsPhone: true });
    case "check": return say(`Тексеріп шық:\n\n${card(d)}\n\nБәрі дұрыс па?`, keys([[{ text: BTN.ok }], [{ text: BTN.redo }]]));
    default: return say("Деректерің қабылданды.", HIDE, { done: true });
  }
}

/** «9», «9 сынып», «9-сынып» бірдей қабылданады. */
const toGrade = (x: string) => GRADES.find((g) => g.split("-")[0] === x.match(/^(\d{1,2})(?:\s*-?\s*сынып)?$/i)?.[1]);

/**
 * Диалогтың келесі жауабы. contact — адамның өз нөмірі (иесі шақырушыда тексерілген).
 * Диалог нөмір күтіп тұрмаса, контактіге null қайтады: ол сайттағы өтінімге тиесілі.
 */
export async function onDialog(db: Db, tgUser: number, x: { text?: string; contact?: string }, now = Date.now()): Promise<Say | null> {
  const at = new Date(now), text = (x.text ?? "").trim().replace(/\s+/g, " ");
  return db.transaction(async (tx) => {
    const [d] = await tx.select().from(D).where(eq(D.tgUser, tgUser)).for("update");
    if (x.contact !== undefined && d?.step !== "phone") return null;

    // Келісім жоқ не саясаттың ескі нұсқасына берілген: алдымен сол сұралады, бұрын жазғаны сақталады
    if (d?.consent.v !== POLICY) {
      if (text !== BTN.agree) return welcome();
      const consent = { v: POLICY, by: "self" as const, place: dataPlace(), at: at.toISOString() };
      await tx.delete(D).where(and(ne(D.step, "done"), ne(D.tgUser, tgUser), lt(D.updatedAt, new Date(now - KEEP))));
      const [r] = await tx.insert(D).values({ tgUser, step: "name", consent, createdAt: at, updatedAt: at }).onConflictDoUpdate({ target: D.tgUser, set: { consent, updatedAt: at } }).returning();
      return ask(r);
    }

    const go = async (step: DraftStep, set: Partial<typeof D.$inferInsert> = {}, note?: string) => {
      const [r] = await tx.update(D).set({ ...set, step, updatedAt: at }).where(eq(D.tgUser, tgUser)).returning();
      return ask(r, note);
    };
    if (text === "/restart" || (text === BTN.redo && (d.step === "check" || d.step === "done"))) return go("name", { fullName: null, grade: null, phone: null });
    if (text.startsWith("/")) return ask(d);

    switch (d.step as DraftStep) {
      case "name": {
        if (!text || text === BTN.agree) return ask(d); // батырма екі рет басылған не мәтін емес хабар
        const e = nameIssue(text);
        return e ? ask(d, e) : go("grade", { fullName: text });
      }
      case "grade": {
        const grade = toGrade(text);
        return grade ? go("phone", { grade }) : ask(d, "Төмендегі үш батырманың бірін бас.");
      }
      case "phone": {
        if (x.contact === undefined) return ask(d);
        const phone = toPhone(x.contact);
        if (!phone) return ask(d, "Бұл Қазақстанның ұялы нөмірі емес. Қазақстан нөміріне ашылған Telegram-нан жазып көр.");
        const [u] = await tx.select({ id: s.users.id }).from(s.users).where(eq(s.users.phone, phone));
        const open = !!u && (await activeAccess(tx, u.id, undefined, now));
        return go("check", { phone }, open ? "Бұл нөмірдегі HiSi аккаунтыңда сабақтар қазірдің өзінде ашық." : u ? "Бұл нөмірге HiSi аккаунты бұрыннан ашылған, жаңасы керек емес." : undefined);
      }
      case "check": return text === BTN.ok ? go("done") : ask(d);
      default: return ask(d);
    }
  });
}
