import { EraScreen } from "@/screens/journey";

export const metadata = { title: "Тарихи дәуір" };
export default async function Page({ params }: { params: Promise<{ era: string }> }) { const p = await params; return <EraScreen id={p.era} />; }
