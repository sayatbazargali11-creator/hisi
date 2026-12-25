import { DuelScreen } from "@/screens/duel";

export const metadata = { title: "Дуэль" };
export default async function Page({ params }: { params: Promise<{ sub?: string[] }> }) { const p = await params; return <DuelScreen sub={p.sub?.[0]} id={p.sub?.[1]} />; }
