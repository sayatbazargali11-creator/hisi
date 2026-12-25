/** Android еске салғышының күйі. React-сыз: сервер тесттерінде де жүреді. */

/** Хабарламаға рұқсат: бар, жоқ (баптаудан қосу керек) не әлі сұралмаған. */
export type Perm = "granted" | "denied" | "ask";
export type Reminder = { on: boolean; hour: number; minute: number; perm: Perm };

/** Еске салу уақыттары: сабақтан кейін, кешке. */
export const REMIND_HOURS = [16, 17, 18, 19, 20, 21] as const;
export const REMIND_DEFAULT = 19;

/** Қолданбаның жауабын тексеріп алады: бөтен не бұзылған хабар еленбейді. */
export function readState(raw: unknown): Reminder | null {
  try {
    const m = JSON.parse(String(raw)) as Record<string, unknown>;
    if (m?.t !== "state") return null;
    const hour = Number(m.hour);
    return {
      on: m.on === true,
      hour: Number.isInteger(hour) && hour >= 0 && hour <= 23 ? hour : REMIND_DEFAULT,
      minute: m.minute === 30 ? 30 : 0,
      perm: m.perm === "granted" || m.perm === "denied" ? m.perm : "ask",
    };
  } catch {
    return null;
  }
}
