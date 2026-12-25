"use client";
import { ButtonLink } from "@/components/ui/button";
import { Empty } from "@/components/ui/primitives";

export function NotFoundScreen({ title = "Бұл бет табылмады", text = "Сілтеме ескірген немесе материал әлі жарияланбаған болуы мүмкін." }: { title?: string; text?: string }) {
  return <div className="page py-8"><Empty title={title} text={text} action={<><ButtonLink href="/app" size="lg">Басты бетке</ButtonLink><ButtonLink href="/play" size="lg" variant="outline">Ойындарға</ButtonLink></>} /></div>;
}
