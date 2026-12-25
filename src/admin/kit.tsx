"use client";
/** Әкімші мен менеджер беттеріне ортақ бөлшектер: дерек жүктеу, кесте, іздеу, парақтау, байланыс ұяшығы, файлға сақтау. */
import { ChevronLeft, ChevronRight, Download, LockOpen, PhoneCall, Search } from "lucide-react";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/form";
import { Badge, Card, Empty } from "@/components/ui/primitives";
import { toast } from "@/components/ui/toast";
import { SERVER } from "@/lib/env";
import { kzClock, kzDay } from "@/lib/olympiad";
import { api } from "@/lib/remote";
import { isAutoNick } from "@/lib/kz";
import { type Contact, type LeadDetail, type LeadRow, PHONE_WHY } from "@/lib/report";
import { cn } from "@/lib/utils";
import { weekSpan } from "@/lib/weekly";

export const PAGE = 50;

export const Head = ({ title, text, aside }: { title: string; text?: string; aside?: ReactNode }) => <div className="mb-7 flex flex-wrap items-end justify-between gap-4"><div><h1 className="t-section text-[clamp(30px,3.2vw,44px)]">{title}</h1>{text && <p className="mt-1.5 max-w-[74ch] text-muted">{text}</p>}</div>{aside}</div>;
export const Local = () => <Empty mood="book" title="Бұл бөлім сайтта жұмыс істейді" text="Оқушылардың деректері серверде сақталады. Демо нұсқада бұл бөлім жоқ." />;

/** Серверден жүктеу. Мекенжайы ауысса, ескі жауап жаңасының орнына түспейді. */
export function useLoad<T>(path: string | null) {
  const [x, setX] = useState<{ path: string | null; data: T | null; err: string | null }>({ path: null, data: null, err: null });
  const turn = useRef(0);
  const load = useCallback(async () => {
    if (!SERVER || path === null) return;
    const n = ++turn.current;
    const r = await api<T>(path);
    if (n !== turn.current) return;
    setX((old) => (r.ok ? { path, data: r.data, err: null } : { path, data: old.path === path ? old.data : null, err: r.error }));
  }, [path]);
  useEffect(() => { void load(); }, [load]);
  const set = (data: T) => setX({ path, data, err: null });
  /** Бір жолды экранда бірден өзгерту: қатар кеткен екі сақтау бірін-бірі баспайды. */
  const edit = (f: (old: T) => T) => setX((old) => (old.data === null ? old : { ...old, data: f(old.data) }));
  return { data: x.path === path ? x.data : null, err: x.path === path ? x.err : null, load, set, edit };
}

/* ───────────── Уақыт пен атаулар (Алматы уақыты) ───────────── */

const kz = (t: number) => new Date(t + 5 * 3_600_000).toISOString();
/** 24.12.2026 */
export const day = (t: number | null) => { if (t === null) return "—"; const [y, m, d] = kz(t).slice(0, 10).split("-"); return `${d}.${m}.${y}`; };
/** 24.12.2026, 14:05 */
export const stamp = (t: number | null) => (t === null ? "—" : `${day(t)}, ${kzClock(t)}`);
/** «22 желтоқсан – 28 желтоқсан» */
export const weekText = (week: string) => { const { from, to } = weekSpan(week); return `${kzDay(from)} – ${kzDay(to)}`; };
export const today = () => kz(Date.now()).slice(0, 10);

/** Файл серверде жиналады: онда құқық қайта тексеріліп, экспорт журналға жазылады. */
export async function exportCsv(path: string, body: unknown, name: string) {
  const r = await api<{ csv: string }>(path, { method: "POST", body });
  if (!r.ok) { toast(r.error, "bad"); return; }
  const url = URL.createObjectURL(new Blob([r.data.csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url; a.download = `${name}-${today()}.csv`; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function ExportButton({ n, run }: { n: number; run: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  return <Button variant="outline" disabled={!n || busy} onClick={() => { setBusy(true); void run().finally(() => setBusy(false)); }}><Download size={17} aria-hidden />{busy ? "Дайындалып жатыр…" : `Excel-ге жүктеу (${n})`}</Button>;
}

/* ───────────── Кесте ───────────── */

export const Find = ({ value, onChange, hint = "Оқушының аты" }: { value: string; onChange: (v: string) => void; hint?: string }) => (
  <label className="relative min-w-[220px] flex-1"><span className="sr-only">Іздеу</span><Search size={19} aria-hidden className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-muted" /><Input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={hint} className="pl-11" /></label>
);
export const hit = (q: string, ...fields: (string | null)[]) => { const s = q.trim().toLocaleLowerCase("kk"); return !s || fields.some((x) => !!x && x.toLocaleLowerCase("kk").includes(s)); };

/** Кең кесте телефонда өз қорабының ішінде жылжиды, бет жылжымайды. */
export function Table({ label, head, min, children }: { label: string; head: string[]; min: number; children: ReactNode }) {
  return (
    <Card className="rounded-card p-0">
      <div role="region" aria-label={label} tabIndex={0} className="overflow-x-auto rounded-card">
        <table className="w-full text-left text-[15px]" style={{ minWidth: min }}>
          <thead className="text-[14px] text-muted"><tr>{head.map((h) => <th key={h} scope="col" className="px-4 py-3.5 font-bold whitespace-nowrap">{h}</th>)}</tr></thead>
          <tbody>{children}</tbody>
        </table>
      </div>
    </Card>
  );
}
export const Td = ({ children, className }: { children: ReactNode; className?: string }) => <td className={cn("px-4 py-3", className)}>{children}</td>;
/** Жолдың кез келген жерін басса, карточка ашылады. Пернетақтамен атауындағы батырма арқылы. */
export function Row({ onOpen, tone, children }: { onOpen?: () => void; tone?: string; children: ReactNode }) {
  return <tr onClick={onOpen ? (e) => { if (!(e.target as HTMLElement).closest("a,button,input,select,label")) onOpen(); } : undefined} className={cn("border-t border-line align-top", onOpen && "cursor-pointer transition-colors hover:bg-soft/60", tone)}>{children}</tr>;
}
/** Оқушының аты. Сайт өзі қойған ойын аты («Тарихшы 1234») менеджерге керек емес, сондықтан шықпайды. */
export const Who = ({ name, nick, grade, onOpen, children }: { name: string | null; nick: string | null; grade?: string; onOpen: () => void; children?: ReactNode }) => {
  const under = [!name ? "Есімі жазылмаған" : grade ? null : nick && !isAutoNick(nick) && nick !== name ? nick : null, grade].filter(Boolean).join(" · ");
  return <Td className={grade ? "min-w-[150px]" : "min-w-[170px]"}><button type="button" onClick={onOpen} className="block min-h-11 text-left font-bold hover:text-violet hover:underline">{name ?? nick ?? "Оқушы"}{under && <span className="block text-[14px] font-normal text-muted">{under}</span>}</button>{children}</Td>;
};

export function Pager({ n, page, onPage }: { n: number; page: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(n / PAGE));
  if (pages < 2) return null;
  const at = Math.min(page, pages - 1);
  return <div className="mt-4 flex items-center justify-center gap-2"><Button variant="ghost" size="icon" aria-label="Алдыңғы бет" disabled={!at} onClick={() => onPage(at - 1)}><ChevronLeft size={19} /></Button><span className="tabular text-[15px]">{at + 1} / {pages}</span><Button variant="ghost" size="icon" aria-label="Келесі бет" disabled={at >= pages - 1} onClick={() => onPage(at + 1)}><ChevronRight size={19} /></Button></div>;
}
export const pageOf = <T,>(rows: T[], page: number) => { const at = Math.min(page, Math.max(0, Math.ceil(rows.length / PAGE) - 1)); return rows.slice(at * PAGE, (at + 1) * PAGE); };

/** Жоғарыдағы сандар. id берілсе, сан сүзгі батырмасына айналады. */
export function Tiles<T extends string>({ items, value, onPick }: { items: { id: T; label: string; n: number | string }[]; value?: T; onPick?: (id: T) => void }) {
  return (
    <ul className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
      {items.map((x) => {
        const inside = <><span className="face tabular block text-[30px] leading-tight">{x.n}</span><span className="mt-0.5 block text-[14.5px] leading-snug">{x.label}</span></>;
        const on = value === x.id;
        return <li key={x.id}>{onPick ? <button type="button" aria-pressed={on} onClick={() => onPick(x.id)} className={cn("size-full rounded-[24px] px-5 py-4 text-left transition-colors", on ? "bg-ink text-white" : "bg-mist hover:bg-soft")}>{inside}</button> : <div className="size-full rounded-[24px] bg-mist px-5 py-4">{inside}</div>}</li>;
      })}
    </ul>
  );
}

/* ───────────── Байланыс ───────────── */

/** Қоңырау батырмасы. Әр басқанда келісім мен нөмірді сервер қайта тексереді: рұқсат қайтарылса, қоңырау ашылмайды. */
export function CallButton({ user, onDone }: { user: string; onDone?: () => void }) {
  const [busy, setBusy] = useState(false);
  const call = async () => {
    setBusy(true);
    const r = await api<{ tel: string }>("/admin/leads", { method: "POST", body: { t: "call", user } });
    setBusy(false);
    if (r.ok) window.location.assign(r.data.tel); else toast(r.error, "bad");
    onDone?.();
  };
  return <Button size="sm" variant="soft" disabled={busy} onClick={() => void call()}><PhoneCall size={16} aria-hidden />Қоңырау шалу</Button>;
}
/** Видеосабақтар мен ойындарға рұқсат: бір басқанда ашылады, ал жабар алдында осы жердің өзінде қайта сұралады. */
export function AccessControl({ r, onDone, className }: { r: Pick<LeadRow, "id" | "access">; onDone: (x: LeadDetail) => void; className?: string }) {
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState(false);
  const set = async (on: boolean) => {
    setBusy(true);
    const x = await api<LeadDetail>("/admin/leads", { method: "POST", body: { t: "access", id: r.id, on } });
    setBusy(false); setAsk(false);
    if (!x.ok) { toast(x.error, "bad"); return; }
    toast(on ? "Сабақтар мен ойындар ашылды" : "Рұқсат жабылды");
    onDone(x.data);
  };
  if (r.access === null) return <div className={className}><Button size="sm" className="bg-violet hover:bg-brand-dark" disabled={busy} onClick={() => void set(true)}><LockOpen size={16} strokeWidth={2.4} aria-hidden />{busy ? "Ашылып жатыр…" : "Рұқсат беру"}</Button></div>;
  if (ask) return (
    <div className={className}>
      <p role="status" className="max-w-[156px] text-[14.5px] leading-snug font-bold">Рұқсатты жабасың ба? Прогресі сақталады.</p>
      <div className="mt-2 flex gap-1"><Button size="sm" variant="danger" disabled={busy} onClick={() => void set(false)}>{busy ? "Жабылып жатыр…" : "Иә, жабу"}</Button><Button size="sm" variant="ghost" disabled={busy} onClick={() => setAsk(false)}>Жоқ</Button></div>
    </div>
  );
  return (
    <div className={className}>
      <span className="flex items-center gap-1"><Badge tone="ok">Ашық</Badge><Button size="sm" variant="ghost" onClick={() => setAsk(true)} aria-label="Рұқсатты жабу">Жабу</Button></span>
      <span className="tabular block text-[14px] whitespace-nowrap text-muted">{day(r.access)} ашылды</span>
    </div>
  );
}
export const ContactInfo = ({ c }: { c: Contact }) => (c.phone
  ? <><span className="tabular block font-bold whitespace-nowrap">{c.phone}</span><span className="block text-[14px] text-muted">{c.by === "parent" ? `Заңды өкілі: ${c.guardian ?? "аты жазылмаған"}` : "Хабарласуға келіскен"}</span></>
  : <span className="text-[14.5px] text-muted">{c.why ? PHONE_WHY[c.why] : "—"}</span>);
