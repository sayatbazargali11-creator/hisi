import { DrillScreen } from "@/screens/drill";

export const metadata = { title: "Жаттығу" };
export default async function Page({ params }: { params: Promise<{ id: string }> }) { const { id } = await params; return <DrillScreen key={id} id={id} />; }