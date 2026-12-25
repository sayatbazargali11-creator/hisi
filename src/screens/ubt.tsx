"use client";
/** /ubt/... мекенжайлары: апталық сынақ пен сертификат. Хабарламалар мен берілген сертификаттар осы жолдарға сілтейді, сондықтан олар өзгермейді. */
import { SERVER } from "@/lib/env";
import { CertScreen } from "./cert";
import { Exam } from "./exam";
import { NotFoundScreen } from "./not-found";
import { WeekScreen } from "./weekly";

export function UbtRun({ section, topic }: { section: string; topic?: string }) {
  if (section === "exam" && !SERVER) return <Exam />;
  if (section === "cert") return topic ? <CertScreen id={topic} /> : <NotFoundScreen />;
  if (section === "week") return topic ? <WeekScreen key={topic} id={topic} /> : <NotFoundScreen />;
  return <NotFoundScreen />;
}
