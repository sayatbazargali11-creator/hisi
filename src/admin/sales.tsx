"use client";
/** Басқару панелі → «Тіркелгендер» мен «Сертификаттар»: менеджер мен әкімшіге. Прокторинг оқиғалары мұнда көрсетілмейді. */
import { Download, Send, UserRound } from "lucide-react";
import { type ReactNode, useDeferredValue, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/form";
import { Badge, Empty, Notice, Skeleton } from "@/components/ui/primitives";
import { toast } from "@/components/ui/toast";
import { type Cert, certShapes } from "@/lib/cert";
import { PDF_READY } from "@/lib/cert-pdf";
import { LEAD_STATUS, LEAD_STATUSES, type LeadStatus, VERDICT, VERDICTS, type Verdict } from "@/lib/course";
import { SERVER } from "@/lib/env";
import { clockText } from "@/lib/olympiad";
import { api } from "@/lib/remote";
import { DEVICE_DAYS, DEVICE_MANY } from "@/lib/device";
import type { CertAdminRow, LeadDetail, LeadRow } from "@/lib/report";
import { GRADES } from "@/lib/progress";
import { cn } from "@/lib/utils";
import { REVIEW_TEXT } from "@/lib/weekly";
import { savePdf } from "@/screens/cert";
import { Cards, type OpenCard } from "./cards";
import { CourseCerts } from "./course-certs";
import { AccessControl, CallButton, ContactInfo, ExportButton, Find, Head, Local, Pager, Row, Table, Td, Tiles, Who, exportCsv, hit, pageOf, stamp, useLoad, weekText } from "./kit";

/* ───────────── Тіркелген әр оқушы ───────────── */

type Patch = { status?: LeadStatus; verdict?: Verdict | null; note?: string };
interface Leads { list: LeadRow[]; managers: { id: string; name: string }[]; me: string }

/** Сертификаттары: толық тізімі оқушы карточкасында, PDF-і «Сертификаттар» бетінде. */
const certsText = (r: LeadRow) => (r.certs ? `${r.certs.n} сертификат` : "Жоқ");
const STATUS_TONE: Record<LeadStatus, string> = { new: "[&>select]:bg-[#fff1e6]! [&>select]:text-[#9a3412]!", contacted: "[&>select]:bg-ok-soft! [&>select]:text-ok!" };
const VERDICT_TONE: Record<Verdict, string> = { thinking: "[&>select]:bg-[#fff6d1]!", maybe: "[&>select]:bg-soft! [&>select]:text-brand-dark!", bought: "[&>select]:bg-ok-soft! [&>select]:text-ok!", has: "[&>select]:bg-[#dff5f5]!", other: "[&>select]:bg-mist!" };
const SMALL = "[&>select]:h-11! [&>select]:rounded-[14px]! [&>select]:pl-3.5! [&>select]:pr-10! [&>select]:text-[15px]! [&>select]:font-bold! [&>svg]:right-3!";

/** Түсініктеменің еркін жазбасы: терезе ашпай, осы жерде жазылады. Өрістен шыққанда не Enter басқанда сақталады. */
function NoteCell({ r, save }: { r: LeadRow; save: (x: Patch) => void }) {
  const [text, setText] = useState(r.note);
  const done = () => { const v = text.trim(); if (v !== r.note) save({ note: v }); };
  return <Input value={text} maxLength={1000} aria-label={`${r.name ?? "Оқушы"}: жазба`} placeholder="Жазба қосу" onChange={(e) => setText(e.target.value)} onBlur={done} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} className="mt-2 h-11! rounded-[14px]! text-[15px]!" />;
}

/** Аккаунтқа көп құрылғыдан кірілсе ғана шығатын белгі: түрлері оқушы карточкасында. */
const DeviceFlag = ({ r, className }: { r: LeadRow; className?: string }) => (r.device && r.device.many >= DEVICE_MANY ? <span className={cn("tabular block text-[14px] font-bold text-[#9a3412]", className)}>{DEVICE_DAYS} күнде {r.device.many} құрылғыдан кірген</span> : null);

type Save = (x: Patch) => void;
const StatusPick = ({ r, save, className }: { r: LeadRow; save: Save; className?: string }) => <Select aria-label={`${r.name ?? "Оқушы"}: қоңырау күйі`} value={r.status} onChange={(e) => save({ status: e.target.value as LeadStatus })} className={cn(SMALL, className, STATUS_TONE[r.status])}>{LEAD_STATUSES.map((s) => <option key={s} value={s}>{LEAD_STATUS[s]}</option>)}</Select>;
const VerdictPick = ({ r, save, className }: { r: LeadRow; save: Save; className?: string }) => <Select aria-label={`${r.name ?? "Оқушы"}: түсініктеме`} value={r.verdict ?? ""} onChange={(e) => save({ verdict: (e.target.value || null) as Verdict | null })} className={cn(SMALL, className, r.verdict && VERDICT_TONE[r.verdict])}><option value="">Түсініктеме таңда</option>{VERDICTS.map((v) => <option key={v} value={v}>{VERDICT[v]}</option>)}</Select>;

/** Телефондағы көрініс: кестені жылжытпай-ақ қоңырау шалып, белгі қоюға болады. */
function LeadItem({ r, due, save, onAccess, onOpen, onCall }: { r: LeadRow; due: boolean; save: Save; onAccess: (x: LeadDetail) => void; onOpen: () => void; onCall: () => void }) {
  return (
    <li className={cn("rounded-card p-5", due ? "bg-[#fff8e0]" : "bg-mist")}>
      <button type="button" onClick={onOpen} className="block min-h-11 w-full text-left"><span className="block text-[18px] font-extrabold">{r.name ?? r.nick ?? "Оқушы"}</span><span className="tabular block text-[15px] text-muted">{r.grade} · {stamp(r.registeredAt)}{r.name ? "" : " · есімі жазылмаған"}</span><DeviceFlag r={r} /></button>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3"><div><ContactInfo c={r.contact} /></div>{r.contact.phone && <CallButton user={r.userId} onDone={onCall} />}</div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 rounded-[20px] bg-white p-4"><b className="text-[15px]">Сабақтар мен ойындар</b><AccessControl r={r} onDone={onAccess} /></div>
      <div className="mt-4 grid gap-2.5"><StatusPick r={r} save={save} className="w-full" /><VerdictPick r={r} save={save} className="w-full" /></div>
      <NoteCell key={r.note} r={r} save={save} />
      <p className="tabular mt-3 text-[15px]">Сертификаты: <b>{certsText(r)}{r.certs && `, үздігі ${r.certs.got} / ${r.certs.max}`}</b></p>
      {r.callbackAt && <p className="tabular mt-1 text-[15px] font-bold">Қайта хабарласу: {stamp(r.callbackAt)}</p>}
    </li>
  );
}

export function AdminLeads() {
  const { data, err, load, edit } = useLoad<Leads>("/admin/leads");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [verdict, setVerdict] = useState("");
  const [access, setAccess] = useState("");
  const [grade, setGrade] = useState("");
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState<OpenCard>(null);
  const [now] = useState(() => Date.now());
  const find = useDeferredValue(q);
  if (!SERVER) return <Local />;
  const list = data?.list ?? [];
  const pick = <T,>(put: (v: T) => void) => (v: T) => { put(v); setPage(0); };
  const rows = list.filter((r) => (!status || r.status === status) && (!verdict || (verdict === "none" ? r.verdict === null : r.verdict === verdict)) && (!access || (access === "on") === (r.access !== null)) && (!grade || r.grade === grade) && hit(find, r.name, r.nick, r.contact.phone, r.note, r.mark))
    // Қайта қоңырау шалатын уақыты келгендер бірінші, қалғаны жаңасынан
    .sort((a, b) => Number((b.callbackAt ?? Infinity) <= now) - Number((a.callbackAt ?? Infinity) <= now) || b.registeredAt - a.registeredAt);
  const saved = (x: LeadDetail) => edit((d) => ({ ...d, list: d.list.map((l) => (l.id === x.row.id ? x.row : l)) }));
  const patch = async (id: string, x: Patch) => {
    // Таңдау бірден көрінеді, сервер қабылдамаса, тізім қайта жүктеледі
    const put = (row: Partial<LeadRow>) => edit((d) => ({ ...d, list: d.list.map((l) => (l.id === id ? { ...l, ...row } : l)) }));
    put(x);
    const r = await api<{ row: LeadRow }>("/admin/leads", { method: "POST", body: { t: "patch", id, ...x } });
    if (!r.ok) { toast(r.error, "bad"); void load(); return; }
    put(r.data.row);
    toast("Сақталды");
  };
  const n = (v: Verdict) => list.filter((r) => r.verdict === v).length;
  return (
    <>
      <Head title="Тіркелгендер" text="Тіркелген әр оқушы тізімге өзі түседі. «Рұқсат беру» батырмасын басқан соң ғана оқушыға видеосабақтар мен ойындар ашылады. Нөмір оқушының келісімі күшінде тұрғанда ғана көрінеді." aside={<ExportButton n={rows.length} run={() => exportCsv("/admin/leads", { t: "export", ids: rows.slice(0, 5000).map((r) => r.id) }, "hisi-tirkelgender")} />} />
      {err && <Notice tone="bad" className="mb-5">{err}</Notice>}
      {!data ? !err && <Skeleton className="h-[460px] rounded-card" /> : (
        <>
          <Tiles value={status === "new" ? "new" : status === "contacted" ? "contacted" : verdict || undefined} onPick={(id) => { setPage(0); if (id === "new" || id === "contacted") { setVerdict(""); setStatus(status === id ? "" : id); } else { setStatus(""); setVerdict(verdict === id ? "" : id); } }}
            items={[{ id: "new", label: LEAD_STATUS.new, n: list.filter((r) => r.status === "new").length }, { id: "contacted", label: LEAD_STATUS.contacted, n: list.filter((r) => r.status === "contacted").length }, { id: "thinking", label: VERDICT.thinking, n: n("thinking") }, { id: "maybe", label: VERDICT.maybe, n: n("maybe") }, { id: "bought", label: VERDICT.bought, n: n("bought") }, { id: "has", label: VERDICT.has, n: n("has") }]} />
          <div className="mb-4 flex flex-wrap gap-3">
            <Find value={q} onChange={pick(setQ)} hint="Аты, телефоны не видеодағы коды" />
            <Select aria-label="Сабақтар мен ойындарға рұқсаты" value={access} onChange={(e) => pick(setAccess)(e.target.value)} className="w-[236px] max-sm:w-full"><option value="">Рұқсат: барлығы</option><option value="off">Рұқсаты жоқ</option><option value="on">Рұқсаты бар</option></Select>
            <Select aria-label="Қоңырау күйі" value={status} onChange={(e) => pick(setStatus)(e.target.value)} className="w-[258px] max-sm:w-full"><option value="">Қоңырау: барлығы</option>{LEAD_STATUSES.map((s) => <option key={s} value={s}>{LEAD_STATUS[s]}</option>)}</Select>
            <Select aria-label="Түсініктеме" value={verdict} onChange={(e) => pick(setVerdict)(e.target.value)} className="w-[272px] max-sm:w-full"><option value="">Түсініктеме: барлығы</option>{VERDICTS.map((v) => <option key={v} value={v}>{VERDICT[v]}</option>)}<option value="none">Жазылмаған</option></Select>
            <Select aria-label="Сыныбы" value={grade} onChange={(e) => pick(setGrade)(e.target.value)} className="w-[206px] max-sm:w-full"><option value="">Барлық сынып</option>{GRADES.map((g) => <option key={g} value={g}>{g}</option>)}</Select>
          </div>
          {rows.length > 0 && <ul aria-label="Тіркелгендер тізімі" className="grid gap-3 lg:hidden">{pageOf(rows, page).map((r) => <LeadItem key={r.id} r={r} due={r.callbackAt !== null && r.callbackAt <= now} save={(x) => void patch(r.id, x)} onAccess={saved} onOpen={() => setOpen({ kind: "lead", id: r.id })} onCall={() => void load()} />)}</ul>}
          {!rows.length ? <Empty title={list.length ? "Ештеңе табылмады" : "Тізім бос"} text={list.length ? "Сүзгіні өзгертіп көр." : "Алғашқы оқушы тіркелгенде осында шығады."} /> : (
            <div className="max-lg:hidden"><Table label="Тіркелгендер кестесі" min={1060} head={["Оқушы", "Рұқсат", "Телефоны", "Қоңырау", "Түсініктеме", "Сертификаты"]}>
              {pageOf(rows, page).map((r) => (
                <Row key={r.id} onOpen={() => setOpen({ kind: "lead", id: r.id })} tone={r.callbackAt !== null && r.callbackAt <= now ? "bg-[#fff8e0]" : undefined}>
                  <Who name={r.name} nick={r.nick} grade={r.grade} onOpen={() => setOpen({ kind: "lead", id: r.id })}><span className="tabular mt-1 block text-[14px] text-muted">Тіркелді: <span className="whitespace-nowrap">{stamp(r.registeredAt)}</span><span className="block">{r.source}</span></span><DeviceFlag r={r} className="mt-1" /></Who>
                  <Td className="min-w-[160px] pr-1"><AccessControl r={r} onDone={saved} /></Td>
                  <Td className="pr-1"><ContactInfo c={r.contact} />{r.contact.phone && <span className="mt-2 block"><CallButton user={r.userId} onDone={() => void load()} /></span>}</Td>
                  <Td className="px-2"><StatusPick r={r} save={(x) => void patch(r.id, x)} className="w-[222px]" />{r.callbackAt && <span className="tabular mt-1.5 block text-[14px] font-bold">Қайта хабарласу: {stamp(r.callbackAt)}</span>}</Td>
                  <Td className="min-w-[210px] px-2"><VerdictPick r={r} save={(x) => void patch(r.id, x)} className="w-full" /><NoteCell key={r.note} r={r} save={(x) => void patch(r.id, x)} /></Td>
                  <Td className="tabular whitespace-nowrap">{r.certs ? <><span className="block font-bold">{certsText(r)}</span><span className="block text-[14px] text-muted">үздігі {r.certs.got} / {r.certs.max}</span></> : <span className="text-muted">Жоқ</span>}</Td>
                </Row>
              ))}
            </Table></div>
          )}
          <Pager n={rows.length} page={page} onPage={setPage} />
        </>
      )}
      <Cards open={open} onOpen={setOpen} onChange={() => void load()} />
    </>
  );
}
/* ───────────── Сертификаттар ───────────── */

const KINDS = { ubt: "Сынақ сертификаттары", course: "Видеокурс сертификаттары" } as const;

export function AdminCerts() {
  const [kind, setKind] = useState<keyof typeof KINDS>("ubt");
  if (!SERVER) return <Local />;
  const pick = <div role="group" aria-label="Сертификат түрі" className="mb-5 flex flex-wrap gap-2">{(Object.keys(KINDS) as (keyof typeof KINDS)[]).map((k) => <button key={k} type="button" aria-pressed={k === kind} onClick={() => setKind(k)} className={cn("min-h-11 rounded-full px-5 text-[15.5px] font-bold transition-colors", k === kind ? "bg-ink text-white" : "bg-mist hover:bg-soft")}>{KINDS[k]}</button>)}</div>;
  return kind === "ubt" ? <UbtCerts pick={pick} /> : <><Head title="Сертификаттар" text="Видеокурстың барлық сабағын аяқтаған оқушылар. Сертификат өзі беріледі, PDF оқушы аты-жөнін растаған соң дайын болады." />{pick}<CourseCerts /></>;
}

function UbtCerts({ pick }: { pick: ReactNode }) {
  const { data, err, load } = useLoad<{ list: CertAdminRow[] }>("/admin/certs");
  const [q, setQ] = useState("");
  const [week, setWeek] = useState("");
  const [state, setState] = useState("");
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState<OpenCard>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const find = useDeferredValue(q);
  const list = data?.list ?? [];
  const weeks = [...new Set(list.flatMap((r) => (r.week ? [r.week] : [])))].sort().reverse();
  const rows = list.filter((r) => (!week || r.week === week) && (!state || (state === "ready" ? r.ready : state === "call" ? r.contact.phone !== null : r.review === state)) && hit(find, r.name, r.nick, r.code));
  const pdf = async (code: string) => {
    if (!PDF_READY) return;
    setBusy(code);
    const r = await api<{ cert: Cert; name: string }>(`/admin/certs?code=${encodeURIComponent(code)}`);
    if (!r.ok) toast(r.error, "bad");
    else try { await savePdf(certShapes(r.data.cert, r.data.name, { site: location.origin, verify: `${location.origin}/cert/${r.data.cert.code}` }), `HiSi · ${code}`, `HiSi-${code}.pdf`); } catch { toast("PDF жасалмады. Қайталап көр.", "bad"); }
    setBusy(null);
  };
  return (
    <>
      <Head title="Сертификаттар" text="Сынақ тапсырған оқушылар. PDF оқушы сертификатын ашып, аты-жөнін жазған соң бірден дайын болады." aside={<ExportButton n={rows.length} run={() => exportCsv("/admin/certs", { codes: rows.slice(0, 5000).map((r) => r.code) }, "hisi-sertifikattar")} />} />
      {pick}
      {err && <Notice tone="bad" className="mb-5">{err}</Notice>}
      {!data ? !err && <Skeleton className="h-[460px] rounded-card" /> : (
        <>
          <div className="mb-4 flex flex-wrap gap-3">
            <Find value={q} onChange={(v) => { setQ(v); setPage(0); }} hint="Аты-жөні не сертификат нөмірі" />
            <Select aria-label="Сынақ аптасы" value={week} onChange={(e) => { setWeek(e.target.value); setPage(0); }} className="w-[290px] max-sm:w-full"><option value="">Барлық апта</option>{weeks.map((w) => <option key={w} value={w}>{weekText(w)}</option>)}</Select>
            <Select aria-label="Күйі" value={state} onChange={(e) => { setState(e.target.value); setPage(0); }} className="w-[250px] max-sm:w-full"><option value="">Кез келген күй</option><option value="ready">PDF дайын</option><option value="dq">{REVIEW_TEXT.dq}</option><option value="call">Хабарласуға келіскен</option></Select>
          </div>
          {!rows.length ? <Empty title="Сертификат табылмады" text={list.length ? "Сүзгіні өзгертіп көр." : "Оқушы апталық ҰБТ сынағын аяқтағанда сертификаты осында шығады."} /> : (
            <Table label="Сертификаттар кестесі" min={1360} head={["Аты-жөні", "Сынып", "Сынақ аптасы", "Ұпай", "Уақыты", "Нәтижесі", "PDF", "Телефоны", "Әрекет"]}>
              {pageOf(rows, page).map((r) => (
                <Row key={r.code} onOpen={() => setOpen({ kind: "student", id: r.userId })}>
                  <Who name={r.name} nick={r.nick} onOpen={() => setOpen({ kind: "student", id: r.userId })} />
                  <Td className="whitespace-nowrap">{r.grade}</Td>
                  <Td><span className="block min-w-[210px]">{r.week ? weekText(r.week) : "Жаттығу сынағы"}<span className="block text-[14px] text-muted">{r.title}</span></span></Td>
                  <Td className="tabular font-bold whitespace-nowrap">{r.got} / {r.max}</Td>
                  <Td className="tabular whitespace-nowrap">{stamp(r.at)}<span className="block text-[14px] text-muted">жұмсаған уақыты {clockText(r.ms)}</span></Td>
                  <Td><Badge tone={r.review === "dq" ? "bad" : "ok"}>{REVIEW_TEXT[r.review]}</Badge></Td>
                  <Td>{r.ready ? <Button size="sm" variant="outline" disabled={busy !== null} onClick={() => void pdf(r.code)}><Download size={16} aria-hidden />{busy === r.code ? "Жасалуда…" : "PDF"}</Button> : <span className="text-[14px] text-muted">{r.review === "dq" ? "Берілмейді" : "Оқушы әлі ашпаған"}</span>}<span className="tabular mt-1.5 block text-[13.5px] whitespace-nowrap text-muted">{r.code}</span></Td>
                  <Td><ContactInfo c={r.contact} /></Td>
                  <Td><span className="flex flex-wrap gap-2">{r.contact.phone && <CallButton user={r.userId} onDone={() => void load()} />}{r.contact.phone && r.lead && <Button size="sm" variant="outline" onClick={() => setOpen({ kind: "lead", id: r.lead! })}><Send size={16} aria-hidden />Қоңырау белгісі</Button>}<Button size="sm" variant="ghost" onClick={() => setOpen({ kind: "student", id: r.userId })}><UserRound size={16} aria-hidden />Карточкасы</Button></span></Td>
                </Row>
              ))}
            </Table>
          )}
          <Pager n={rows.length} page={page} onPage={setPage} />
        </>
      )}
      <Cards open={open} onOpen={setOpen} onChange={() => void load()} />
    </>
  );
}
