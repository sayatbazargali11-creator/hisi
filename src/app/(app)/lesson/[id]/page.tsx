import { LessonScreen } from "@/screens/lesson";

export const metadata = { title: "Сабақ" };
export default async function Page({ params }: { params: Promise<{ id: string }> }) { const p = await params; return <LessonScreen key={p.id} id={p.id} />; }
