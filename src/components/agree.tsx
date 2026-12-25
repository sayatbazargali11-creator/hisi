import { AGREE } from "@/lib/consent";
import { Link } from "@/lib/nav";
import { Check } from "./ui/form";

/** Бүкіл сайттағы жалғыз келісім белгісі: тіркелгенде, өтінімде және бұрын тіркелген оқушыда бірдей мәтін. Алдын ала белгіленбейді. */
export function AgreeCheck({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return <Check checked={checked} onChange={onChange} required>{AGREE[0]}<Link href="/privacy" target="_blank" className="font-bold text-violet underline underline-offset-2">{AGREE[1]}</Link>{AGREE[2]}</Check>;
}
