"use client";
/** Басқару панелі → «Курс және бөлімдер»: бөлімдердің қосқышы, шақыру мәтіні, AI мен бонус шегі. */
import { type ReactNode, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, Switch, Textarea } from "@/components/ui/form";
import { Card, Notice, Skeleton } from "@/components/ui/primitives";
import { toast } from "@/components/ui/toast";
import { BUY_TEXT, type Buy, DEFAULT_OFFER, type Offer, offerSchema, whatsappLink } from "@/lib/course";
import { SERVER } from "@/lib/env";
import { showPhone } from "@/lib/phone";
import { api, reloadContent } from "@/lib/remote";
import { SECTIONS, type SectionId, type Sections } from "@/lib/sections";
import { Head, Local, useLoad } from "./kit";

interface Setup { offer: Offer; buy: Buy | null; sections: Sections; limits: { bonusMb: number }; bonus: { was: number; add: number; min: number; max: number } }

export function AdminCourse() {
  const { data, err, set } = useLoad<Setup>("/admin/course");
  if (!SERVER) return <Local />;
  return (
    <>
      <Head title="Курс және бөлімдер" text="HISTORICA курсына шақыру мәтіні, HiSi AI шегі және уақытша жабық бөлімдер." />
      {err ? <Notice tone="bad">{err}</Notice> : !data ? <Skeleton className="h-[460px] rounded-card" /> : (
        <div className="grid gap-6">
          <SectionsForm x={data} onSaved={set} />
          <OfferForm x={data} onSaved={set} />
          <LimitForm x={data} onSaved={set} />
        </div>
      )}
    </>
  );
}

type Part = { x: Setup; onSaved: (x: Setup) => void };
function useSave(onSaved: (x: Setup) => void) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const save = async (body: unknown, text: string) => {
    setBusy(true); setErr(null);
    const r = await api<Setup>("/admin/course", { method: "PUT", body });
    setBusy(false);
    if (!r.ok) { setErr(r.error); return; }
    toast(text); onSaved(r.data); void reloadContent();
  };
  return { busy, err, setErr, save };
}
const Block = ({ title, text, children }: { title: string; text: string; children: ReactNode }) => <Card className="rounded-card p-5 sm:p-7"><h2 className="t-card">{title}</h2><p className="mt-1 mb-6 max-w-[74ch] text-muted">{text}</p>{children}</Card>;

/* ───────────── Бөлімдер ───────────── */

function SectionsForm({ x, onSaved }: Part) {
  const { busy, err, save } = useSave(onSaved);
  const flip = (id: SectionId, on: boolean) => void save({ sections: { ...x.sections, [id]: on } }, `«${SECTIONS.find((s) => s.id === id)!.title}» ${on ? "қосылды" : "жабылды"}`);
  return (
    <Block title="Уақытша жабық бөлімдер" text="Әрқайсысы бөлек қосылады, басқаларына әсер етпейді. Жабық бөлімнің сілтемелері жасырылады, беті мен API-і ашылмайды. Коды мен оқушылардың тарихы сақталады.">
      <ul className="grid gap-3 sm:grid-cols-2">{SECTIONS.map((s) => <li key={s.id} className="flex items-center gap-4 rounded-[24px] bg-white px-5 py-4"><span className="flex-1"><b className="block">{s.title}</b><span className="block text-[14.5px] text-muted">{s.text}</span></span><span className="text-[14.5px] font-bold">{x.sections[s.id] ? "Ашық" : "Жабық"}</span><Switch checked={x.sections[s.id]} disabled={busy} label={`${s.title} бөлімі`} onChange={(v) => flip(s.id, v)} /></li>)}</ul>
      {err && <Notice tone="bad" className="mt-5">{err}</Notice>}
    </Block>
  );
}

/* ───────────── Шақыру ───────────── */

function OfferForm({ x, onSaved }: Part) {
  const [f, setF] = useState({ ...x.offer, whatsapp: showPhone(x.offer.whatsapp), aiWeekly: String(x.offer.aiWeekly) });
  const { busy, err, setErr, save } = useSave(onSaved);
  const submit = () => {
    const r = offerSchema.safeParse({ ...f, aiWeekly: f.aiWeekly === "" ? NaN : Number(f.aiWeekly) });
    if (!r.success) { const i = r.error.issues[0]; setErr(i.path[0] === "aiWeekly" ? "Апталық шекті 0 мен 200 арасындағы бүтін сан етіп жаз." : i.message); return; }
    void save({ offer: { ...r.data } }, "Шақыру сақталды");
  };
  const link = whatsappLink(x.offer.whatsapp, "");
  const saved = "inline-flex min-h-11 items-center px-3 font-bold text-violet underline-offset-4 hover:underline";
  return (
    <Block title="Курсқа шақыру" text="Доступы жоқ оқушыға «Курсты Telegram-да алу» батырмасы, лендингте билет шығады. Доступы ашылған соң олар жоғалып, видеосабақтың астында «WhatsApp-қа жазу» батырмасы пайда болады.">
      {!x.buy && <Notice className="mb-5">Telegram-да сату қазір тоқтап тұр: лендингте билет көрінбейді, доступы жоқ оқушыға {link ? "WhatsApp батырмасы шығады" : "ешқандай батырма шықпайды"}. Сатуды қосу үшін ботқа /link пен Kaspi сілтемесін жаз не төменге Telegram мекенжайын қой.</Notice>}
      {!link && <Notice className="mb-5">WhatsApp сілтемесі қойылмаған: доступы ашық оқушыға сабақ бетінде WhatsApp батырмасы шықпайды.</Notice>}
      <div className="grid gap-5 lg:grid-cols-2">
        <Field label="WhatsApp сілтемесі" hint="Видеосабақтың астында шығады. Мысалы: https://wa.me/77071234567. Нөмірдің өзін жазсаң да болады. Топтың не wa.link сілтемесі де жарайды." className="lg:col-span-2">{(id) => <Input id={id} value={f.whatsapp} inputMode="url" autoComplete="off" placeholder="https://wa.me/77071234567" onChange={(e) => setF({ ...f, whatsapp: e.target.value })} />}</Field>
        <Field label="Тақырыбы" className="lg:col-span-2">{(id) => <Input id={id} value={f.title} maxLength={80} onChange={(e) => setF({ ...f, title: e.target.value })} />}</Field>
        <Field label="Мәтіні" hint={x.buy && f.text.trim() === DEFAULT_OFFER.text ? `Батырма Telegram-ға апаратындықтан, оқушыға қазір мынау көрінеді: «${BUY_TEXT}» Осында өз мәтініңді жазсаң, соныкі шығады.` : undefined} className="lg:col-span-2">{(id) => <Textarea id={id} value={f.text} maxLength={400} onChange={(e) => setF({ ...f, text: e.target.value })} />}</Field>
        <Field label="Курсты сататын Telegram" hint="Бос тұрса, батырма HiSi ботына апарады. Арнаға апарғың келсе, соның мекенжайын жаз.">{(id) => <Input id={id} value={f.telegram} placeholder="@hisi_arna" onChange={(e) => setF({ ...f, telegram: e.target.value })} />}</Field>
        <Field label="HiSi AI: бір оқушыға аптасына неше сұрақ" hint="Дүйсенбі 00:00-де жаңарады (Алматы). Қызметкерлерге бұл шек жоқ.">{(id) => <Input id={id} type="number" min={0} max={200} value={f.aiWeekly} onChange={(e) => setF({ ...f, aiWeekly: e.target.value })} />}</Field>
      </div>
      {err && <Notice tone="bad" className="mt-5">{err}</Notice>}
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <Button disabled={busy} onClick={submit}>Шақыруды сақтау</Button>
        {link && <a href={link} target="_blank" rel="noopener noreferrer" className={saved}>WhatsApp сілтемесін ашып көру</a>}
        {x.buy && <a href={x.buy.href} target="_blank" rel="noopener noreferrer" className={saved}>Telegram сілтемесін ашып көру</a>}
      </div>
    </Block>
  );
}

/* ───────────── Бонус шегі ───────────── */

function LimitForm({ x, onSaved }: Part) {
  const [v, setV] = useState(String(x.limits.bonusMb));
  const { busy, err, setErr, save } = useSave(onSaved);
  const submit = () => { const n = Number(v); if (!Number.isInteger(n) || n < x.bonus.min || n > x.bonus.max) { setErr(`${x.bonus.min} мен ${x.bonus.max} арасындағы бүтін сан жаз.`); return; } void save({ limits: { bonusMb: n } }, "Шек сақталды"); };
  return (
    <Block title="Бонус файл мен материалдың шегі" text={`Бұрын бір файл ${x.bonus.was} МБ-қа дейін болатын, оған ${x.bonus.add} МБ қосылды. Осы бір сан клиентте, серверде, жүктеу арнасында және қоймада бірдей тексеріледі.`}>
      <div className="flex flex-wrap items-end gap-3"><Field label="Бір файл, МБ" className="w-[180px]">{(id) => <Input id={id} type="number" min={x.bonus.min} max={x.bonus.max} value={v} onChange={(e) => setV(e.target.value)} />}</Field><Button size="lg" disabled={busy || v === String(x.limits.bonusMb)} onClick={submit}>Сақтау</Button></div>
      {err && <Notice tone="bad" className="mt-5">{err}</Notice>}
    </Block>
  );
}
