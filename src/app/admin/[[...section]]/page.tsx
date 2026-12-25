import { AdminScreen } from "@/screens/admin";

export const metadata = { title: "Басқару панелі", robots: { index: false } };
export default async function Page({ params }: { params: Promise<{ section?: string[] }> }) { return <AdminScreen section={(await params).section?.[0]} />; }
