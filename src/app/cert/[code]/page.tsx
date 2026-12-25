import type { Metadata } from "next";
import { headers } from "next/headers";
import type { Cert } from "@/lib/cert";
import { CertCheckScreen } from "@/screens/cert";
import { certByCode, codeSchema } from "@/server/cert";
import { getDb } from "@/server/db";
import { HttpError } from "@/server/http";
import { clientKey, limit } from "@/server/users";
import type { CourseCert } from "@/lib/course-cert";
import type { Diploma } from "@/lib/olympiad";
import { CourseCertCheckScreen } from "@/screens/course-cert";
import { DiplomaCheckScreen } from "@/screens/olympiad";
import { courseCertByCode } from "@/server/course-cert";
import { diplomaByCode } from "@/server/olympiad";

export const metadata: Metadata = { title: "Сертификатты тексеру", robots: { index: false, follow: false } };

/** QR кодтан ашылатын бет: сынақ не курс сертификаты, олимпиада дипломы шын ба, кімге (бүркеншік аты не бас әріптері) және қай нәтижемен берілген. */
export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const raw = decodeURIComponent((await params).code);
  const h = await headers();
  const site = (process.env.NEXT_PUBLIC_SITE_URL ?? `https://${h.get("x-forwarded-host") ?? h.get("host")}`).replace(/\/$/, "");
  const code = codeSchema.safeParse(raw);
  let cert: Cert | null = null;
  let diploma: Diploma | null = null;
  let course: { cert: CourseCert; initials: string } | null = null;
  let error: string | null = null;
  if (code.success) {
    const db = await getDb();
    try {
      await limit(db, `cert:ip:${clientKey(h)}`, 120, 600);
      cert = await certByCode(db, code.data);
      // Курс сертификаты мен олимпиада дипломы да осы нөмір түрімен беріледі
      if (!cert) course = await courseCertByCode(db, code.data);
      if (!cert && !course) diploma = await diplomaByCode(db, code.data);
    } catch (e) {
      if (!(e instanceof HttpError)) throw e;
      error = e.message;
    }
  }
  if (course) return <CourseCertCheckScreen {...course} links={{ site, verify: `${site}/cert/${course.cert.code}` }} />;
  if (diploma && code.success) return <DiplomaCheckScreen d={diploma} links={{ site, verify: `${site}/cert/${code.data}` }} />;
  return <CertCheckScreen cert={cert} error={error} code={code.success ? code.data : raw.slice(0, 40)} links={{ site, verify: `${site}/cert/${code.success ? code.data : ""}` }} />;
}
