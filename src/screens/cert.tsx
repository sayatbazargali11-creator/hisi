"use client";
import { BadgeCheck, Download } from "lucide-react";
import { type FormEvent, useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Logo } from "@/components/logo";
import { Button, ButtonLink } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form";
import { Empty, Skeleton } from "@/components/ui/primitives";
import { toast } from "@/components/ui/toast";
import { type Cert, type CertLinks, type Face, HOME, PAGE, type Shape, certDate, certShapes, qrPath, qrRuns } from "@/lib/cert";
import { PDF_READY, certPdf } from "@/lib/cert-pdf";
import { SERVER } from "@/lib/env";
import { Link, asset } from "@/lib/nav";
import { type Result, api } from "@/lib/remote";
import { type Profile, useProfile, useReady } from "@/lib/store";
import type { OwnCert } from "@/server/cert";

/** Курс сертификатының қаріптері: әрқайсысы бөлек атпен, қалыңдығы файлдың өзінде. Парақта қолданылмағаны жүктелмейді. */
const HISI = { h: "HiSiCertH", n: "HiSiCertN", t: "HiSiCertT", tb: "HiSiCertTB" } as const;
const fileOf = (f: Face) => `/fonts/cert/${f in HISI ? "hisi" : "tinos"}-${f}.ttf`;
const FACES = Object.entries(HISI).map(([f, family]) => `@font-face{font-family:${family};src:url("${asset(fileOf(f as Face))}") format("truetype");font-display:block}`).join("") + (["r", "b", "i", "bi"] as const).map((f) => `@font-face{font-family:HistCert;src:url("${asset(`/fonts/cert/tinos-${f}.ttf`)}") format("truetype");font-weight:${f.includes("b") ? 700 : 400};font-style:${f.includes("i") ? "italic" : "normal"};font-display:block}`).join("");
const ANCHOR = { l: "start", c: "middle", r: "end" } as const;

const fontOf = (f: Face) => (f in HISI ? { fontFamily: `${HISI[f as keyof typeof HISI]}, sans-serif` } : { fontFamily: "HistCert, 'Times New Roman', serif", fontWeight: f.includes("b") ? 700 : 400, fontStyle: f.includes("i") ? "italic" : "normal" });

function draw(s: Shape, i: number) {
  switch (s.k) {
    case "rect": return <rect key={i} x={s.x} y={s.y} width={s.w} height={s.h} fill={s.fill} opacity={s.o} />;
    case "line": return <line key={i} x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} stroke={s.color} strokeWidth={s.w} strokeDasharray={s.dash?.join(" ")} opacity={s.o} />;
    case "path": return <path key={i} d={s.d} fill={s.fill ?? "none"} stroke={s.w > 0 ? s.color : "none"} strokeWidth={s.w > 0 ? s.w : undefined} strokeLinejoin="round" strokeLinecap="round" opacity={s.o} />;
    case "img": return <image key={i} href={asset(s.src)} x={s.x} y={s.y} width={s.w} height={s.h} preserveAspectRatio="none" />;
    case "logo": return <image key={i} href={asset("/brand/hisi.png")} x={s.x} y={s.y} width={s.w} height={s.h} preserveAspectRatio="none" opacity={s.o} />;
    case "qr": { const q = qrRuns(s.value); return <path key={i} d={qrPath(q.runs)} transform={`translate(${s.x} ${s.y}) scale(${s.size / q.size})`} fill={s.color ?? "#111111"} />; }
    case "text": return <text key={i} x={s.x} y={s.y} transform={s.rot ? `rotate(${s.rot} ${s.x} ${s.y})` : undefined} {...fontOf(s.face)} fontSize={s.size} textAnchor={ANCHOR[s.align]} fill={s.color} opacity={s.o} style={{ fontKerning: "none", fontVariantLigatures: "none" }}>{s.s}</text>;
  }
}

/** Сертификат парағы. PDF дәл осы фигуралардан жасалады. */
export function CertSheet({ cert, name, links, className }: { cert: Cert; name: string; links: CertLinks; className?: string }) {
  const shapes = useMemo(() => certShapes(cert, name, links), [cert, name, links]);
  return (
    <svg viewBox={`0 0 ${PAGE.w} ${PAGE.h}`} role="img" aria-label={`Сынақ ҰБТ сертификаты ${cert.code}: ${cert.correct} / ${cert.total} балл`} className={className}>
      <style>{FACES}</style>
      {shapes.map(draw)}
    </svg>
  );
}

/** Кез келген парақ (сертификат, диплом): экрандағы SVG. page — парақтың өлшемі, әдепкісі тік A4. */
export function ShapesSheet({ shapes, label, className, page = PAGE }: { shapes: Shape[]; label: string; className?: string; page?: { w: number; h: number } }) {
  return (
    <svg viewBox={`0 0 ${page.w} ${page.h}`} role="img" aria-label={label} className={className}>
      <style>{FACES}</style>
      {shapes.map(draw)}
    </svg>
  );
}

/** Парақты PDF етіп жүктейді: қаріп пен логотип сайттың өзінен алынады. */
export async function savePdf(shapes: Shape[], title: string, file: string, subject?: string, page = PAGE) {
  const get = async (p: string) => { const r = await fetch(asset(p)); if (!r.ok) throw new Error(p); return new Uint8Array(await r.arrayBuffer()); };
  const faces = [...new Set(shapes.flatMap((s) => (s.k === "text" ? [s.face] : [])))], srcs = [...new Set(shapes.flatMap((s) => (s.k === "img" ? [s.src] : [])))];
  const all = async (keys: string[], path: (k: string) => string) => Object.fromEntries(await Promise.all(keys.map(async (k) => [k, await get(path(k))] as const)));
  const [fonts, images, logo] = await Promise.all([all(faces, (f) => fileOf(f as Face)), all(srcs, (x) => x), get("/brand/hisi.png")]);
  const bytes = await certPdf(shapes, { fonts, images, logo }, { title, subject }, page);
  const url = URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: "application/pdf" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = file;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

const downloadPdf = (cert: Cert, name: string, links: CertLinks) => savePdf(certShapes(cert, name, links), `HiSi · ${cert.code}`, `HiSi-${cert.code}.pdf`);

/* Демо нұсқада (және олимпиада дипломында) аты-жөні тек осы құрылғыда: localStorage, ол жабық болса жадта. Серверге жіберілмейді. */
const names = new Map<string, string>();
const nameSubs = new Set<() => void>();
const readName = (key: string) => { if (names.has(key)) return names.get(key)!; try { return localStorage.getItem(key) ?? ""; } catch { return ""; } };
export function useCertName(key: string): [string, (v: string) => void] {
  const value = useSyncExternalStore((f) => { nameSubs.add(f); return () => { nameSubs.delete(f); }; }, () => readName(key), () => "");
  const set = useCallback((v: string) => {
    names.set(key, v);
    try { if (v.trim()) localStorage.setItem(key, v); else localStorage.removeItem(key); } catch { /* сақталмаса да, осы бетте көрінеді */ }
    nameSubs.forEach((f) => f());
  }, [key]);
  return [value, set];
}

/** Демо нұсқада сертификат осы құрылғыдағы нәтижеден жасалады, оны тексеруге болмайды. */
function localCert(p: Profile, id: string): Cert | null {
  const i = p.ubt.findIndex((x) => x.id === id);
  const x = p.ubt[i];
  if (!x?.rows) return null;
  return { code: `HST-${certDate(x.at).slice(-4)}-DEMO-${id.slice(0, 4).toUpperCase().padEnd(4, "0")}`, at: x.at, title: null, nick: p.nick, attempt: p.ubt.length - i, correct: x.correct, total: x.total, ms: x.ms, passed: x.passed, rows: x.rows };
}

/** Аты-жөнін бір рет растау: сертификатқа жазылған соң өзгермейді, келесі сынаққа есте қалады. */
export function NameForm<T>({ name, onName, send, onDone }: { name: string; onName: (v: string) => void; send: (name: string) => Promise<Result<T>>; onDone: (x: T) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(null);
    const r = await send(name.trim());
    setBusy(false);
    if (r.ok) onDone(r.data); else setError(r.error);
  };
  return (
    <form onSubmit={submit} className="mt-6 space-y-4">
      <Field label="Толық аты-жөнің" hint="Жеке куәліктегідей жаз. Растаған соң бұл сертификатта өзгермейді. Басқа оқушыларға көрінбейді.">{(fid) => <Input id={fid} value={name} required minLength={5} maxLength={80} autoComplete="name" onChange={(e) => onName(e.target.value)} />}</Field>
      {error && <p role="alert" className="font-bold text-bad">{error}</p>}
      <Button type="submit" size="lg" className="w-full" disabled={busy}>{busy ? "Сақталып жатыр…" : "Растап, сертификатты алу"}</Button>
    </form>
  );
}

/** Оқушының сертификат беті: парақ, аты-жөні, PDF. Сайтта аты-жөнін сервер сақтайды, демода ол тек құрылғыда. */
export function CertScreen({ id }: { id: string }) {
  const p = useProfile();
  const ready = useReady();
  const [remote, setRemote] = useState<{ own?: OwnCert; error?: string }>({});
  const [typed, setTyped] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [localName, keep] = useCertName(`historica:certname:${p.id}`);

  useEffect(() => {
    if (!SERVER) return;
    let stop = false, n = 0;
    let t: ReturnType<typeof setTimeout> | undefined;
    const go = async () => {
      const r = await api<OwnCert>(`/ubt/cert?session=${encodeURIComponent(id)}`);
      if (stop) return;
      if (r.ok) return setRemote({ own: r.data });
      // Сынақ жаңа ғана біткен болса, нәтиже кезекте тұрып, серверге әлі жетпеуі мүмкін
      if ((r.status === 404 || r.status === 0) && n++ < 12) { t = setTimeout(go, 1500); return; }
      setRemote({ error: r.error });
    };
    void go();
    return () => { stop = true; clearTimeout(t); };
  }, [id]);

  const local = useMemo(() => (SERVER ? null : localCert(p, id)), [p, id]);
  const own = remote.own;
  const cert = SERVER ? own?.cert : local;
  const name = !SERVER ? localName : own?.state === "ready" ? own.name : own?.state === "name" ? typed ?? own.name : "";
  const links = useMemo<CertLinks | null>(() => (cert ? (SERVER ? { site: location.origin, verify: `${location.origin}/cert/${cert.code}` } : { site: HOME, verify: HOME }) : null), [cert]);

  const save = async () => {
    if (!cert || !links) return;
    if (!PDF_READY) { toast("PDF сайттың толық нұсқасында жүктеледі: historica-platform.vercel.app"); return; }
    setBusy(true);
    try { await downloadPdf(cert, name, links); } catch { toast("PDF жасалмады. Қайталап көр.", "bad"); } finally { setBusy(false); }
  };

  if (!cert || !links) {
    if (remote.error || (!SERVER && ready)) return <div className="page py-6"><Empty title="Сертификат ашылмады" text={remote.error ?? "Бұл сынақтың нәтижесі осы құрылғыда табылмады."} action={<ButtonLink href="/play">Ойындарға оралу</ButtonLink>} /></div>;
    return <div className="page grid gap-6 pt-2 pb-16 lg:grid-cols-[minmax(0,1fr)_340px]"><Skeleton className="aspect-[794/1123] w-full rounded-card" /><Skeleton className="h-[420px] rounded-hero" /></div>;
  }
  return (
    <div className="page pt-2 pb-16">
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-10">
        <aside className="rounded-hero bg-mist p-6 sm:p-7 lg:sticky lg:top-[100px] lg:order-2">
          <p className="text-[15px] font-bold text-muted">{cert.title ?? "Жаттығу сынағы"} · {certDate(cert.at)}</p>
          <h1 className="face mt-1 text-[34px] leading-[1.05]">Сертификат</h1>
          <p className="tabular mt-2 text-[17px] font-bold">{cert.correct} / {cert.total} ұпай</p>
          <p className="tabular mt-0.5 text-[15px] text-muted">{cert.code}</p>
          {own?.state === "name" && <NameForm name={name} onName={setTyped} send={(v) => api<OwnCert>("/ubt/cert", { method: "POST", body: { session: id, name: v } })} onDone={(x) => setRemote({ own: x })} />}
          {own?.state === "ready" && <p className="mt-5 text-[16.5px] leading-snug">Аты-жөнің: <b>{own.name}</b></p>}
          {!SERVER && <Field label="Сертификаттағы аты-жөнің" hint="Міндетті емес. Тек осы құрылғыда сақталады, серверге жіберілмейді. Бос қалса, бүркеншік атың жазылады." className="mt-6">{(fid) => <Input id={fid} value={name} maxLength={60} autoComplete="name" placeholder={p.nick} onChange={(e) => keep(e.target.value)} />}</Field>}
          <div className="mt-6 grid gap-2.5">
            {own?.state !== "name" && <Button size="lg" onClick={() => void save()} disabled={busy}><Download size={20} strokeWidth={2.4} aria-hidden />{busy ? "PDF жасалып жатыр…" : "PDF жүктеу"}</Button>}
            <ButtonLink href="/play" size="lg" variant="outline">Ойындарға оралу</ButtonLink>
          </div>
          <p className="mt-5 text-[14.5px] leading-relaxed text-muted">{SERVER ? "QR кодты сканерлеген адам сертификаттың шын екенін тексере алады. Тексеру бетінде тек ойын атың мен нәтижең көрінеді." : "Демо нұсқада сертификат тек осы құрылғыда жасалады, оны QR арқылы тексеру мүмкін емес."} Бұл — HISTORICA платформасының сынағы, ресми ҰБТ құжаты емес.</p>
        </aside>
        <div className="overflow-hidden rounded-card bg-white shadow-[0_12px_40px_rgb(20_16_58/0.12)] ring-1 ring-line"><CertSheet cert={cert} name={name} links={links} className="block h-auto w-full" /></div>
      </div>
    </div>
  );
}

/** QR кодтан ашылатын тексеру беті. Тек бүркеншік ат пен нәтиже көрсетіледі. */
export function CertCheckScreen({ cert, error, code, links }: { cert: Cert | null; error: string | null; code: string; links: CertLinks }) {
  return (
    <div className="paper min-h-dvh bg-mist">
      <header className="page flex h-[80px] items-center justify-between gap-4">
        <Link href="/" aria-label="HiSi басты беті"><Logo /></Link>
        <ButtonLink href="/" variant="outline">Сайтқа өту</ButtonLink>
      </header>
      <main className="page pb-16">
        {cert ? (
          <div className="mx-auto max-w-[860px]">
            <section className="mb-6 flex items-start gap-4 rounded-hero bg-white p-6 sm:p-7">
              <BadgeCheck size={40} strokeWidth={2.2} className="shrink-0 text-ok" aria-hidden />
              <div>
                <h1 className="face text-[clamp(26px,3vw,34px)] leading-[1.08]">Сертификат тексерілді</h1>
                <p className="mt-2 text-[17px] leading-relaxed">Бұл сертификатты HISTORICA платформасы {certDate(cert.at)} берген{cert.title ? <>. Сынақ: <b>{cert.title}</b></> : null}. Оқушы: <b>{cert.nick}</b>. Нәтижесі: <b className="tabular">{cert.correct} / {cert.total} ұпай</b>.</p>
                <p className="mt-2 text-[15px] leading-relaxed text-muted">Бұл платформаның сынақ тесті, ресми ҰБТ нәтижесі емес. Тексеру бетінде оқушының шын аты-жөні көрсетілмейді.</p>
              </div>
            </section>
            <div className="overflow-hidden rounded-card bg-white ring-1 ring-line"><CertSheet cert={cert} name="" links={links} className="block h-auto w-full" /></div>
          </div>
        ) : <Empty title="Сертификат табылмады" text={error ?? `«${code}» нөмірлі сертификат жоқ. Нөмірді тексеріп, қайта көр.`} action={<ButtonLink href="/">Басты бетке</ButtonLink>} />}
      </main>
    </div>
  );
}
