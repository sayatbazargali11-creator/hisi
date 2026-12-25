"use client";
/** Басқару панелі → «Оқушылар» кестесі және «Видеосабақтар» есебі. Екеуі де тек әкімшіге, телефонсыз. */
import { useDeferredValue, useMemo, useState } from "react";
import { Select } from "@/components/ui/form";
import { Badge, Empty, Notice, Skeleton } from "@/components/ui/primitives";
import { SERVER } from "@/lib/env";
import { LEAD_STATUS, VERDICT } from "@/lib/course";
import { type StudentRow, WATCH_STATES, type WatchReport, type WatchState } from "@/lib/report";
import { numbered } from "@/lib/videos";
import { fmtNum } from "@/lib/utils";
import { WEEK_GRADES } from "@/lib/weekly";
import { Cards, type OpenCard } from "./cards";
import { ExportButton, Find, Head, Local, Pager, Row, Table, Td, Tiles, Who, day, exportCsv, hit, pageOf, stamp, useLoad } from "./kit";

const WEEK = 7 * 86_400_000;
type FilterId = "all" | "new" | "none" | "seen" | "bought";
const FILTERS: { id: FilterId; label: string; ok: (r: StudentRow, now: number) => boolean }[] = [
  { id: "all", label: "Тіркелген", ok: () => true },
  { id: "new", label: "Соңғы 7 күнде", ok: (r, now) => r.createdAt > now - WEEK },
  { id: "none", label: "Видео ашпаған", ok: (r) => !r.opened },
  { id: "seen", label: "Сабақ көрген", ok: (r) => r.opened > 0 },
  { id: "bought", label: "Курсты алған", ok: (r) => r.verdict === "bought" },
];
const SORTS = {
  new: { label: "Жаңа тіркелген", key: (r: StudentRow) => r.createdAt }, last: { label: "Соңғы белсенді", key: (r: StudentRow) => r.lastAt ?? 0 }, watch: { label: "Көру пайызы жоғары", key: (r: StudentRow) => r.watch ?? -1 },
  xp: { label: "XP көп", key: (r: StudentRow) => r.xp }, ubt: { label: "ҰБТ нәтижесі жоғары", key: (r: StudentRow) => (r.ubt ? r.ubt.got / r.ubt.max : -1) },
};
type Sort = keyof typeof SORTS;
const Grades = ({ value, onChange }: { value: string; onChange: (v: string) => void }) => <Select aria-label="Сынып" value={value} onChange={(e) => onChange(e.target.value)} className="w-[200px] max-sm:w-full"><option value="">Барлық сынып</option>{WEEK_GRADES.map((g) => <option key={g} value={g}>{g}</option>)}</Select>;
const Dash = ({ children = "Дерек жоқ" }: { children?: string }) => <span className="text-[14px] text-muted">{children}</span>;

export function AdminStudents() {
  const { data, err, load } = useLoad<{ now: number; list: StudentRow[] }>("/admin/students");
  const [q, setQ] = useState("");
  const [f, setF] = useState<FilterId>("all");
  const [grade, setGrade] = useState("");
  const [sort, setSort] = useState<Sort>("new");
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState<OpenCard>(null);
  const find = useDeferredValue(q);
  const rows = useMemo(() => {
    const ok = FILTERS.find((x) => x.id === f)!.ok, key = SORTS[sort].key;
    return (data?.list ?? []).filter((r) => ok(r, data!.now) && (!grade || r.grade === grade) && hit(find, r.name, r.nick, r.id)).sort((a, b) => key(b) - key(a));
  }, [data, f, grade, find, sort]);
  if (!SERVER) return <Local />;
  const list = data?.list ?? [];
  return (
    <>
      <Head title="Оқушылар" text="Тіркелген әр оқушы, видео ашпағандар да. Жолды басса, жеке карточкасы мен оқиғалар тарихы ашылады." aside={<ExportButton n={rows.length} run={() => exportCsv("/admin/students", { t: "export", ids: rows.length === list.length ? null : rows.slice(0, 5000).map((r) => r.id) }, "hisi-oqushylar")} />} />
      {err && <Notice tone="bad" className="mb-5">{err}</Notice>}
      {!data ? !err && <Skeleton className="h-[460px] rounded-card" /> : (
        <>
          <Tiles value={f} onPick={(id) => { setF(id); setPage(0); }} items={FILTERS.map((x) => ({ id: x.id, label: x.label, n: fmtNum(list.filter((r) => x.ok(r, data.now)).length) }))} />
          <div className="mb-4 flex flex-wrap gap-3">
            <Find value={q} onChange={(v) => { setQ(v); setPage(0); }} hint="Аты не ID" />
            <Grades value={grade} onChange={(v) => { setGrade(v); setPage(0); }} />
            <Select aria-label="Реті" value={sort} onChange={(e) => setSort(e.target.value as Sort)} className="w-[240px] max-sm:w-full">{(Object.keys(SORTS) as Sort[]).map((x) => <option key={x} value={x}>{SORTS[x].label}</option>)}</Select>
          </div>
          {!rows.length ? <Empty title="Оқушы табылмады" text={list.length ? "Іздеу сөзін не сүзгіні өзгертіп көр." : "Әзірге ешкім тіркелмеген."} /> : (
            <Table label="Оқушылар кестесі" min={1640} head={["Оқушы", "ID", "Сынып", "Тіркелген күні", "Келу көзі", "Соңғы белсенділігі", "Ашылған сабақ", "Көру", "Тапсырма ұпайы", "XP", "ҰБТ", "Сертификат", "AI қалдығы", "Менеджердің белгісі"]}>
              {pageOf(rows, page).map((r) => (
                <Row key={r.id} onOpen={() => setOpen({ kind: "student", id: r.id })}>
                  <Who name={r.name} nick={r.nick} onOpen={() => setOpen({ kind: "student", id: r.id })} />
                  <Td className="tabular text-[14px] text-muted"><span title={r.id}>{r.id.slice(0, 8)}</span></Td>
                  <Td className="whitespace-nowrap">{r.grade}</Td>
                  <Td className="tabular whitespace-nowrap">{day(r.createdAt)}</Td>
                  <Td className="max-w-[180px] break-words">{r.source}</Td>
                  <Td className="tabular whitespace-nowrap">{r.lastAt ? stamp(r.lastAt) : <Dash />}</Td>
                  <Td className="tabular whitespace-nowrap">{r.opened ? <><b>{r.opened}</b> ашты, <b>{r.done}</b> аяқтады</> : <Dash>Ашпаған</Dash>}</Td>
                  <Td className="tabular">{!r.opened ? "0%" : r.watch === null ? <Dash /> : <b>{r.watch}%</b>}</Td>
                  <Td className="tabular whitespace-nowrap">{r.max ? `${r.got} / ${r.max}` : <Dash>Тапсырмаған</Dash>}</Td>
                  <Td className="tabular">{fmtNum(r.xp)}</Td>
                  <Td className="tabular whitespace-nowrap">{r.ubt ? `${r.ubt.got} / ${r.ubt.max}` : <Dash>Тапсырмаған</Dash>}</Td>
                  <Td className="tabular">{r.certs}</Td>
                  <Td className="tabular whitespace-nowrap">{r.ai.left} / {r.ai.max}</Td>
                  <Td className="whitespace-nowrap"><Badge tone={r.status === "new" ? "line" : "ok"}>{LEAD_STATUS[r.status]}</Badge>{r.verdict && <span className="mt-1 block text-[14px] font-bold">{VERDICT[r.verdict]}</span>}</Td>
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

/* ───────────── Видеосабақ есебі ───────────── */

export function AdminWatch() {
  const [lesson, setLesson] = useState("");
  const { data, err, load } = useLoad<WatchReport>(`/admin/students?watch=${lesson}`);
  const [state, setState] = useState<WatchState | "all">("all");
  const [q, setQ] = useState("");
  const [grade, setGrade] = useState("");
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState<OpenCard>(null);
  const find = useDeferredValue(q);
  if (!SERVER) return <Local />;
  const rows = (data?.rows ?? []).filter((r) => (state === "all" || r.state === state) && (!grade || r.grade === grade) && hit(find, r.name, r.nick));
  const groups = [...new Set((data?.lessons ?? []).map((l) => l.group))];
  const T = ({ t, state: s, need }: { t: number | null; state: WatchState; need: WatchState[] }) => <Td className="tabular whitespace-nowrap">{t ? stamp(t) : need.includes(s) ? <Dash /> : <Dash>—</Dash>}</Td>;
  return (
    <>
      <Head title="Видеосабақтар есебі" text="Пайыз ойналған қайталанбайтын секундтармен есептеледі: соңына секіру, кідіріс пен қайта көру оны өсірмейді. Аяқтау шегі — 90%." aside={<ExportButton n={rows.length && data?.lesson ? data.rows.length : 0} run={() => exportCsv("/admin/students", { t: "watch", lesson: data!.lesson }, "hisi-video-esebi")} />} />
      {err && <Notice tone="bad" className="mb-5">{err}</Notice>}
      {!data ? !err && <Skeleton className="h-[460px] rounded-card" /> : !data.lesson ? <Empty mood="book" title="Жарияланған сабақ жоқ" text="«Видеосабақтар» бөлімінде сабақ жарияланған соң есебі осында шығады." /> : (
        <>
          <div className="mb-5 flex flex-wrap gap-3">
            <Select aria-label="Сабақ" value={data.lesson} onChange={(e) => { setLesson(e.target.value); setPage(0); setState("all"); }} className="min-w-[260px] flex-1">{groups.map((g) => <optgroup key={g} label={g}>{data.lessons.filter((l) => l.group === g).map((l) => <option key={l.id} value={l.id}>{numbered(l.no, l.title)}</option>)}</optgroup>)}</Select>
            <Grades value={grade} onChange={(v) => { setGrade(v); setPage(0); }} />
          </div>
          <Tiles value={state === "all" ? undefined : state} onPick={(id) => { setState(id === state ? "all" : id); setPage(0); }} items={(Object.keys(WATCH_STATES) as WatchState[]).map((id) => ({ id, label: WATCH_STATES[id], n: fmtNum(data.counts[id]) }))} />
          <div className="mb-4 flex"><Find value={q} onChange={(v) => { setQ(v); setPage(0); }} /></div>
          {!rows.length ? <Empty title="Мұндай оқушы жоқ" text="Басқа күйді не сыныпты таңда." /> : (
            <Table label="Сабақты көру кестесі" min={1280} head={["Оқушы", "Сынып", "Күйі", "Көрді", "Бетін ашты", "Көруді бастады", "Жартылай көрді", "Аяқтады", "Тапсырма ұпайы"]}>
              {pageOf(rows, page).map((r) => (
                <Row key={r.userId} onOpen={() => setOpen({ kind: "student", id: r.userId })}>
                  <Who name={r.name} nick={r.nick} onOpen={() => setOpen({ kind: "student", id: r.userId })} />
                  <Td className="whitespace-nowrap">{r.grade}</Td>
                  <Td><Badge tone={r.state === "done" ? "ok" : r.state === "none" ? "line" : "soft"}>{WATCH_STATES[r.state]}</Badge></Td>
                  <Td className="tabular font-bold">{r.pct === null ? <Dash /> : `${r.pct}%`}</Td>
                  <T t={r.opened} state={r.state} need={["opened", "started", "half", "done"]} />
                  <T t={r.started} state={r.state} need={["started", "half", "done"]} />
                  <T t={r.half} state={r.state} need={["half", "done"]} />
                  <T t={r.done} state={r.state} need={["done"]} />
                  <Td className="tabular whitespace-nowrap">{r.max ? `${r.got} / ${r.max}` : <Dash>Тапсырмаған</Dash>}</Td>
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
