/** Күнтізбелік апта, Алматы уақыты (UTC+5): дүйсенбі 00:00-ден жексенбі 23:59-ға дейін. */
const KZ = 5 * 3_600_000;
export const DAY = 86_400_000;
/** Осы сәт кіретін аптаның дүйсенбісі, YYYY-MM-DD. */
export function weekStart(now: number) {
  const d = new Date(now + KZ);
  return new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * DAY).toISOString().slice(0, 10);
}
/** Аптаның соңы, яғни келесі дүйсенбі 00:00, мс. */
export const endOfWeek = (week: string) => Date.parse(`${week}T00:00:00+05:00`) + 7 * DAY;
/** Келесі дүйсенбі 00:00, мс. */
export const nextWeek = (now: number) => endOfWeek(weekStart(now));
/** «2026-12-31» күнінің соңы (Алматы), мс: сол күн толық кіреді. */
export const endOfDay = (day: string) => Date.parse(`${day}T00:00:00+05:00`) + DAY;
export const isMonday = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay() === 1;