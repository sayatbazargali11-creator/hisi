import { GameScreen } from "@/screens/play";

export const metadata = { title: "Ойын" };
export default async function Page({ params }: { params: Promise<{ mode: string; era: string }> }) { const p = await params; return <GameScreen key={p.mode + p.era} mode={p.mode} era={p.era} />; }
