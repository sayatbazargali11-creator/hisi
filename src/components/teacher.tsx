import { asset } from "@/lib/nav";
import { cn } from "@/lib/utils";

/** Әлібек ағайдың суреті (фоны алынған). Бет ашылғанда төменнен көтеріліп шығады, сосын баяу тыныстайды (globals.css, «Тірі бет»). sizes — экрандағы ені. */
export function Teacher({ className, sizes = "300px" }: { className?: string; sizes?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={asset("/brand/alibek.webp")} srcSet={`${asset("/brand/alibek-420.webp")} 420w, ${asset("/brand/alibek.webp")} 940w`} sizes={sizes} width={940} height={1067} alt="Әлібек ағай" draggable={false} loading="eager" fetchPriority="high" className={cn("teacher pointer-events-none block h-auto max-w-none select-none", className)} />;
}
