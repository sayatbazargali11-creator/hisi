import { redirect } from "next/navigation";
import { SERVER } from "@/lib/env";
import { ArenaScreen } from "@/screens/arena";

export const metadata = { title: "Арена" };
export default async function Page({ params }: { params: Promise<{ tab?: string[] }> }) {
  const tab = (await params).tab?.[0];
  // Кодпен ойнау енді бір жерде: ескі «Бөлме коды» мен «Онлайн бөлме» сілтемелері «Досыңмен ойнауға» апарады
  if (SERVER && (tab === "code" || tab === "live")) redirect("/duel/friend");
  return <ArenaScreen tab={tab} />;
}
