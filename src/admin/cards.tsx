"use client";
/** Оқушының жеке карточкасы (оқиғалар тарихымен) және менеджер карточкасы: байланыс, қоңырау күйі, түсініктеме. */
import { BookOpenCheck, CirclePlay, ClipboardList, FileBadge, type LucideIcon, PhoneCall, Send, UserRound } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, Field, Input, Select, Textarea } from "@/components/ui/form";
import { Badge, Notice, Skeleton } from "@/components/ui/primitives";
import { toast } from "@/components/ui/toast";
import { LEAD_FROM, LEAD_STATUS, LEAD_STATUSES, type LeadFrom, type LeadStatus, VERDICT, VERDICTS, type Verdict, preferText } from "@/lib/course";
import { isAutoNick, ofThem } from "@/lib/kz";
import { fromKzInput, kzInput } from "@/lib/olympiad";
import { api } from "@/lib/remote";
import { DEVICE_DAYS, deviceNames } from "@/lib/device";
import { LEAD_EVENT, type LeadDetail, type LeadEvent, type LeadRow, type StudentDetail, type TimelineKind, WATCH_STATES } from "@/lib/report";
import { numbered } from "@/lib/videos";
import { cn, fmtNum } from "@/lib/utils";
import { REVIEW_TEXT } from "@/lib/weekly";
import { AccessControl, CallButton, ContactInfo, stamp, useLoad } from "./kit";

export type OpenCard = { kind: "student" | "lead"; id: string } | null;

/** Екі карточканың бірінен біріне өтуге болады, терезелер бірінің үстіне бірі ашылмайды. */
export function Cards({ open, onOpen, onChange }: { open: OpenCard; onOpen: (x: OpenCard) => void; onChange?: () => void }) {
  if (!open) return null;
  return open.kind === "student" ? <StudentCard key={open.id} id={open.id} onOpen={onOpen} /> : <LeadCard key={open.id} id={open.id} onOpen={onOpen} onChange={onChange} />;
}

const Part = ({ title, children }: { title: string; children: ReactNode }) => <section className="mt-8"><h3 className="mb-3 text-[19px] font-bold">{title}</h3>{children}</section>;
const Facts = ({ list }: { list: [string, ReactNode][] }) => <dl className="grid gap-x-6 gap-y-3.5 rounded-[24px] bg-mist p-5 sm:grid-cols-2 lg:grid-cols-3">{list.map(([k, v]) => <div key={k}><dt className="text-[14px] text-muted">{k}</dt><dd className="mt-0.5 font-bold break-words">{v}</dd></div>)}</dl>;

/* ───────────── Оқушы карточкасы ───────────── */

const KIND: Record<TimelineKind, { icon: LucideIcon; tone: string }> = {
  account: { icon: UserRound, tone: "bg-ink text-white" }, video: { icon: CirclePlay, tone: "bg-violet text-white" }, tasks: { icon: BookOpenCheck, tone: "bg-teal text-ink" },
  ubt: { icon: ClipboardList, tone: "bg-blue text-white" }, lead: { icon: Send, tone: "bg-sun text-ink" }, consent: { icon: PhoneCall, tone: "bg-soft text-violet" },
};

function StudentCard({ id, onOpen }: { id: string; onOpen: (x: OpenCard) => void }) {
  const { data: d, err, load } = useLoad<StudentDetail>(`/admin/students?id=${id}`);
  const [n, setN] = useState(30);
  const r = d?.row;
  const name = r ? r.name ?? r.nick : "Оқушы";
  return (
    <Dialog open wide onOpenChange={(v) => !v && onOpen(null)} title={name} text={r ? [!isAutoNick(r.nick) && r.name ? r.nick : null, r.grade, d.region].filter(Boolean).join(" · ") : undefined}>
      {err ? <Notice tone="bad">{err}</Notice> : !d || !r ? <Skeleton className="h-72 rounded-card" /> : (
        <>
          <Facts list={[
            ["Оқушы ID-сі", <span key="id" className="text-[14px] break-all">{r.id}</span>], ["Тіркелді", stamp(r.createdAt)], ["Келу көзі", r.source], ["Соңғы белсенділігі", stamp(r.lastAt)], ["Сабақтар мен ойындар", r.access ? "Ашық" : "Жабық"],
            ["Қоңырау", LEAD_STATUS[r.status]], ["Түсініктеме", r.verdict ? VERDICT[r.verdict] : "Жазылмаған"], ["Видеосабақ", `Ашқан: ${r.opened} · аяқтаған: ${r.done}`], ["Орташа көру", r.watch === null ? "Дерек жоқ" : `${r.watch}%`], ["Тапсырма ұпайы", r.max ? `${r.got} / ${r.max}` : "Дерек жоқ"],
            ["XP", fmtNum(r.xp)], ["ҰБТ сынағы, үздігі", r.ubt ? `${r.ubt.got} / ${r.ubt.max}` : "Тапсырмаған"], ["Сертификат", r.certs], ["HiSi AI, осы апта", r.ai.left ? `${r.ai.max} сұрақтың ${ofThem(r.ai.left)} қалды` : `${r.ai.max} сұрақ түгел пайдаланылды`],
          ]} />
          <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-3 rounded-[24px] border-2 border-line p-5">
            <div className="min-w-[200px] flex-1"><ContactInfo c={d.contact} /></div>
            {d.contact.phone && <CallButton user={id} onDone={() => void load()} />}
            {d.lead && <Button size="sm" variant="outline" onClick={() => onOpen({ kind: "lead", id: d.lead! })}><Send size={16} aria-hidden />Қоңырау белгісі</Button>}
          </div>

          <Part title="Видеосабақтар">
            {!d.lessons.length ? <p className="text-muted">Жарияланған сабақ жоқ.</p> : <ul className="divide-y border-y">{d.lessons.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center gap-x-4 gap-y-1.5 py-3">
                <span className="min-w-[220px] flex-1"><b className="block leading-snug">{numbered(l.no, l.title)}</b><span className="text-[14px] text-muted">{l.group}{l.last ? ` · соңғы рет ${stamp(l.last)}` : ""}</span></span>
                <span className="tabular text-[15px]">{l.state === "none" ? "" : l.pct === null ? "Дерек жоқ" : `${l.pct}%`}{l.max ? ` · тапсырма ${l.got} / ${l.max}` : ""}</span>
                <Badge tone={l.state === "done" ? "ok" : l.state === "none" ? "line" : "soft"}>{WATCH_STATES[l.state]}</Badge>
              </li>
            ))}</ul>}
          </Part>

          <Part title="Апталық ҰБТ сынақтары">
            {!d.ubt.length ? <p className="text-muted">Апталық сынақ тапсырмаған.</p> : <ul className="divide-y border-y">{d.ubt.map((x) => <li key={x.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3"><span className="min-w-[220px] flex-1"><b className="block">{x.title}</b><span className="text-[14px] text-muted">{x.no}-әрекет · {stamp(x.at)}</span></span><b className="tabular">{x.got === null ? "Аяқталмаған" : `${x.got} / ${x.max}`}</b>{x.review === "dq" && <Badge tone="bad">{REVIEW_TEXT.dq}</Badge>}{x.cert && <span className="tabular flex items-center gap-1.5 text-[14px] text-muted"><FileBadge size={16} aria-hidden />{x.cert}</span>}</li>)}</ul>}
          </Part>

          <Part title="Оқиғалар тарихы">
            <ol className="space-y-3">{d.timeline.slice(0, n).map((x, i) => { const { icon: Icon, tone } = KIND[x.kind]; return <li key={i} className="flex gap-3.5"><span className={cn("grid size-9 shrink-0 place-items-center rounded-full", tone)}><Icon size={17} strokeWidth={2.3} aria-hidden /></span><span><b className="block leading-snug">{x.title}</b>{x.text && <span className="block text-[15px]">{x.text}</span>}<span className="tabular block text-[14px] text-muted">{stamp(x.at)}</span></span></li>; })}</ol>
            {d.timeline.length > n && <Button variant="outline" size="sm" className="mt-4" onClick={() => setN(n + 60)}>Бұрынғысын көрсету ({d.timeline.length - n})</Button>}
          </Part>
        </>
      )}
    </Dialog>
  );
}

/* ───────────── Менеджер карточкасы ───────────── */

export const fromText = (page: string | null) => (page === null ? "—" : LEAD_FROM[page as LeadFrom] ?? (page === "signup" ? "Тіркелу" : page));
const eventText = (e: LeadEvent) => [e.page && fromText(e.page), e.source, e.kind === "status" ? LEAD_STATUS[e.detail as LeadStatus] ?? e.detail : e.kind === "verdict" ? VERDICT[e.detail as Verdict] ?? "Алынып тасталды" : e.kind === "apply" ? preferText(e.detail) : e.detail].filter(Boolean).join(" · ");

function LeadCard({ id, onOpen, onChange }: { id: string; onOpen: (x: OpenCard) => void; onChange?: () => void }) {
  const { data, err, load, set } = useLoad<LeadDetail>(`/admin/leads?id=${id}`);
  const r = data?.row;
  const name = r?.name ?? r?.nick ?? "Оқушы";
  return (
    <Dialog open wide onOpenChange={(v) => !v && onOpen(null)} title={name} text={r?.grade}>
      {err ? <Notice tone="bad">{err}</Notice> : !data || !r ? <Skeleton className="h-72 rounded-card" /> : (
        <>
          <Facts list={[
            ["Есімі", r.name ?? "Жазылмаған"], ["Сыныбы", r.grade], ["Тіркелді", stamp(r.registeredAt)], ["Соңғы белсенділігі", stamp(r.lastAt)], ["Келу көзі", r.source],
            ["Сертификаты", r.certs ? `${r.certs.n}, үздігі ${r.certs.got} / ${r.certs.max}` : "Жоқ"],
            ["Қазіргі құрылғысы", r.device ? `${r.device.label}, ${stamp(r.device.since)} кірген` : "Дерек жоқ"], [`${DEVICE_DAYS} күнде кірген құрылғылары`, r.device ? `${r.device.many}: ${deviceNames(r.device.seen)}` : "Дерек жоқ"], ["Видеодағы жеке коды", r.mark],
          ]} />
          <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-3 rounded-[24px] border-2 border-line p-5">
            <div className="min-w-[200px] flex-1"><ContactInfo c={r.contact} />{r.calledAt && <span className="block text-[14px] text-muted">Соңғы қоңырау: {stamp(r.calledAt)}</span>}</div>
            {r.contact.phone && <CallButton user={r.userId} onDone={() => { void load(); onChange?.(); }} />}
            <Button size="sm" variant="outline" onClick={() => onOpen({ kind: "student", id: r.userId })}><UserRound size={16} aria-hidden />Оқушы карточкасы</Button>
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-[24px] border-2 border-line p-5">
            <div className="min-w-[200px] flex-1"><b className="block">Видеосабақтар мен ойындар</b><span className="block text-[15px] text-muted">{r.access === null ? "Оқушыға жабық. Курс алған соң рұқсат бер." : "Оқушыға ашық."}</span></div>
            <AccessControl r={r} onDone={(x) => { set(x); onChange?.(); }} />
          </div>
          <LeadForm key={r.updatedAt} r={r} managers={data.managers} onSaved={(x) => { set(x); onChange?.(); }} />
          <Part title="Байланыс тарихы">
            <ol className="space-y-3.5">{data.events.map((e, i) => <li key={i} className="border-l-4 border-soft pl-4"><b className="block leading-snug">{LEAD_EVENT[e.kind] ?? e.kind}</b>{eventText(e) && <span className="block text-[15px] break-words">{eventText(e)}</span>}<span className="tabular block text-[14px] text-muted">{stamp(e.at)}{e.by ? ` · ${e.by}` : ""}</span></li>)}</ol>
          </Part>
        </>
      )}
    </Dialog>
  );
}

function LeadForm({ r, managers, onSaved }: { r: LeadRow; managers: { id: string; name: string }[]; onSaved: (x: LeadDetail) => void }) {
  const first = r.callbackAt ? kzInput(r.callbackAt) : { date: "", time: "" };
  const [f, setF] = useState({ status: r.status, verdict: (r.verdict ?? "") as Verdict | "", note: r.note, manager: r.managerId ?? "", date: first.date, time: first.time });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const save = async () => {
    const at = f.date ? fromKzInput(f.date, f.time || "10:00") : null;
    if (at !== null && Number.isNaN(at)) { setErr("Кейін хабарласу күні мен уақытын дұрыс жаз."); return; }
    setBusy(true); setErr(null);
    const x = await api<LeadDetail>("/admin/leads", { method: "POST", body: { t: "patch", id: r.id, ...(f.status !== r.status ? { status: f.status } : {}), ...(f.verdict !== (r.verdict ?? "") ? { verdict: f.verdict || null } : {}), ...(f.note !== r.note ? { note: f.note } : {}), ...(f.manager !== (r.managerId ?? "") ? { managerId: f.manager || null } : {}), ...(at !== r.callbackAt ? { callbackAt: at } : {}) } });
    setBusy(false);
    if (!x.ok) { setErr(x.error); return; }
    toast("Сақталды"); onSaved(x.data);
  };
  // Менеджер кейін қызметтен кетсе де, карточкадағы аты көрініп тұрады
  const team = r.managerId && !managers.some((m) => m.id === r.managerId) ? [...managers, { id: r.managerId, name: r.manager ?? "Бұрынғы қызметкер" }] : managers;
  return (
    <Part title="Менеджердің белгісі">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Қоңырау">{(id) => <Select id={id} value={f.status} onChange={(e) => setF({ ...f, status: e.target.value as LeadStatus })}>{LEAD_STATUSES.map((s) => <option key={s} value={s}>{LEAD_STATUS[s]}</option>)}</Select>}</Field>
        <Field label="Түсініктеме">{(id) => <Select id={id} value={f.verdict} onChange={(e) => setF({ ...f, verdict: e.target.value as Verdict | "" })}><option value="">Таңда</option>{VERDICTS.map((v) => <option key={v} value={v}>{VERDICT[v]}</option>)}</Select>}</Field>
        <Field label="Менеджері" className="sm:col-span-2">{(id) => <Select id={id} value={f.manager} onChange={(e) => setF({ ...f, manager: e.target.value })}><option value="">Тағайындалмаған</option>{team.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select>}</Field>
        <Field label="Кейін хабарласу күні" hint={r.contact.phone ? undefined : "Хабарласуға келісімі жоқ: уақыт қойылмайды."}>{(id) => <Input id={id} type="date" value={f.date} disabled={!r.contact.phone} onChange={(e) => setF({ ...f, date: e.target.value })} />}</Field>
        <Field label="Уақыты">{(id) => <Input id={id} type="time" value={f.time} disabled={!r.contact.phone || !f.date} onChange={(e) => setF({ ...f, time: e.target.value })} />}</Field>
        <Field label="Жазба" className="sm:col-span-2">{(id) => <Textarea id={id} value={f.note} maxLength={1000} onChange={(e) => setF({ ...f, note: e.target.value })} />}</Field>
      </div>
      {err && <Notice tone="bad" className="mt-4">{err}</Notice>}
      <Button className="mt-4" disabled={busy} onClick={() => void save()}>{busy ? "Сақталуда…" : "Сақтау"}</Button>
    </Part>
  );
}
