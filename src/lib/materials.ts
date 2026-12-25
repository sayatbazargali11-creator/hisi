/**
 * «Материалдар» бөлімі: әкімші Қазақстан тарихы пәнінен оқушыларға беретін файлдар (конспект, кесте, карта, презентация).
 * Атауын тіркелген оқушының бәрі көреді, файлдың өзі менеджер рұқсат бергенде ғана ашылады. Таза модуль: сервер де, экран да қолданады.
 */
import { BONUS_MIME } from "./videos";

export const MATERIAL_KINDS = ["pdf", "pptx", "docx"] as const;
export type MaterialKind = (typeof MATERIAL_KINDS)[number];
export const MATERIAL_MIME: Record<MaterialKind, string> = { ...BONUS_MIME, docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" };
export const MAX_MATERIALS = 200;

/** url жоқ болса, файл бұл оқушыға жабық. */
export interface Material { id: string; title: string; topic: string; kind: MaterialKind; size: number; url: string | null }
export interface AdminMaterial extends Material { hidden: boolean }

/** Тақырыбы бойынша топтайды: тақырыптардың реті — тізімде бірінші кездескен реті, тақырыпсыз файлдар соңында. */
export function byTopic<T extends { topic: string }>(list: T[]): { topic: string; list: T[] }[] {
  const m = new Map<string, T[]>();
  for (const x of list) m.set(x.topic, [...(m.get(x.topic) ?? []), x]);
  return [...m].map(([topic, l]) => ({ topic, list: l })).sort((a, b) => Number(!a.topic) - Number(!b.topic));
}
