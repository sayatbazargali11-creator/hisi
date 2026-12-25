import { redirect } from "next/navigation";
import { UbtRun } from "@/screens/ubt";

type Params = { params: Promise<{ section: string; topic?: string[] }> };
/** Жаттығулардың ескі мекенжайлары: енді олар «Ойындар» бөлімінде. exam — демодағы жаттығу емтиханы, сайтта оның орнында Тегін диагностика. */
const MOVED: Record<string, string> = { dates: "/play/drill/dates", context: "/play/drill/context", people: "/play/drill/people", exam: "/play", mistakes: "/play", topic: "/play" };
export async function generateMetadata({ params }: Params) { return { title: (await params).section === "cert" ? "Сынақ сертификаты" : "Тегін диагностика" }; }
export default async function Page({ params }: Params) {
  const p = await params;
  if (Object.hasOwn(MOVED, p.section)) redirect(MOVED[p.section]);
  return <UbtRun key={p.section + (p.topic?.[0] ?? "")} section={p.section} topic={p.topic?.[0]} />;
}