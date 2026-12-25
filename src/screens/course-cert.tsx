"use client";
/** Видеокурсты аяқтау сертификаты: оқушының беті (аты-жөні, PDF, бөлісу) және QR кодтан ашылатын тексеру беті. */
import { ArrowLeft, BadgeCheck, Download, Share2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Logo } from "@/components/logo";
import { Button, ButtonLink } from "@/components/ui/button";
import { Empty, Notice, Skeleton } from "@/components/ui/primitives";
import { toast } from "@/components/ui/toast";
import type { CertLinks } from "@/lib/cert";
import { AUTHOR, type CourseCert, SHEET, courseCertShapes, longDate } from "@/lib/course-cert";
import { Link } from "@/lib/nav";
import { api } from "@/lib/remote";
import { Crumbs } from "@/lessons/cards";
import type { OwnCourseCert } from "@/server/course-cert";
import { NameForm, ShapesSheet, savePdf } from "./cert";

const linksOf = (c: CourseCert): CertLinks => ({ site: location.origin, verify: c.code ? `${location.origin}/cert/${c.code}` : location.origin });
/** Парақты PDF етіп жүктейді: экрандағымен бірдей, көлденең A4. */
export const saveCourseCert = (c: CourseCert, name: string) =>
  savePdf(courseCertShapes(c, name, linksOf(c)), `HiSi · ${c.code || "үлгі"}`, `HiSi-${c.code || "sertifikat-ulgi"}.pdf`, "Курсты аяқтау сертификаты. Мемлекеттік үлгідегі білім туралы құжат емес.", SHEET);

const FRAME = "overflow-hidden rounded-[22px] bg-white shadow-[0_18px_50px_rgb(20_16_58/0.16)] ring-1 ring-line";

export function CourseCertScreen({ id }: { id: string }) {
  const [own, setOwn] = useState<OwnCourseCert | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [typed, setTyped] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const path = `/videos/c/${id}/cert`;
  useEffect(() => {
    let live = true;
    void api<OwnCourseCert>(path).then((r) => { if (!live) return; if (r.ok) setOwn(r.data); else setError(r.error); });
    return () => { live = false; };
  }, [path]);
  const name = own?.state === "name" ? typed ?? own.name : own?.name ?? "";
  const cert = own?.cert;
  const shapes = useMemo(() => (cert ? courseCertShapes(cert, name, linksOf(cert)) : []), [cert, name]);

  if (error) return <div className="page py-10"><Empty title="Сертификат әлі жоқ" text={error} action={<ButtonLink href={`/videos/${id}`}>Курсқа өту</ButtonLink>} /></div>;
  if (!own || !cert) return <div className="page grid gap-6 pt-2 pb-16 lg:grid-cols-[minmax(0,1fr)_340px]"><Skeleton className="aspect-[1123/794] w-full rounded-[22px]" /><Skeleton className="h-[420px] rounded-hero" /></div>;

  const save = async () => {
    setBusy(true);
    try { await saveCourseCert(cert, name); } catch { toast("PDF жасалмады. Қайталап көр.", "bad"); } finally { setBusy(false); }
  };
  // Тексеру бетінің сілтемесі: онда аты-жөнінің бас әріптері ғана көрінеді
  const share = async () => {
    const { verify: url } = linksOf(cert), text = `HiSi-де «${cert.title}» курсын аяқтадым! Сертификатты тексеру:`;
    if (typeof navigator.share === "function") {
      try { await navigator.share({ title: "HiSi · Сертификат", text, url }); return; } catch (e) { if ((e as Error).name === "AbortError") return; }
    }
    try { await navigator.clipboard.writeText(`${text} ${url}`); toast("Сілтеме көшірілді: досыңа жібере аласың"); } catch { toast("Көшірілмеді. Сілтеме сертификаттың өзінде жазылған.", "bad"); }
  };

  return (
    <div className="page pt-2 pb-16">
      <Crumbs items={[{ href: "/videos", text: "Менің курстарым" }, { href: `/videos/${id}`, text: cert.title }, { text: "Сертификат" }]} />
      {own.state === "sample" && <Notice tone="soft" className="mb-5">Бұл — үлгі: оқушы курсты аяқтағанда сертификаты осылай шығады. Нөмірі, күні мен аты-жөні әр оқушыда өзінікі болады.</Notice>}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-10">
        <div className={FRAME}><ShapesSheet shapes={shapes} page={SHEET} label={`«${cert.title}» курсын аяқтау сертификаты ${cert.code}`} className="block h-auto w-full" /></div>
        <aside className="rounded-hero bg-mist p-6 sm:p-7">
          <h1 className="face text-[34px] leading-[1.05]">{own.state === "name" ? "Сертификатың дайын!" : "Сертификат"}</h1>
          <p className="mt-2 text-[17px] leading-snug font-bold">«{cert.title}»</p>
          <p className="tabular mt-1 text-[15px] text-muted">{longDate(cert.at)}{cert.code && <><br />{cert.code}</>}</p>
          {own.state === "name" ? <NameForm name={name} onName={setTyped} send={(v) => api<OwnCourseCert>(path, { method: "POST", body: { name: v } })} onDone={setOwn} /> : (
            <div className="mt-6 grid gap-2.5">
              <Button size="lg" onClick={() => void save()} disabled={busy}><Download size={20} strokeWidth={2.4} aria-hidden />{busy ? "PDF жасалып жатыр…" : "PDF жүктеу"}</Button>
              {own.state === "ready" && <Button size="lg" variant="play" onClick={() => void share()}><Share2 size={20} strokeWidth={2.4} aria-hidden />Бөлісу</Button>}
              <ButtonLink href={`/videos/${id}`} size="lg" variant="outline"><ArrowLeft size={19} aria-hidden />Курсқа оралу</ButtonLink>
            </div>
          )}
          <p className="mt-5 text-[14.5px] leading-relaxed text-muted">QR кодты сканерлеген адам сертификаттың шын екенін тексере алады. Тексеру бетінде аты-жөніңнің бас әріптері ғана көрінеді.</p>
        </aside>
      </div>
    </div>
  );
}

/** QR кодтан ашылатын бет. Толық аты-жөні жоқ: бас әріптері мен курсы ғана. */
export function CourseCertCheckScreen({ cert, initials, links }: { cert: CourseCert; initials: string; links: CertLinks }) {
  const shapes = useMemo(() => courseCertShapes(cert, initials, links), [cert, initials, links]);
  return (
    <div className="paper min-h-dvh bg-mist">
      <header className="page flex h-[80px] items-center justify-between gap-4">
        <Link href="/" aria-label="HiSi басты беті"><Logo /></Link>
        <ButtonLink href="/" variant="outline">Сайтқа өту</ButtonLink>
      </header>
      <main className="page pb-16">
        <div className="mx-auto max-w-[980px]">
          <section className="mb-6 flex items-start gap-4 rounded-hero bg-white p-6 sm:p-7">
            <BadgeCheck size={40} strokeWidth={2.2} className="shrink-0 text-ok" aria-hidden />
            <div>
              <h1 className="face text-[clamp(26px,3vw,34px)] leading-[1.08]">Сертификат тексерілді</h1>
              <p className="mt-2 text-[17px] leading-relaxed">Бұл сертификатты HiSi платформасы {longDate(cert.at)} күні берген. Иесі: <b>{initials || `${cert.nick}.`}</b> Ол {AUTHOR} авторлық методикалық курсын сәтті аяқтаған. Курс: «{cert.title}».</p>
              <p className="mt-2 text-[15px] leading-relaxed text-muted">{initials ? "Мұнда аты-жөнінің бас әріптері ғана көрсетіледі: қолыңдағы сертификаттағы аты-жөнімен салыстыр. " : ""}Бұл — платформаның ішкі сертификаты, мемлекеттік үлгідегі білім туралы құжат емес.</p>
            </div>
          </section>
          <div className={FRAME}><ShapesSheet shapes={shapes} page={SHEET} label={`«${cert.title}» курсын аяқтау сертификаты ${cert.code}`} className="block h-auto w-full" /></div>
        </div>
      </main>
    </div>
  );
}
