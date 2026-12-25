import { OlympiadScreen } from "@/screens/olympiad";

export const metadata = { title: "Олимпиада" };
export default async function Page({ params }: { params: Promise<{ sub?: string[] }> }) { const p = await params; return <OlympiadScreen id={p.sub?.[0]} sub={p.sub?.[1]} />; }
