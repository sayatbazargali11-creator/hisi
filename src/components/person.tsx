"use client";
import type { Person } from "@/content/types";
import { SourceLine } from "@/games/player";
import { Dialog } from "./ui/form";

export function PersonDialog({ person, onClose }: { person: Person | null; onClose: () => void }) {
  return (
    <Dialog open={!!person} onOpenChange={(v) => !v && onClose()} title={person?.name ?? ""} text={person ? [person.role, person.life].filter(Boolean).join(" · ") : undefined}>
      {person && (
        <>
          <p className="text-[17px] leading-relaxed">{person.bio}</p>
          <p className="mt-6 mb-2.5 text-[18px] font-bold">Танымал белгілері</p>
          <ul className="space-y-2">{person.clues.map((x) => <li key={x} className="flex gap-3 text-[16.5px] leading-snug"><span aria-hidden className="mt-[6px] size-2.5 shrink-0 rounded-full bg-orange" />{x}</li>)}</ul>
          <SourceLine ids={person.sources ?? []} verified={!!person.verified} className="mt-6" />
        </>
      )}
    </Dialog>
  );
}
