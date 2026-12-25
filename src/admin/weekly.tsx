"use client";
/**
 * Басқару панелі → «ҰБТ → Апталық сынақтар». Сұрақтарды, дұрыс жауаптарды, балл мен түсіндірмелерді әкімші өзі енгізеді, автоматты құрастыру жоқ.
 * Тапсырма редакторы олимпиаданікімен ортақ. Басталған әрекеттің нұсқасы өзгермейді: түзету жаңа нұсқа ашады.
 */
import { Archive, ArrowLeft, Ban, CopyPlus, Eye, Lock, Plus, Send, Trash2, Undo2 } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Check, Dialog, Field, Input, Segmented, Select, Textarea } from "@/components/ui/form";
import { Badge, Card, Empty, Notice, Skeleton } from "@/components/ui/primitives";
import { toast } from "@/components/ui/toast";
import { SERVER } from "@/lib/env";
import { KIND, OLYMP_KINDS, type Task, clockText, countOf, fromKzInput, kzClock, kzInput, kzWhen, maxScore, tasksSchema } from "@/lib/olympiad";
import { api } from "@/lib/remote";
import { type VideosHome, numbered } from "@/lib/videos";
import { DAY, endOfWeek, nextWeek, weekStart } from "@/lib/week";
import { cn } from "@/lib/utils";
import { REVIEW_TEXT, WEEK_EVENT, WEEK_GRADES, type WeekAdmin, type WeekAdminCard, type WeekEntry, type WeekEventKind, type WeekTopic, isTechnical, statusText, weekSchema } from "@/lib/weekly";
import { blank } from "./game-fields";
import { Head, Local, Table, Td, day, useLoad, weekText } from "./kit";
import { Preview, TaskEditor, issueText } from "./olympiad";

const toneOf = (s: string) => (s === "Ашық" ? "ok" : s === "Нобай" ? "line" : s === "Жоспарланған" ? "soft" : "mist") as "ok" | "line" | "soft" | "mist";

export function AdminWeekly() {
  const [open, setOpen] = useState<string | null>(null);
  if (!SERVER) return <Local />;
  return open ? <Detail key={open} id={open === "new" ? null : open} onOpen={setOpen} onClose={() => setOpen(null)} /> : <List onOpen={setOpen} />;
}

function List({ onOpen }: { onOpen: (id: string) => void }) {
  const { data, err } = useLoad<{ now: number; list: WeekAdminCard[] }>("/admin/weekly");
  const [old, setOld] = useState(false);
  const all = data?.list ?? [];
  const list = all.filter((w) => old || w.status !== "archived");
  const hidden = all.length - all.filter((w) => w.status !== "archived").length;
  return (
    <>
      <Head title="Апталық сынақтар" text="Сұрақтарды өзің енгізіп, аптасы мен уақытын қойып жариялайсың. Уақыты келгенде сынақ өзі ашылады, біткенде өзі жабылады." aside={<Button onClick={() => onOpen("new")}><Plus size={17} aria-hidden />Жаңа сынақ</Button>} />
      {err ? <Notice tone="bad">{err}</Notice> : !data ? <Skeleton className="h-[260px] rounded-card" /> : !all.length ? <Empty mood="book" title="Әзірге сынақ жоқ" text="Жарияланбайынша оқушылар «Осы аптаның сынағы әлі жарияланбады» деген жазуды көреді." action={<Button onClick={() => onOpen("new")}><Plus size={17} aria-hidden />Жаңа сынақ</Button>} /> : (
        <>
          <ul className="grid gap-2.5">{list.map((w) => {
            const s = statusText(w, data.now);
            return (
              <li key={w.id}><button type="button" onClick={() => onOpen(w.id)} className="flex w-full flex-wrap items-center gap-x-5 gap-y-2.5 rounded-card bg-mist p-4 text-left transition-colors hover:bg-soft sm:p-5">
                <span className="min-w-[240px] flex-1"><span className="block text-[18px] leading-snug font-bold">{w.title}</span><span className="mt-0.5 block text-[15px] text-muted">{weekText(w.week)} · {kzWhen(w.openAt)} – {kzWhen(w.closeAt)}</span></span>
                <span className="tabular text-[15px]">{w.size} сұрақ · {w.minutes} мин · {w.count} оқушы</span>
                <Badge tone={toneOf(s)}>{s}</Badge>
              </button></li>
            );
          })}</ul>
          {hidden > 0 && <Button variant="ghost" size="sm" className="mt-4" onClick={() => setOld(!old)}><Archive size={16} aria-hidden />{old ? "Мұрағатты жасыру" : `Мұрағатты көрсету (${hidden})`}</Button>}
        </>
      )}
    </>
  );
}

function Detail({ id, onOpen, onClose }: { id: string | null; onOpen: (id: string) => void; onClose: () => void }) {
  const { data: w, err, load, set } = useLoad<WeekAdmin>(id ? `/admin/weekly/${id}` : null);
  const [tab, setTab] = useState<"edit" | "results" | null>(null);
  const at = tab ?? (w?.entries.length ? "results" : "edit");
  return (
    <>
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <Button variant="ghost" size="sm" onClick={onClose}><ArrowLeft size={17} aria-hidden />Барлық сынақ</Button>
        {w && <Segmented label="Бөлім" value={at} onChange={setTab} items={[{ id: "edit", label: "Сұрақтар мен мерзімі" }, { id: "results", label: `Нәтижелер · ${w.entries.length}` }]} />}
      </div>
      {err ? <Notice tone="bad">{err}</Notice> : id && !w ? <Skeleton className="h-[460px] rounded-card" /> : at === "results" && w ? <Results w={w} onChange={set} /> : <Editor key={w ? `${w.status}:${w.version}` : "new"} w={w} onSaved={set} onReload={load} onOpen={onOpen} onClose={onClose} />}
    </>
  );
}

/* ───────────── Редактор ───────────── */

/** Тапсырма мен оның тақырыбы бірге жүреді: реті ауысса да, өшірілсе де, тақырып адаспайды. */
interface Item { key: number; t: Task; topic: string; video: string }
let serial = 0;
const itemOf = (t: Task, x?: WeekTopic): Item => ({ key: ++serial, t, topic: x?.title ?? "", video: x?.video ?? "" });
const mondayOf = (d: string) => (/^\d{4}-\d{2}-\d{2}$/.test(d) ? weekStart(Date.parse(`${d}T12:00:00+05:00`)) : "");
const sundayOf = (week: string) => kzInput(endOfWeek(week) - DAY).date;

function blankForm() {
  const week = weekStart(nextWeek(Date.now()));
  return { title: "", note: "", week, d1: week, t1: "09:00", d2: sundayOf(week), t2: "23:00", minutes: "40", attempts: "1", grades: [] as (typeof WEEK_GRADES)[number][] };
}
function formOf({ meta: m }: WeekAdmin) {
  const a = kzInput(m.openAt), b = kzInput(m.closeAt);
  return { title: m.title, note: m.note, week: m.week, d1: a.date, t1: a.time, d2: b.date, t2: b.time, minutes: String(m.minutes), attempts: String(m.attempts), grades: m.grades };
}
type Move = "publish" | "draft" | "close" | "archive" | "copy" | "remove";
const ASK: Partial<Record<Move, { title: string; text: string; go: string; bad?: boolean }>> = {
  publish: { title: "Сынақты жариялаймыз ба?", text: "Басталу уақыты келгенде сынақ оқушыларға ашылады. Уақыты келмесе, «Жоспарланған» болып тұрады.", go: "Жариялау" },
  draft: { title: "Нобайға қайтарамыз ба?", text: "Оқушылар сынақты көрмейді. Сұрақтары мен баптауы сақталады.", go: "Нобайға қайтару" },
  close: { title: "Сынақты қазір жабамыз ба?", text: "Жаңа әрекет ашылмайды. Бастап қойған оқушы өз уақытын толық пайдаланып, нәтижесін алады.", go: "Жабу", bad: true },
  archive: { title: "Мұрағатқа жібереміз бе?", text: "Нәтижелер мен сертификаттар сақталады. Мұрағаттағы сынақ өзгермейді, бірақ келесі аптаға көшіруге болады.", go: "Мұрағатқа" },
  remove: { title: "Сынақты өшіреміз бе?", text: "Сынақ сұрақтарымен бірге өшеді. Бұл әрекетті қайтару мүмкін емес.", go: "Өшіру", bad: true },
};
const DONE: Record<Move, string> = { publish: "Жарияланды", draft: "Нобайға қайтарылды", close: "Сынақ жабылды", archive: "Мұрағатқа жіберілді", copy: "Келесі аптаға көшірілді: енді түзетіп, жарияла", remove: "Сынақ өшірілді" };

function Editor({ w, onSaved, onReload, onOpen, onClose }: { w: WeekAdmin | null; onSaved: (w: WeekAdmin) => void; onReload: () => Promise<void>; onOpen: (id: string) => void; onClose: () => void }) {
  const [m, setM] = useState(() => (w ? formOf(w) : blankForm()));
  const [items, setItems] = useState<Item[]>(() => (w?.tasks ?? []).map((t, i) => itemOf(t, w?.topics[i])));
  const [dirty, setDirty] = useState(!w);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState<Move | null>(null);
  const [preview, setPreview] = useState(false);
  const videos = useLoad<VideosHome>("/videos");
  const lessons = useMemo(() => (videos.data?.topics ?? []).map((t) => ({ group: t.card.title, list: t.lessons })), [videos.data]);
  const stat = useMemo(() => new Map(w?.stats.map((x) => [x.n, x.avg]) ?? []), [w]);
  const status = w ? statusText({ status: w.status, openAt: w.meta.openAt, closeAt: w.meta.closeAt }, w.now) : "Жаңа нобай";
  const editable = w?.status !== "archived";
  const tasks = items.map((x) => x.t);
  const patch = (x: Partial<typeof m>) => { setM({ ...m, ...x }); setDirty(true); };
  const change = (x: Item[]) => { setItems(x); setDirty(true); };
  const put = (key: number, x: Partial<Item>) => change(items.map((y) => (y.key === key ? { ...y, ...x } : y)));
  const move = (i: number, d: number) => { const j = i + d; if (j < 0 || j >= items.length) return; const n = [...items]; [n[i], n[j]] = [n[j], n[i]]; change(n); };
  const lessonName = (id: string) => lessons.flatMap((g) => g.list).find((l) => l.id === id)?.title ?? "";
  const setWeek = (d: string) => { const week = mondayOf(d); if (week) patch({ week, d1: week, d2: sundayOf(week) }); };

  /** Сақталса, сынақтың id-ін қайтарады. */
  const save = async (): Promise<string | null> => {
    const meta = weekSchema.safeParse({ title: m.title, note: m.note, week: m.week, openAt: fromKzInput(m.d1, m.t1), closeAt: fromKzInput(m.d2, m.t2), minutes: Number(m.minutes || NaN), attempts: Number(m.attempts || NaN), grades: m.grades });
    if (!meta.success) {
      const x = meta.error.issues[0], at = String(x.path[0]);
      setError(x.code === "invalid_type" ? { openAt: "Басталу күні мен уақытын толтыр.", closeAt: "Аяқталу күні мен уақытын толтыр.", minutes: "Ұзақтығын минутпен жаз.", attempts: "Әрекет санын жаз." }[at] ?? x.message : x.message);
      return null;
    }
    const ts = tasksSchema.safeParse(tasks);
    if (!ts.success) { setError(issueText(ts.error)); return null; }
    const topics: Record<string, WeekTopic> = {};
    for (const [i, x] of items.entries()) {
      const title = x.topic.trim() || lessonName(x.video);
      if (title.length === 1) { setError(`${i + 1}-тапсырма: тақырыптың атын толық жаз.`); return null; }
      if (title) topics[i] = { title, ...(x.video ? { video: x.video } : {}) };
    }
    setError(null); setBusy(true);
    const body = { meta: meta.data, tasks: ts.data, topics };
    const r = w ? await api<WeekAdmin>(`/admin/weekly/${w.id}`, { method: "POST", body: { t: "save", ...body } }) : await api<{ id: string }>("/admin/weekly", { method: "POST", body });
    setBusy(false);
    if (!r.ok) { setError(r.error); return null; }
    setDirty(false);
    if (w) onSaved(r.data as WeekAdmin);
    return r.data.id;
  };
  const press = async () => { const id = await save(); if (id) { toast(w ? "Сақталды" : "Нобай сақталды"); if (!w) onOpen(id); } };
  const go = async (x: Move) => {
    if (!w) return;
    setAsk(null);
    if (x === "publish" && dirty && !(await save())) return;
    setBusy(true);
    const r = await api<{ id: string }>(`/admin/weekly/${w.id}`, { method: "POST", body: { t: "move", move: x } });
    setBusy(false);
    if (!r.ok) { setError(r.error); return; }
    toast(DONE[x]);
    if (x === "remove") onClose(); else if (x === "copy") onOpen(r.data.id); else await onReload();
  };
  const show = () => { const x = tasksSchema.safeParse(tasks); if (x.success) { setError(null); setPreview(true); } else setError(issueText(x.error)); };
  const q = ask ? ASK[ask] : undefined;
  const canReopen = w?.status === "closed" && w.meta.closeAt > w.now;

  return (
    <>
      <Head title={w ? m.title || "Сынақ" : "Жаңа сынақ"} text={weekText(m.week)} aside={<Badge tone={toneOf(status)}>{status}</Badge>} />
      {w?.locked && editable && <Notice className="mb-5">Бұл нұсқаны бастап қойғандар бар. Сұрақты, ұпайды не уақытты өзгертсең, жаңа нұсқа ашылады: бастағандардың сынағы өзгермейді, келесі әрекеттер жаңасын алады.</Notice>}
      {!editable && <Notice className="mb-5">Сынақ мұрағатта, сондықтан өзгермейді. Оны келесі аптаға көшіріп, сонда түзетуге болады.</Notice>}
      <Card className="grid gap-5 rounded-card p-5 sm:p-7 lg:grid-cols-2">
        <Field label="Атауы" className="lg:col-span-2">{(id) => <Input id={id} value={m.title} maxLength={120} disabled={!editable} placeholder="Мысалы: 1-апта. Қазақ хандығы" onChange={(e) => patch({ title: e.target.value })} />}</Field>
        <Field label="Аптасы" hint={`Дүйсенбіден жексенбіге дейін: ${weekText(m.week)}`}>{(id) => <Input id={id} type="date" value={m.week} disabled={!editable} onChange={(e) => setWeek(e.target.value)} />}</Field>
        <div className="grid grid-cols-2 gap-4"><Field label="Басталу күні">{(id) => <Input id={id} type="date" value={m.d1} disabled={!editable} onChange={(e) => patch({ d1: e.target.value })} />}</Field><Field label="Уақыты">{(id) => <Input id={id} type="time" value={m.t1} disabled={!editable} onChange={(e) => patch({ t1: e.target.value })} />}</Field></div>
        <div className="grid grid-cols-2 gap-4"><Field label="Аяқталу күні">{(id) => <Input id={id} type="date" value={m.d2} disabled={!editable} onChange={(e) => patch({ d2: e.target.value })} />}</Field><Field label="Уақыты">{(id) => <Input id={id} type="time" value={m.t2} disabled={!editable} onChange={(e) => patch({ t2: e.target.value })} />}</Field></div>
        <Field label="Ұзақтығы, минут" hint="Әр оқушыға бастаған сәтінен саналады, 5–240.">{(id) => <Input id={id} type="number" min={5} max={240} value={m.minutes} disabled={!editable} onChange={(e) => patch({ minutes: e.target.value })} />}</Field>
        <Field label="Әрекет саны" hint="Бір оқушы неше рет тапсыра алады, 1–5. Үздігі есепке алынады.">{(id) => <Input id={id} type="number" min={1} max={5} value={m.attempts} disabled={!editable} onChange={(e) => patch({ attempts: e.target.value })} />}</Field>
        <fieldset disabled={!editable} className="lg:col-span-2"><legend className="mb-2.5 text-[15.5px] font-bold">Сыныптары</legend><div className="flex flex-wrap gap-x-7 gap-y-3">{WEEK_GRADES.map((g) => <Check key={g} checked={m.grades.includes(g)} onChange={(on) => patch({ grades: on ? [...m.grades, g] : m.grades.filter((x) => x !== g) })}>{g}</Check>)}</div><p className="mt-2 text-[14.5px] text-muted">Ешқайсысы белгіленбесе, барлық сыныпқа ашық.</p></fieldset>
        <Field label="Оқушыға түсіндірме" hint="Тақырыбы, неге дайындалу керек. Міндетті емес." className="lg:col-span-2">{(id) => <Textarea id={id} value={m.note} maxLength={600} disabled={!editable} onChange={(e) => patch({ note: e.target.value })} />}</Field>
      </Card>

      <div className="mt-10 mb-4 flex flex-wrap items-end justify-between gap-3">
        <h2 className="t-section text-[28px]">Тапсырмалар <span className="tabular text-muted">· {countOf(tasks)} сұрақ · {maxScore(tasks)} ұпай</span></h2>
        {items.length > 0 && <Button variant="outline" size="sm" onClick={show}><Eye size={16} aria-hidden />Оқушы көзімен</Button>}
      </div>
      <datalist id="week-topics">{[...new Set(items.map((x) => x.topic.trim()).filter(Boolean))].map((x) => <option key={x} value={x} />)}</datalist>
      <div className="grid gap-4">
        {items.map((x, i) => (
          <TaskEditor key={x.key} t={x.t} i={i} total={items.length} editable={editable} avg={dirty ? undefined : stat.get(i)} weekly onChange={(t) => put(x.key, { t })} onMove={(d) => move(i, d)} onRemove={() => change(items.filter((y) => y.key !== x.key))}
            foot={<div className="grid gap-4 border-t pt-4 sm:grid-cols-2">
              <Field label="Тақырыбы" hint="Нәтижеде әлсіз тақырып осыдан шығады.">{(id) => <Input id={id} list="week-topics" value={x.topic} maxLength={120} disabled={!editable} placeholder={lessonName(x.video) || "Мысалы: Қасым ханның заңдары"} onChange={(e) => put(x.key, { topic: e.target.value })} />}</Field>
              <Field label="Осы тақырыптың видеосабағы" hint="Қателескен оқушыға сілтемесі беріледі.">{(id) => <Select id={id} value={x.video} disabled={!editable} onChange={(e) => put(x.key, { video: e.target.value })}><option value="">Байланбаған</option>{x.video && !lessonName(x.video) && <option value={x.video}>Жариядан алынған сабақ</option>}{lessons.map((g) => <optgroup key={g.group} label={g.group}>{g.list.map((l) => <option key={l.id} value={l.id}>{numbered(l.no, l.title)}</option>)}</optgroup>)}</Select>}</Field>
            </div>} />
        ))}
        {!items.length && <Notice>Тапсырма әлі жоқ. Төменнен түрін таңдап қос. «{KIND.source.title}» — контекстік сұрақ: бір мәтінге бірнеше сұрақ.</Notice>}
      </div>
      {editable && <div className="mt-4 flex flex-wrap gap-2">{OLYMP_KINDS.map((k) => <Button key={k} variant="soft" size="sm" onClick={() => change([...items, itemOf(blank(k))])}><Plus size={16} aria-hidden />{KIND[k].title}</Button>)}</div>}

      {error && <Notice tone="bad" className="mt-6">{error}</Notice>}
      <div className="sticky bottom-0 z-20 -mx-4 mt-8 flex flex-wrap items-center gap-2.5 border-t bg-white/95 px-4 py-4 backdrop-blur sm:-mx-8 sm:px-8">
        {editable && <Button disabled={busy || !dirty} onClick={() => void press()}>{busy ? "Күте тұр…" : w ? "Сақтау" : "Нобайды сақтау"}</Button>}
        {w && (w.status === "draft" || canReopen) && <Button variant="play" disabled={busy} onClick={() => setAsk("publish")}><Send size={16} aria-hidden />{canReopen ? "Қайта ашу" : "Жариялау"}</Button>}
        {w?.status === "published" && !w.entries.length && <Button variant="outline" disabled={busy} onClick={() => setAsk("draft")}><Undo2 size={16} aria-hidden />Нобайға қайтару</Button>}
        {w?.status === "published" && w.now < w.meta.closeAt && <Button variant="outline" disabled={busy} onClick={() => setAsk("close")}><Lock size={16} aria-hidden />Жабу</Button>}
        {w && <Button variant="outline" disabled={busy || dirty} title={dirty ? "Алдымен өзгерісті сақта" : undefined} onClick={() => void go("copy")}><CopyPlus size={16} aria-hidden />Келесі аптаға көшіру</Button>}
        {w && w.status !== "archived" && (w.status !== "published" || w.now >= w.meta.closeAt) && <Button variant="ghost" disabled={busy} onClick={() => setAsk("archive")}><Archive size={16} aria-hidden />Мұрағатқа</Button>}
        {w && !w.entries.length && <Button variant="ghost" disabled={busy} onClick={() => setAsk("remove")}><Trash2 size={16} aria-hidden />Өшіру</Button>}
        {dirty && w && <span className="text-[14.5px] text-muted">Сақталмаған өзгеріс бар</span>}
      </div>
      <Dialog open={!!q} onOpenChange={(v) => !v && setAsk(null)} title={q?.title ?? ""} text={q?.text}>
        {ask === "publish" && <dl className="mb-6 grid gap-2 rounded-[24px] bg-mist p-5 text-[15.5px]">{([["Сынақ", m.title], ["Уақыты", `${kzWhen(fromKzInput(m.d1, m.t1))} – ${kzWhen(fromKzInput(m.d2, m.t2))}`], ["Кімге", m.grades.length ? m.grades.join(", ") : "Барлық сынып"], ["Көлемі", `${countOf(tasks)} сұрақ, ${maxScore(tasks)} ұпай, ${m.minutes} минут`]] as const).map(([k, v]) => <div key={k} className="flex flex-wrap gap-x-3"><dt className="w-20 text-muted">{k}</dt><dd className="flex-1 font-bold">{v}</dd></div>)}</dl>}
        <div className="flex flex-wrap justify-end gap-2.5"><Button variant="outline" onClick={() => setAsk(null)}>Болдырмау</Button><Button variant={q?.bad ? "danger" : "primary"} disabled={busy} onClick={() => ask && void go(ask)}>{q?.go}</Button></div>
      </Dialog>
      {preview && <Preview weekly tasks={tasks} onClose={() => setPreview(false)} />}
    </>
  );
}

/* ───────────── Нәтижелер ───────────── */

const eventName = (k: string) => WEEK_EVENT[k as WeekEventKind] ?? k;
const marks = (kinds: Record<string, number>, technical: boolean) => Object.entries(kinds).filter(([k]) => isTechnical(k) === technical).map(([k, n]) => `${eventName(k)}: ${n}`);

function Results({ w, onChange }: { w: WeekAdmin; onChange: (w: WeekAdmin) => void }) {
  const [log, setLog] = useState<WeekEntry | null>(null);
  const [rev, setRev] = useState<WeekEntry | null>(null);
  const [only, setOnly] = useState(false);
  if (!w.entries.length) return <Empty title="Әзірге ешкім тапсырмаған" text="Оқушылар сынақты бастағанда нәтижелері осында шығады." />;
  const flagged = w.entries.filter((e) => marks(e.kinds, false).length > 0);
  const rows = only ? flagged : w.entries;
  return (
    <>
      <Head title="Нәтижелер" text="Ұпай мен сертификат оқушыға бірден беріледі, сенің растауың керек емес. Прокторинг белгілері тек мәлімет үшін. Қажет болса, нәтиженің күшін жоя аласың." aside={flagged.length > 0 ? <Check checked={only} onChange={setOnly}>Тек белгісі барлар ({flagged.length})</Check> : undefined} />
      <Table label="Сынақ нәтижелері" min={1240} head={["Оқушы", "Әрекет", "Ұпай", "Уақыты", "Прокторинг белгілері", "Техникалық", "Нәтижесі", "Сертификат"]}>
        {rows.map((e) => {
          const flags = marks(e.kinds, false), tech = marks(e.kinds, true);
          return (
            <tr key={e.id} className={cn("border-t border-line align-top", e.review === "dq" && "bg-bad-soft/50")}>
              <Td className="min-w-[170px]"><b className="block">{e.name ?? e.nick}</b><span className="text-[14px] text-muted">{e.nick} · {e.grade}</span></Td>
              <Td className="tabular whitespace-nowrap">{e.no}-әрекет<span className="block text-[14px] text-muted">{day(e.startedAt)}, {e.version}-нұсқа</span></Td>
              <Td className="tabular font-bold whitespace-nowrap">{e.got === null ? "Тапсырып жатыр" : e.answered === 0 ? "Жауапсыз" : `${e.got} / ${e.max}`}</Td>
              <Td className="tabular">{e.ms === null ? "—" : clockText(e.ms)}</Td>
              <Td className="max-w-[300px]">{flags.length ? <button type="button" onClick={() => setLog(e)} className="text-left font-bold text-bad underline-offset-4 hover:underline">{flags.join(" · ")}</button> : <span className="text-muted">Белгі жоқ</span>}</Td>
              <Td className="max-w-[200px]">{tech.length ? <button type="button" onClick={() => setLog(e)} className="text-left underline-offset-4 hover:underline">{tech.join(" · ")}</button> : "—"}</Td>
              <Td>{e.got === null || e.answered === 0 ? "—" : <Badge tone={e.review === "dq" ? "bad" : "ok"}>{REVIEW_TEXT[e.review]}</Badge>}{e.reviewNote && <span className="mt-1 block max-w-[220px] text-[14px] break-words text-muted">{e.reviewNote}</span>}{e.got !== null && e.answered !== 0 && <Button size="sm" variant="ghost" className="mt-2" onClick={() => setRev(e)}>{e.review === "dq" ? <Undo2 size={16} aria-hidden /> : <Ban size={16} aria-hidden />}{e.review === "dq" ? "Қайтару" : "Күшін жою"}</Button>}</Td>
              <Td className="tabular text-[14px] whitespace-nowrap">{e.cert ? <a href={`/cert/${e.cert}`} target="_blank" rel="noopener noreferrer" className="font-bold text-violet hover:underline">{e.cert}</a> : e.review === "ok" && e.got !== null && e.answered !== 0 ? <span className="text-muted">Оқушы әлі ашпаған</span> : "—"}</Td>
            </tr>
          );
        })}
      </Table>
      {log && <LogDialog w={w} e={log} onClose={() => setLog(null)} />}
      {rev && <ReviewDialog w={w} e={rev} onClose={() => setRev(null)} onDone={onChange} />}
    </>
  );
}

function LogDialog({ w, e, onClose }: { w: WeekAdmin; e: WeekEntry; onClose: () => void }) {
  const { data, err } = useLoad<{ log: { kind: string; at: number; ms: number | null }[] }>(`/admin/weekly/${w.id}?log=${e.id}`);
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()} title={`${e.name ?? e.nick}: оқиғалар журналы`} text={`${e.no}-әрекет, ${kzWhen(e.startedAt)} басталды. Камера, микрофон және экран жазылмайды.`}>
      {err ? <Notice tone="bad">{err}</Notice> : !data ? <Skeleton className="h-40 rounded-card" /> : !data.log.length ? <p className="text-muted">Жазба жоқ.</p> : (
        <ol className="divide-y border-y">{data.log.map((x, i) => <li key={i} className="flex flex-wrap items-baseline gap-x-4 gap-y-0.5 py-2.5"><span className="tabular w-[104px] shrink-0 text-[14.5px] text-muted">{kzClock(x.at)} · +{clockText(Math.max(0, x.at - e.startedAt))}</span><span className="flex-1 font-medium">{eventName(x.kind)}{x.ms ? `, ${Math.max(1, Math.round(x.ms / 1000))} с` : ""}</span>{isTechnical(x.kind) && <Badge tone="mist">Техникалық</Badge>}</li>)}</ol>
      )}
    </Dialog>
  );
}

/** Күшін жою не қайтару. Растау емес: әкімші қаласа ғана ашады. */
function ReviewDialog({ w, e, onClose, onDone }: { w: WeekAdmin; e: WeekEntry; onClose: () => void; onDone: (w: WeekAdmin) => void }) {
  const back = e.review === "dq";
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const send = async () => {
    if (note.trim().length < 3) { setErr("Себебін жаз."); return; }
    setBusy(true); setErr(null);
    const r = await api<WeekAdmin>(`/admin/weekly/${w.id}`, { method: "POST", body: { t: "review", attempt: e.id, verdict: back ? "ok" : "dq", note: note.trim() } });
    setBusy(false);
    if (!r.ok) { setErr(r.error); return; }
    toast(back ? "Нәтиже қайтарылды" : "Нәтиженің күші жойылды"); onDone(r.data); onClose();
  };
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()} title={back ? "Нәтижені қайтарамыз ба?" : "Нәтиженің күшін жоямыз ба?"} text={`${e.name ?? e.nick}, ${e.got} / ${e.max} ұпай. ${marks(e.kinds, false).join(", ") || "Прокторинг белгісі жоқ"}.`}>
      <div className="grid gap-5">
        <p className="text-[15.5px]">{back ? "Нәтиже қайта есепке алынады, оқушы сертификатын аша алады." : "Нәтиже есепке алынбайды, сертификаты жарамсыз болады. Себебі оқушыға хабарламада көрінеді. Кейін қайтаруға болады."}</p>
        <Field label="Себебі">{(id) => <Textarea id={id} value={note} maxLength={300} onChange={(x) => setNote(x.target.value)} />}</Field>
        {err && <Notice tone="bad">{err}</Notice>}
        <div className="flex flex-wrap justify-end gap-2.5"><Button variant="outline" onClick={onClose}>Болдырмау</Button><Button variant={back ? "primary" : "danger"} disabled={busy} onClick={() => void send()}>{back ? "Қайтару" : "Күшін жою"}</Button></div>
      </div>
    </Dialog>
  );
}
