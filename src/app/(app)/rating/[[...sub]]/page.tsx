import { RatingScreen } from "@/screens/rating";

export const metadata = { title: "Рейтинг" };
export default async function Page({ params }: { params: Promise<{ sub?: string[] }> }) { const p = await params; return <RatingScreen sub={p.sub?.[0]} />; }
