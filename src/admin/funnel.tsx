"use client";
/** Басқару панелі → «Аналитика»: тіркелуден курсқа дейінгі жол. Аты-жөні де, телефон да бұл бетке келмейді. */
import { useEffect, useRef, useState } from "react";
import { Field, Input, Select } from "@/components/ui/form";
import { Card, Notice, Skeleton } from "@/components/ui/primitives";
import { LEAD_FROM } from "@/lib/course";
import { SERVER } from "@/lib/env";
import { api } from "@/lib/remote";
import { type Analytics, type Filters, STEP_TITLE, rateText } from "@/lib/report";
import { cn, fmtNum } from "@/lib/utils";
import { WEEK_GRADES } from "@/lib/weekly";
import { Head, Local, Table, Td, today } from "./kit";

const back = (days: number) => new Date(Date.now() + 5 * 3_600_000 - days * 86_400_000).toISOString().slice(0, 10);

export function AdminFunnel() {
  const [f, setF] = useState<Filters>(() => ({ from: back(29), to: today(), grade: null, course: null, lesson: null, week: null, source: null, manager: null }));
  const [data, setData] = useState<Analytics | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const turn = useRef(0);
  useEffect(() => {
    if (!SERVER || !f.from || !f.to) return;
    const n = ++turn.current;
    void api<Analytics>("/admin/analytics", { method: "POST", body: f }).then((r) => { if (n !== turn.current) return; if (r.ok) { setData(r.data); setErr(null); } else setErr(r.error); });
  }, [f]);
  if (!SERVER) return <Local />;
  const o = data?.options;
  const pick = (k: keyof Filters, label: string, all: string, list: { id: string; title: string }[]) => (
    <Field key={k} label={label}>{(id) => <Select id={id} value={f[k] ?? ""} onChange={(e) => setF({ ...f, [k]: e.target.value || null })}><option value="">{all}</option>{list.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}</Select>}</Field>
  );
  const top = data?.funnel[0]?.n ?? 0;
  return (
    <>
      <Head title="Аналитика" text="Таңдалған кезеңде тіркелген бірегей оқушылардың жолы. Курсты алғаны менеджер қойған «Алды» белгісінен есептеледі." />
      <Card className="mb-6 rounded-card p-5 sm:p-6">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Тіркелген күні: басы">{(id) => <Input id={id} type="date" value={f.from} max={f.to} onChange={(e) => setF({ ...f, from: e.target.value })} />}</Field>
          <Field label="Тіркелген күні: соңы">{(id) => <Input id={id} type="date" value={f.to} min={f.from} onChange={(e) => setF({ ...f, to: e.target.value })} />}</Field>
          {pick("grade", "Сынып", "Барлық сынып", WEEK_GRADES.map((g) => ({ id: g, title: g })))}
          {pick("course", "Курс", "Барлық курс", o?.courses ?? [])}
          {pick("lesson", "Сабақ", "Барлық сабақ", o?.lessons ?? [])}
          {pick("week", "Сынақ аптасы", "Барлық апта", o?.weeks ?? [])}
          {pick("source", "Трафик көзі", "Барлық көз", (o?.sources ?? []).map((x) => ({ id: x.key, title: x.name })))}
          {pick("manager", "Менеджер", "Барлық менеджер", (o?.managers ?? []).map((x) => ({ id: x.id, title: x.name })))}
        </div>
      </Card>
      {err && <Notice tone="bad" className="mb-5">{err}</Notice>}
      {!data ? !err && <Skeleton className="h-[460px] rounded-card" /> : (
        <>
          <dl className="grid gap-4 lg:grid-cols-3">
            {([["Тіркелгендер", fmtNum(data.total), "таңдалған кезең мен сүзгі бойынша"], ["Курсқа қосылу батырмасын басқандар", rateText(data.applied, data.total), `${fmtNum(data.applied)} оқушы, тіркелгендердің үлесі`], ["Курсты алғандар", rateText(data.enrolled, data.total), `${fmtNum(data.enrolled)} оқушы, тіркелгендердің үлесі`]] as const).map(([k, v, note]) => (
              <div key={k} className="rounded-card bg-mist p-6"><dt className="text-[16px] font-bold">{k}</dt><dd className="face tabular mt-2 text-[44px] leading-none">{v}</dd><dd className="mt-2 text-[15px] text-muted">{note}</dd></div>
            ))}
          </dl>

          <Card className="mt-6 rounded-card p-5 sm:p-7">
            <h2 className="t-card">Қадамдық есеп</h2>
            <p className="mt-1 mb-6 max-w-[74ch] text-muted">Әр сатыда алдыңғы сатылардың бәрінен өткендер ғана саналады. Пайыз алдыңғы сатыдан есептеледі.</p>
            <ol className="space-y-5">
              {data.funnel.map((x, i) => {
                const prev = i ? data.funnel[i - 1].n : 0;
                return (
                  <li key={x.key}>
                    <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-0.5">
                      <span className="text-[17px] font-bold">{i + 1}. {STEP_TITLE[x.key]}</span>
                      <span className="tabular text-[16px]"><b className="text-[19px]">{fmtNum(x.n)}</b>{i > 0 && <span className="text-muted"> · {prev ? `алдыңғысының ${rateText(x.n, prev)}` : "Дерек жоқ"}</span>}</span>
                    </div>
                    <div className="h-3 overflow-hidden rounded-full bg-(--track)" aria-hidden><div className="h-full rounded-full bg-(--bar) transition-[width] duration-500 ease-out-soft" style={{ width: `${top ? (x.n / top) * 100 : 0}%` }} /></div>
                  </li>
                );
              })}
            </ol>
          </Card>

          <h2 className="t-section mt-10 mb-1 text-[28px]">Батырма қай бетте басылды</h2>
          <p className="mb-4 max-w-[74ch] text-muted">Курсқа қосылу батырмасын басқан оқушылар (қазір ол Telegram-ға апарады), бұрынғы өтінімдер де осында. «Тікелей» — видео мен тапсырма сатыларынан өтпей, бірден басқандар. Олар қадамдық есепте емес, осы жерде саналады.</p>
          <Table label="Батырма басылған беттер" min={560} head={["Бет", "Батырманы басқан оқушы", "Оның ішінде тікелей"]}>
            {data.from.map((x) => <tr key={x.key} className="border-t border-line"><Td className="font-bold">{LEAD_FROM[x.key]}</Td><Td className="tabular">{fmtNum(x.n)}</Td><Td className="tabular">{fmtNum(x.direct)}</Td></tr>)}
          </Table>

          <h2 className="t-section mt-10 mb-4 text-[28px]">Трафик көздері</h2>
          {!data.sources.length ? <Notice>Бұл кезеңде тіркелген оқушы жоқ.</Notice> : <Table label="Трафик көздері" min={680} head={["Көзі", "Тіркелген", "Батырманы басқан", "Курсты алған"]}>
            {data.sources.map((x) => <tr key={x.key} className="border-t border-line"><Td className="font-bold">{x.name}</Td><Td className="tabular">{fmtNum(x.n)}</Td><Td className="tabular">{fmtNum(x.applied)} · {rateText(x.applied, x.n)}</Td><Td className="tabular">{fmtNum(x.enrolled)} · {rateText(x.enrolled, x.n)}</Td></tr>)}
          </Table>}

          <h2 className="t-section mt-10 mb-4 text-[28px]">Видеосабақтар</h2>
          {!data.lessons.length ? <Notice>Жарияланған сабақ жоқ.</Notice> : <Table label="Видеосабақтар" min={760} head={["Сабақ", "Бетін ашты", "Көруді бастады", "Аяқтады", "Орташа көру"]}>
            {data.lessons.map((x) => <tr key={x.id} className="border-t border-line"><Td className="font-bold">{x.title}</Td><Td className="tabular">{fmtNum(x.opened)}</Td><Td className="tabular">{fmtNum(x.started)}</Td><Td className="tabular">{fmtNum(x.finished)}</Td><Td className={cn("tabular", x.watch === null && "text-muted")}>{x.watch === null ? "Дерек жоқ" : `${x.watch}%`}</Td></tr>)}
          </Table>}
        </>
      )}
    </>
  );
}
