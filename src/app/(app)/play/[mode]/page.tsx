import { ModeScreen } from "@/screens/play";

export const metadata = { title: "Ойын режимі" };
export default async function Page({ params }: { params: Promise<{ mode: string }> }) { const p = await params; return <ModeScreen key={p.mode} mode={p.mode} />; }
