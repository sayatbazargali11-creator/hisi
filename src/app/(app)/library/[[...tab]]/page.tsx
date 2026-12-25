import { LibraryScreen } from "@/screens/library";

export const metadata = { title: "Білім базасы" };
export default async function Page({ params }: { params: Promise<{ tab?: string[] }> }) { const p = await params; return <LibraryScreen tab={p.tab?.[0]} />; }
