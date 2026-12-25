import { VideosScreen } from "@/screens/videos";

export const metadata = { title: "Видеосабақтар" };
export default async function Page({ params }: { params: Promise<{ sub?: string[] }> }) { const p = await params; return <VideosScreen a={p.sub?.[0]} b={p.sub?.[1]} />; }
