"use client";
import { ArrowDown, ArrowLeft, ArrowUp, Eye, Plus, Send, ShieldCheck, ShieldX, Trash2, Undo2 } from "lucide-react";
import { type ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, Field, Input, Segmented, Textarea } from "@/components/ui/form";
import { Badge, Card, Empty, Notice, Skeleton } from "@/components/ui/primitives";
import { toast } from "@/components/ui/toast";
import { SERVER } from "@/lib/env";
import {
  type AdminCard, type AdminEntry, type AdminOlymp, type Answer, DEFAULT_TH, DEGREE, type Degree, EVENT_LABEL, type EventKind, FIXED, KIND, type Mark, OLYMP_KINDS, type OlympStatus, type PromoInfo, type Prize, type Task,
  cellsOf, clockText, fromKzInput, isMulti, kzInput, kzWhen, lessonTitle, markTask, maxOf, maxScore, metaSchema, prizeSchema, promoSchema, tasksSchema, viewOf,
} from "@/lib/olympiad";
import { api } from "@/lib/remote";
import { cn } from "@/lib/utils";
import { TaskBody, TaskHead } from "@/olympiad/tasks";
import { LessonStage } from "@/lessons/stage";
import { PinsPicker } from "@/components/map-picker";
import { FillBank, GameFields, Lines, blank, small } from "./game-fields";

const Head = ({ title, text, aside }: { title: string; text?: string; aside?: ReactNode }) => <div className="mb-7 flex flex-wrap items-end justify-between gap-4"><div><h1 className="t-section text-[clamp(30px,3.2vw,44px)]">{title}</h1>{text && <p className="mt-1.5 max-w-[72ch] text-muted">{text}</p>}</div>{aside}</div>;
const Local = () => <Empty mood="book" title="Бұл бөлім сайтта жұмыс істейді" text="Олимпиада серверде өтеді: уақыт, жауап пен нәтижені сервер тексереді. Демо нұсқада бұл бөлім жоқ." />;

export const STATUS: Record<OlympStatus, string> = { draft: "Жоба", review: "Тексеруде", published: "Жарияланған", final: "Нәтиже бекітілген", cancelled: "Тоқтатылған" };
const TONE: Record<OlympStatus, "line" | "soft" | "ok" | "mist" | "bad"> = { draft: "line", review: "soft", published: "ok", final: "mist", cancelled: "bad" };
const REVIEW: Record<string, string> = { none: "Тексерілмеген", ok: "Дұрыс деп танылды", dq: "Шеттетілді" };

/* ───────────── Тізім ───────────── */

export function AdminOlympiads({ admin }: { admin: boolean }) {
  const [open, setOpen] = useState<string | null>(null);
  const [data, setData] = useState<{ list: AdminCard[]; now: number } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!SERVER) return;
    let live = true;
    void api<{ list: AdminCard[]; now: number }>("/admin/olympiad").then((r) => { if (!live) return; if (r.ok) { setData(r.data); setErr(null); } else setErr(r.error); });
    return () => { live = false; };
  }, [tick]);
  if (!SERVER) return <Local />;
  if (open) return <Detail key={open} id={open === "new" ? null : open} admin={admin} onOpen={setOpen} onClose={() => { setOpen(null); setTick((t) => t + 1); }} />;
  return (
    <>
      <Head title="Олимпиадалар" text={admin ? "Мұғалім тапсырма жазып, тексеруге жібереді. Сен жүлде шарттарын қойып жариялайсың, біткен соң белгілерді тексеріп, нәтижені бекітесің." : "Тапсырмаларды жазып, тексеруге жібер. Жариялау мен нәтижені бекітуді әкімші жасайды."} aside={<Button onClick={() => setOpen("new")}><Plus size={17} aria-hidden />Жаңа олимпиада</Button>} />
      {err ? <Notice tone="bad">{err}</Notice> : !data ? <Skeleton className="h-[300px] rounded-card" /> : data.list.length === 0 ? <Empty mood="book" title="Әзірге олимпиада жоқ" text="«Жаңа олимпиада» батырмасын басып, алғашқы тапсырмаларды жаз." /> : (
        <div className="grid gap-2.5">
          {data.list.map((o) => (
            <button key={o.id} type="button" onClick={() => setOpen(o.id)} className="paper flex flex-wrap items-center gap-x-5 gap-y-2 rounded-card bg-mist p-4 text-left transition-colors hover:bg-soft sm:p-5">
              <span className="min-w-[220px] flex-1">
                <span className="block text-[17px] font-bold">{o.title}</span>
                <span className="block text-[14.5px] text-muted">{kzWhen(o.startAt)} · {o.minutes} мин · {o.tasks} тапсырма{o.author ? ` · ${o.author}` : ""}</span>
              </span>
              <span className="tabular text-[14.5px] font-bold">{o.count} тіркелген</span>
              <Badge tone={TONE[o.status]}>{STATUS[o.status]}</Badge>
            </button>
          ))}
        </div>
      )}
    </>
  );
}

/* ───────────── Бір олимпиада ───────────── */

function Detail({ id, admin, onOpen, onClose }: { id: string | null; admin: boolean; onOpen: (id: string) => void; onClose: () => void }) {
  const [o, setO] = useState<AdminOlymp | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [tab, setTab] = useState<"tasks" | "results">("tasks");
  useEffect(() => {
    if (!id) return;
    let live = true;
    void api<AdminOlymp>(`/admin/olympiad/${id}`).then((r) => { if (!live) return; if (r.ok) setO(r.data); else setErr(r.error); });
    return () => { live = false; };
  }, [id]);
  const back = <Button variant="ghost" onClick={onClose}><ArrowLeft size={18} aria-hidden />Олимпиадалар</Button>;
  if (id && !o) return <>{back}{err ? <Notice tone="bad" className="mt-4">{err}</Notice> : <Skeleton className="mt-4 h-[420px] rounded-card" />}</>;
  const results = !!o && admin && (o.status === "published" || o.status === "final" || o.status === "cancelled") && o.now >= o.meta.startAt;
  return (
    <>
      <div className="mb-4">{back}</div>
      {o && <div className="mb-5 flex flex-wrap items-center gap-3"><Badge tone={TONE[o.status]}>{STATUS[o.status]}</Badge><span className="text-[15px] text-muted">{kzWhen(o.meta.startAt)} · тіркелген {o.count} · бастаған {o.started}</span></div>}
      {results && <Segmented label="Бөлім" className="mb-6" value={tab} onChange={setTab} items={[{ id: "tasks", label: "Тапсырмалар" }, { id: "results", label: "Нәтижелер" }]} />}
      {results && tab === "results" ? <Results o={o!} onChange={setO} /> : <Editor key={`${o?.id}:${o?.status}`} o={o} admin={admin} onSaved={setO} onCreated={onOpen} onRemoved={onClose} />}
    </>
  );
}

/* ───────────── Редактор ───────────── */

/** Келесі күні 15:00 (Алматы): мұғалім өзі өзгертеді. */
const tomorrow = () => { const d = kzInput(Date.now() + 86_400_000); return { date: d.date, time: "15:00" }; };

export function issueText(e: { issues: { path: PropertyKey[]; message: string }[] }, prefix = "") {
  const i = e.issues[0];
  return `${typeof i.path[0] === "number" ? `${i.path[0] + 1}-тапсырма: ` : prefix}${i.message}`;
}

function Editor({ o, admin, onSaved, onCreated, onRemoved }: { o: AdminOlymp | null; admin: boolean; onSaved: (o: AdminOlymp) => void; onCreated: (id: string) => void; onRemoved: () => void }) {
  const at = o ? kzInput(o.meta.startAt) : tomorrow();
  const [m, setM] = useState({ title: o?.meta.title ?? "", note: o?.meta.note ?? "", date: at.date, time: at.time, minutes: String(o?.meta.minutes ?? 40), late: String(o?.meta.late ?? 10) });
  const [tasks, setTasks] = useState<Task[]>(o?.tasks ?? []);
  const [dirty, setDirty] = useState(!o);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState<null | "publish" | "cancel" | "remove" | "unpublish">(null);
  const [preview, setPreview] = useState(false);
  const started = !!o && o.now >= o.meta.startAt;
  const editable = !o || o.status === "draft" || o.status === "review" || (admin && o.status === "published" && !started);
  const stat = useMemo(() => new Map(o?.stats.map((x) => [x.n, x.avg]) ?? []), [o]);

  const patch = (x: Partial<typeof m>) => { setM({ ...m, ...x }); setDirty(true); };
  const put = (i: number, t: Task) => { setTasks(tasks.map((x, j) => (j === i ? t : x))); setDirty(true); };
  const move = (i: number, d: number) => { const j = i + d; if (j < 0 || j >= tasks.length) return; const n = [...tasks]; [n[i], n[j]] = [n[j], n[i]]; setTasks(n); setDirty(true); };

  const check = () => {
    const meta = metaSchema.safeParse({ title: m.title, note: m.note, startAt: fromKzInput(m.date, m.time), minutes: Number(m.minutes), late: Number(m.late) });
    if (!meta.success) return { error: meta.error.issues[0].path[0] === "startAt" ? "Басталу күні мен уақытын толтыр." : meta.error.issues[0].message };
    const ts = tasksSchema.safeParse(tasks);
    if (!ts.success) return { error: issueText(ts.error) };
    return { meta: meta.data, tasks: ts.data };
  };

  const save = async () => {
    const x = check();
    if ("error" in x) { setError(x.error ?? null); return; }
    setError(null); setBusy(true);
    if (!o) {
      const r = await api<{ id: string }>("/admin/olympiad", { method: "POST", body: { t: "create", ...x } });
      setBusy(false);
      if (r.ok) { toast("Жоба сақталды"); onCreated(r.data.id); } else setError(r.error);
      return;
    }
    const r = await api<AdminOlymp>(`/admin/olympiad/${o.id}`, { method: "POST", body: { t: "save", ...x } });
    setBusy(false);
    if (r.ok) { toast("Сақталды"); setDirty(false); onSaved(r.data); } else setError(r.error);
  };

  const go = async (moveTo: "submit" | "back" | "publish" | "unpublish" | "cancel" | "remove", prize?: Prize) => {
    if (!o) return;
    setBusy(true);
    const r = await api<AdminOlymp & { removed?: true }>(`/admin/olympiad/${o.id}`, { method: "POST", body: { t: "move", move: moveTo, prize } });
    setBusy(false); setAsk(null);
    if (!r.ok) { toast(r.error, "bad"); return; }
    if (r.data.removed) { toast("Жоба өшірілді"); onRemoved(); return; }
    toast({ submit: "Тексеруге жіберілді", back: "Жобаға қайтарылды", publish: "Жарияланды: оқушылар енді тіркеле алады", unpublish: "Жариялаудан алынды", cancel: "Олимпиада тоқтатылды", remove: "" }[moveTo]);
    onSaved(r.data);
  };

  return (
    <>
      <Head title={o ? m.title || "Олимпиада" : "Жаңа олимпиада"} text={editable ? "Сұрақтарды өзің жаз. Факті мен дата ресми оқулықпен не дереккөзбен тексерілсін: платформа мәтінді өзгертпейді." : started ? "Олимпиада басталған: тапсырмалар өзгермейді." : "Бұл күйде олимпиаданы өзгертуге болмайды."} />
      <Card className="grid gap-5 rounded-card p-5 sm:p-7 lg:grid-cols-2">
        <Field label="Атауы" className="lg:col-span-2">{(id) => <Input id={id} value={m.title} maxLength={120} disabled={!editable} onChange={(e) => patch({ title: e.target.value })} placeholder="Мысалы: Қазақ хандығы — апталық олимпиада" />}</Field>
        <Field label="Оқушыға қысқаша сипаттама" hint="Тақырыбы, кімге арналғаны. Міндетті емес." className="lg:col-span-2">{(id) => <Textarea id={id} value={m.note} maxLength={1000} disabled={!editable} onChange={(e) => patch({ note: e.target.value })} />}</Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Күні (Алматы)">{(id) => <Input id={id} type="date" value={m.date} disabled={!editable} onChange={(e) => patch({ date: e.target.value })} />}</Field>
          <Field label="Басталуы">{(id) => <Input id={id} type="time" value={m.time} disabled={!editable} onChange={(e) => patch({ time: e.target.value })} />}</Field>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Ұзақтығы, мин">{(id) => <Input id={id} type="number" inputMode="numeric" min={10} max={180} value={m.minutes} disabled={!editable} onChange={(e) => patch({ minutes: e.target.value })} />}</Field>
          <Field label="Кешігіп кіру, мин" hint="Осы уақыттан кейін кіруге болмайды">{(id) => <Input id={id} type="number" inputMode="numeric" min={1} max={30} value={m.late} disabled={!editable} onChange={(e) => patch({ late: e.target.value })} />}</Field>
        </div>
      </Card>

      <div className="mt-10 mb-4 flex flex-wrap items-end justify-between gap-3">
        <h2 className="t-section text-[28px]">Тапсырмалар <span className="tabular text-muted">· {tasks.length} · {maxScore(tasks)} ұпай</span></h2>
        {tasks.length > 0 && <Button variant="outline" size="sm" onClick={() => { const x = tasksSchema.safeParse(tasks); if (x.success) setPreview(true); else setError(issueText(x.error)); }}><Eye size={16} aria-hidden />Оқушы көзімен</Button>}
      </div>
      <div className="grid gap-4">
        {tasks.map((t, i) => <TaskEditor key={i} t={t} i={i} total={tasks.length} editable={editable} avg={stat.get(i)} onChange={(x) => put(i, x)} onMove={(d) => move(i, d)} onRemove={() => { setTasks(tasks.filter((_, j) => j !== i)); setDirty(true); }} />)}
        {tasks.length === 0 && <Notice>Тапсырма әлі жоқ. Төмендегі батырмалармен қос.</Notice>}
      </div>
      {editable && <div className="mt-4 flex flex-wrap gap-2">{OLYMP_KINDS.map((k) => <Button key={k} variant="soft" size="sm" onClick={() => { setTasks([...tasks, blank(k)]); setDirty(true); }}><Plus size={16} aria-hidden />{KIND[k].title}</Button>)}</div>}

      {error && <Notice tone="bad" className="mt-6">{error}</Notice>}
      <div className="sticky bottom-0 z-20 -mx-4 mt-8 flex flex-wrap items-center gap-2.5 border-t bg-white/95 px-4 py-4 backdrop-blur sm:-mx-8 sm:px-8">
        {editable && <Button disabled={busy || !dirty} onClick={() => void save()}>{o ? "Сақтау" : "Жобаны сақтау"}</Button>}
        {o?.status === "draft" && <Button variant="outline" disabled={busy || dirty} onClick={() => void go("submit")}><Send size={16} aria-hidden />Тексеруге жіберу</Button>}
        {o?.status === "review" && <Button variant="outline" disabled={busy || dirty} onClick={() => void go("back")}><Undo2 size={16} aria-hidden />Жобаға қайтару</Button>}
        {admin && (o?.status === "draft" || o?.status === "review") && <Button variant="play" disabled={busy || dirty} onClick={() => setAsk("publish")}>Жариялау</Button>}
        {admin && o?.status === "published" && !started && <Button variant="outline" disabled={busy} onClick={() => setAsk("unpublish")}>Жариялаудан алу</Button>}
        {admin && o?.status === "published" && <Button variant="danger" disabled={busy} onClick={() => setAsk("cancel")}>Тоқтату</Button>}
        {o?.status === "draft" && <Button variant="ghost" disabled={busy} onClick={() => setAsk("remove")}><Trash2 size={16} aria-hidden />Өшіру</Button>}
        {dirty && o && <span className="text-[14.5px] text-muted">Сақталмаған өзгеріс бар</span>}
      </div>

      <Publish open={ask === "publish"} busy={busy} prize={o?.prize ?? null} onClose={() => setAsk(null)} onPublish={(p) => void go("publish", p)} />
      <Dialog open={ask === "cancel" || ask === "remove" || ask === "unpublish"} onOpenChange={(v) => !v && setAsk(null)}
        title={ask === "remove" ? "Жобаны өшіресің бе?" : ask === "unpublish" ? "Жариялаудан аласың ба?" : "Олимпиаданы тоқтатасың ба?"}
        text={ask === "remove" ? "Жоба мен тапсырмалар өшеді. Қайтару мүмкін емес." : ask === "unpublish" ? "Оқушылар оны көрмей қалады. Тіркелгендердің жазбасы сақталады, қайта жарияласаң, олар тізімде тұрады." : `Тіркелген ${o?.count ?? 0} оқушыға «олимпиада өтпейді» деген хабар барады. Нәтиже, диплом, промокод берілмейді. Қайтару мүмкін емес.`}>
        <div className="flex flex-wrap justify-end gap-2.5"><Button variant="outline" onClick={() => setAsk(null)}>Жоқ</Button><Button variant="danger" disabled={busy} onClick={() => ask && void go(ask)}>{ask === "remove" ? "Өшіру" : ask === "unpublish" ? "Жариялаудан алу" : "Тоқтату"}</Button></div>
      </Dialog>
      {preview && <Preview tasks={tasks} onClose={() => setPreview(false)} />}
    </>
  );
}

/* ───────────── Бір тапсырманың редакторы ───────────── */

/**
 * lesson — видеосабақ сұрағы: ойын атаулары, дайын материалдан толтыру және түсіндірме қосылады.
 * weekly — апталық сынақ: түсіндірме бар, дайын материалдан тек әкімші таңдаған нақты сұрақ алынады (кездейсоқ жинау жоқ).
 * foot — тапсырманың астындағы қосымша өрістер.
 */
export function TaskEditor({ t, i, total, editable, avg, lesson, weekly, foot, onChange, onMove, onRemove }: { t: Task; i: number; total: number; editable: boolean; avg?: number; lesson?: boolean; weekly?: boolean; foot?: ReactNode; onChange: (t: Task) => void; onMove: (d: number) => void; onRemove: () => void }) {
  const dis = !editable;
  let body: ReactNode;
  switch (t.kind) {
    case "quiz":
      body = <>
        <Field label="Сұрақ">{(id) => <Textarea id={id} value={t.q} maxLength={600} disabled={dis} onChange={(e) => onChange({ ...t, q: e.target.value })} />}</Field>
        <Lines label="Нұсқалар" list={t.options} min={2} max={6} disabled={dis} onChange={(options) => onChange({ ...t, options, right: Math.min(t.right, options.length - 1) })} mark={{ right: t.right, set: (right) => onChange({ ...t, right }) }} note={weekly ? "Дұрыс жауаптың алдындағы шеңберді белгіле. Оқушы нұсқаларды осы ретпен көреді." : undefined} />
      </>;
      break;
    case "order":
      body = <>
        <Field label="Тапсырма">{(id) => <Input id={id} className={small} value={t.q} maxLength={600} disabled={dis} onChange={(e) => onChange({ ...t, q: e.target.value })} />}</Field>
        <Lines label="Оқиғалар — дұрыс ретімен (ең ертесі бірінші)" list={t.items} min={3} max={8} disabled={dis} onChange={(items) => onChange({ ...t, items })} />
        <p className="text-[13.5px] text-muted">Әр дұрыс орын ұпайдың бір бөлігін береді.</p>
      </>;
      break;
    case "match": {
      const cols = t.rows[0]?.length ?? 2;
      const setCols = (n: number) => onChange({ ...t, rows: t.rows.map((r) => (n > r.length ? [...r, ""] : r.slice(0, n))) });
      body = <>
        <Field label="Тапсырма">{(id) => <Input id={id} className={small} value={t.q} maxLength={600} disabled={dis} onChange={(e) => onChange({ ...t, q: e.target.value })} />}</Field>
        {editable && <Segmented label="Баған саны" value={String(cols)} onChange={(v) => setCols(Number(v))} items={[{ id: "2", label: "2 баған: сәйкестендіру" }, { id: "3", label: "3 баған: пазл" }]} />}
        <fieldset className="grid gap-2">
          <legend className="mb-2 text-[15.5px] font-bold">Дұрыс жұптар: әр жол — бір дұрыс сәйкестік</legend>
          {t.rows.map((r, ri) => (
            <div key={ri} className="flex items-center gap-2">
              <span className="tabular w-5 shrink-0 text-center text-[14px] font-bold text-muted">{ri + 1}</span>
              <div className={cn("grid flex-1 gap-2", cols === 3 ? "sm:grid-cols-3" : "sm:grid-cols-2")}>
                {r.map((cell, ci) => <Input key={ci} aria-label={`${ri + 1}-жол, ${ci + 1}-баған`} placeholder={ci === 0 ? "Сол жақ (тұрақты)" : "Сәйкесі"} className={small} value={cell} maxLength={200} disabled={dis} onChange={(e) => onChange({ ...t, rows: t.rows.map((x, a) => (a === ri ? x.map((y, b) => (b === ci ? e.target.value : y)) : x)) })} />)}
              </div>
              {editable && t.rows.length > 3 && <Button variant="ghost" size="iconSm" aria-label={`${ri + 1}-жолды өшіру`} onClick={() => onChange({ ...t, rows: t.rows.filter((_, a) => a !== ri) })}><Trash2 size={16} /></Button>}
            </div>
          ))}
          {editable && t.rows.length < 6 && <Button variant="ghost" size="sm" className="justify-self-start" onClick={() => onChange({ ...t, rows: [...t.rows, Array(cols).fill("")] })}><Plus size={15} aria-hidden />Жол қосу</Button>}
        </fieldset>
      </>;
      break;
    }
    case "map":
      body = <>
        <Field label="Сұрақ">{(id) => <Input id={id} className={small} value={t.q} maxLength={600} disabled={dis} onChange={(e) => onChange({ ...t, q: e.target.value })} placeholder="Мысалы: Отырар қаласы қай нүктеде?" />}</Field>
        <fieldset className="grid gap-2">
          <legend className="mb-2 text-[15.5px] font-bold">Картадағы нүктелер (3–6)</legend>
          <PinsPicker pins={t.pins} right={t.right} max={6} disabled={dis} onChange={(pins, right) => onChange({ ...t, pins, right })} />
          <p className="text-[13.5px] text-muted">Дұрыс нүктенің алдындағы шеңберді белгіле. Оқушыға нүктелердің аты көрсетілмейді, тек нөмірі.</p>
        </fieldset>
      </>;
      break;
    case "source":
      body = <>
        <Field label="Дереккөздің атауы">{(id) => <Input id={id} className={small} value={t.title} maxLength={200} disabled={dis} onChange={(e) => onChange({ ...t, title: e.target.value })} placeholder="Мысалы: Жарлықтан үзінді" />}</Field>
        <Field label="Мәтін" hint="Үзіндіні дереккөздегідей көшір: оқушы осы мәтінмен жұмыс істейді.">{(id) => <Textarea id={id} className="min-h-40" value={t.text} maxLength={4000} disabled={dis} onChange={(e) => onChange({ ...t, text: e.target.value })} />}</Field>
        <Field label="Қайдан алынды" hint="Кітап, басылым, бет. Оқушыға көрінеді.">{(id) => <Input id={id} className={small} value={t.origin} maxLength={300} disabled={dis} onChange={(e) => onChange({ ...t, origin: e.target.value })} />}</Field>
        {t.items.map((x, xi) => (
          <div key={xi} className="grid gap-3 rounded-card bg-mist p-4">
            <div className="flex items-center gap-2"><Input aria-label={`${xi + 1}-сұрақ`} placeholder={`${xi + 1}-сұрақ`} className={small} value={x.q} maxLength={600} disabled={dis} onChange={(e) => onChange({ ...t, items: t.items.map((y, a) => (a === xi ? { ...y, q: e.target.value } : y)) })} />
              {editable && t.items.length > 1 && <Button variant="ghost" size="iconSm" aria-label={`${xi + 1}-сұрақты өшіру`} onClick={() => onChange({ ...t, items: t.items.filter((_, a) => a !== xi) })}><Trash2 size={16} /></Button>}</div>
            <Lines label="Нұсқалар" list={x.options} min={2} max={6} disabled={dis} onChange={(options) => onChange({ ...t, items: t.items.map((y, a) => (a === xi ? { ...y, options, right: Math.min(y.right, options.length - 1) } : y)) })} mark={{ right: x.right, set: (right) => onChange({ ...t, items: t.items.map((y, a) => (a === xi ? { ...y, right } : y)) }) }} note={weekly ? "Дұрыс жауаптың алдындағы шеңберді белгіле. Оқушы нұсқаларды осы ретпен көреді." : undefined} />
          </div>
        ))}
        {editable && t.items.length < 5 && <Button variant="ghost" size="sm" className="justify-self-start" onClick={() => onChange({ ...t, items: [...t.items, { q: "", options: ["", "", "", ""], right: 0 }] })}><Plus size={15} aria-hidden />Сұрақ қосу</Button>}
      </>;
      break;
    default: body = <GameFields t={t} disabled={dis} onChange={onChange} />;
  }
  return (
    <Card className="grid gap-4 rounded-card p-5 sm:p-6">
      <div className="flex flex-wrap items-center gap-3">
        <span className="rounded-full bg-ink px-3 py-1 text-[14px] font-bold text-white">{i + 1}</span>
        <span className="font-bold">{lesson ? lessonTitle(t.kind) : KIND[t.kind].title}</span>
        <label className="flex items-center gap-2 text-[14.5px] text-muted">{isMulti(t.kind) ? "Әр сұраққа" : "Ұпай"}
          <input type="number" min={1} max={10} value={t.points} disabled={dis} onChange={(e) => onChange({ ...t, points: Math.max(1, Math.min(10, Number(e.target.value) || 1)) })} className="h-10 w-16 rounded-field border-2 border-[#d5cfec] px-2 text-center text-[16px] font-bold text-ink disabled:bg-mist" />
        </label>
        <span className="text-[14px] text-muted">барлығы {maxOf(t)}</span>
        {avg !== undefined && <Badge tone={avg < 30 ? "bad" : avg > 85 ? "soft" : "mist"}>Орташа нәтиже: {avg}%</Badge>}
        {editable && <span className="ml-auto flex gap-1">
          <Button variant="ghost" size="iconSm" aria-label="Жоғары" disabled={i === 0} onClick={() => onMove(-1)}><ArrowUp size={17} /></Button>
          <Button variant="ghost" size="iconSm" aria-label="Төмен" disabled={i === total - 1} onClick={() => onMove(1)}><ArrowDown size={17} /></Button>
          <Button variant="ghost" size="iconSm" aria-label={`${i + 1}-тапсырманы өшіру`} onClick={onRemove}><Trash2 size={17} /></Button>
        </span>}
      </div>
      {(lesson || weekly) && editable && <FillBank t={t} exact={weekly} onChange={onChange} />}
      {body}
      {(lesson || weekly) && <Field label="Түсіндірме" hint={weekly ? "Міндетті емес. Оқушы сынақ біткен соң ғана көреді." : "Міндетті емес. Оқушы жауап бергеннен кейін ғана көреді."}>{(id) => <Textarea id={id} value={t.explain ?? ""} maxLength={800} disabled={dis} onChange={(e) => onChange({ ...t, explain: e.target.value || undefined })} />}</Field>}
      {foot}
    </Card>
  );
}

/* ───────────── Оқушы көзімен ───────────── */

/** weekly — апталық сынақ: реті сақталады, нөмірлер сұрақ бойынша жүреді. */
export function Preview({ tasks, lesson, weekly = false, onClose }: { tasks: Task[]; lesson?: boolean; weekly?: boolean; onClose: () => void }) {
  const seed = weekly ? FIXED : "preview";
  const view = useMemo(() => viewOf(tasks, seed), [tasks, seed]);
  const cells = useMemo(() => cellsOf(view, weekly), [view, weekly]);
  const [i, setI] = useState(0);
  const [answers, setAnswers] = useState<Record<number, Answer>>({});
  const [show, setShow] = useState(false);
  const t = view[i];
  const from = cells.findIndex((x) => x.t === t), to = from + cells.filter((x) => x.t === t).length;
  const mark: Mark | undefined = show ? markTask(tasks[t.n], t.n, seed, answers[t.n]) : undefined;
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()} wide title="Оқушы көзімен" text={weekly ? "Оқушы сұрақтар мен нұсқаларды дәл осы ретпен көреді. Жауаптар сақталмайды." : "Тапсырмалар мен нұсқалардың реті әр оқушыда әртүрлі. Жауаптар сақталмайды."}>
      {lesson ? <LessonStage key={t.n} task={t} i={i} total={view.length} value={answers[t.n]} onChange={show ? undefined : (a) => setAnswers({ ...answers, [t.n]: a })} mark={mark} /> : (
        <>
          <TaskHead task={t} i={from} to={to} total={cells.length} />
          <TaskBody task={t} value={answers[t.n]} onChange={show ? undefined : (a) => setAnswers({ ...answers, [t.n]: a })} review={mark} first={weekly ? from + 1 : 1} />
        </>
      )}
      <div className="mt-6 flex flex-wrap items-center gap-2.5">
        <Button variant="outline" disabled={i === 0} onClick={() => { setI(i - 1); setShow(false); }}>Алдыңғы</Button>
        <Button variant="outline" disabled={i === view.length - 1} onClick={() => { setI(i + 1); setShow(false); }}>Келесі</Button>
        <Button variant="soft" onClick={() => setShow(!show)}>{show ? "Жауапты өзгерту" : "Тексеру"}</Button>
        {mark && <span className="font-bold">{mark.got} / {mark.max} ұпай</span>}
      </div>
    </Dialog>
  );
}

/* ───────────── Жариялау: жүлде шарттары ───────────── */

function Num({ label, value, onChange, suffix }: { label: string; value: number; onChange: (v: number) => void; suffix: string }) {
  return <Field label={label}>{(id) => <div className="flex items-center gap-2"><Input id={id} type="number" inputMode="numeric" className={small} value={Number.isFinite(value) ? value : ""} onChange={(e) => onChange(Number(e.target.value))} /><span className="text-muted">{suffix}</span></div>}</Field>;
}

function Publish({ open, busy, prize, onClose, onPublish }: { open: boolean; busy: boolean; prize: Prize | null; onClose: () => void; onPublish: (p: Prize) => void }) {
  const [p, setP] = useState<Prize>(prize ?? { th: DEFAULT_TH, off: { i: 0, ii: 0, iii: 0, part: 0 }, days: 30 });
  const [err, setErr] = useState<string | null>(null);
  const submit = () => { const r = prizeSchema.safeParse(p); if (r.success) { setErr(null); onPublish(r.data); } else setErr(r.error.issues[0].message); };
  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()} wide title="Жариялау" text="Оқушылар олимпиаданы көріп, тіркеле бастайды. Жүлде шарттары олимпиада бетінде көрсетіледі, нәтиже бекітілгенде осылар бойынша беріледі.">
      <h3 className="mb-3 font-bold">Дәреже шегі: жинаған ұпайдың пайызы</h3>
      <div className="grid grid-cols-3 gap-3">
        {(["i", "ii", "iii"] as const).map((k) => <Num key={k} label={DEGREE[k].short} suffix="%" value={p.th[k]} onChange={(v) => setP({ ...p, th: { ...p.th, [k]: v } })} />)}
      </div>
      <h3 className="mt-6 mb-1 font-bold">Курсқа жеңілдік</h3>
      <p className="mb-3 text-[14.5px] text-muted">Мөлшерін өзің қой. 0 — промокод берілмейді. «Қатысушы» — дәреже алмаған, бірақ кемі бір тапсырма орындаған әр оқушы.</p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {(["i", "ii", "iii", "part"] as const).map((k) => <Num key={k} label={DEGREE[k].short} suffix="%" value={p.off[k]} onChange={(v) => setP({ ...p, off: { ...p.off, [k]: v } })} />)}
      </div>
      <div className="mt-6 max-w-[260px]"><Num label="Промокодтың мерзімі" suffix="күн" value={p.days} onChange={(v) => setP({ ...p, days: v })} /></div>
      {err && <Notice tone="bad" className="mt-5">{err}</Notice>}
      <div className="mt-7 flex flex-wrap justify-end gap-2.5"><Button variant="outline" onClick={onClose}>Болдырмау</Button><Button variant="play" disabled={busy} onClick={submit}>Жариялау</Button></div>
    </Dialog>
  );
}

/* ───────────── Нәтижелер ───────────── */

function Results({ o, onChange }: { o: AdminOlymp; onChange: (o: AdminOlymp) => void }) {
  const [log, setLog] = useState<AdminEntry | null>(null);
  const [rev, setRev] = useState<{ e: AdminEntry; verdict: "ok" | "dq" | "none" } | null>(null);
  const [fin, setFin] = useState(false);
  const [busy, setBusy] = useState(false);
  const list = o.entries ?? [];
  const started = list.filter((e) => e.startedAt);
  const groups = useMemo(() => {
    const m = new Map<string, AdminEntry[]>();
    for (const e of started) m.set(e.grade, [...(m.get(e.grade) ?? []), e]);
    return [...m.entries()];
  }, [started]);
  if (o.status === "cancelled") return <Notice>Олимпиада тоқтатылған: нәтиже есептелмейді.</Notice>;
  if (!o.scoredAt) return <Notice>Олимпиада жүріп жатыр. Тіркелген — {o.count}, бастаған — {o.started}. Нәтиже уақыт біткен соң осында шығады.</Notice>;
  const final = o.status === "final";
  const flagged = started.filter((e) => e.flags > 0 && e.review === "none").length;
  const finalize = async () => {
    setBusy(true);
    const r = await api<{ placed: number; promos: number; olymp: AdminOlymp }>(`/admin/olympiad/${o.id}`, { method: "POST", body: { t: "finalize" } });
    setBusy(false); setFin(false);
    if (!r.ok) { toast(r.error, "bad"); return; }
    toast(`Бекітілді: ${r.data.placed} диплом, ${r.data.promos} промокод`);
    onChange(r.data.olymp);
  };
  return (
    <>
      <Head title="Нәтижелер" text={final ? "Нәтиже бекітілген: дипломдар, промокодтар, XP мен медальдар берілді." : "Алдын ала нәтиже. Белгісі бар жұмыстарды қарап, «Дұрыс» не «Шеттету» деп белгіле, сосын нәтижені бекіт."}
        aside={!final && <Button variant="play" disabled={busy} onClick={() => setFin(true)}>Нәтижені бекіту</Button>} />
      {!final && flagged > 0 && <Notice tone="soft" className="mb-5">{flagged} жұмыста прокторинг белгісі бар, бірақ әлі қаралмаған.</Notice>}
      {groups.length === 0 ? <Empty title="Ешкім бастамаған" text="Бұл олимпиадада жұмыс тапсырған оқушы жоқ." /> : groups.map(([grade, rows]) => (
        <Card key={grade} className="mb-5 overflow-x-auto rounded-card p-0">
          <table className="w-full min-w-[860px] text-left text-[15px]">
            <caption className="px-5 pt-4 text-left font-bold">{grade} · {rows.length} қатысушы</caption>
            <thead className="text-[13.5px] text-muted"><tr>{["Орын", "Ойыншы", "Ұпай", "Уақыт", "Жауап", "Белгілер", "Тексеру", final ? "Диплом / промокод" : "Дәреже"].map((h) => <th key={h} scope="col" className="px-4 py-3 font-bold">{h}</th>)}</tr></thead>
            <tbody>{rows.map((e) => (
              <tr key={e.userId} className={cn("border-t border-line align-top", e.review === "dq" && "bg-bad-soft/50")}>
                <td className="tabular px-4 py-3 font-black">{e.place ?? "—"}</td>
                <td className="px-4 py-3 font-bold">{e.nick}</td>
                <td className="tabular px-4 py-3">{e.got ?? 0} / {e.max ?? 0}</td>
                <td className="tabular px-4 py-3">{clockText(e.ms ?? 0)}</td>
                <td className="tabular px-4 py-3">{e.answered ?? 0}</td>
                <td className="px-4 py-3">{e.flags ? <button type="button" onClick={() => setLog(e)} className="text-left text-[14px] font-bold text-bad underline-offset-2 hover:underline">{Object.entries(e.kinds).map(([k, n]) => `${EVENT_LABEL[k as EventKind] ?? k}: ${n}`).join(" · ")}</button> : <span className="text-muted">—</span>}</td>
                <td className="px-4 py-3">
                  <span className="block text-[14px]">{REVIEW[e.review] ?? e.review}{e.reviewNote ? ` · ${e.reviewNote}` : ""}</span>
                  {!final && <span className="mt-1.5 flex gap-1.5">
                    {e.review !== "ok" && <Button size="sm" variant="mist" onClick={() => setRev({ e, verdict: "ok" })}><ShieldCheck size={15} aria-hidden />Дұрыс</Button>}
                    {e.review !== "dq" && <Button size="sm" variant="danger" onClick={() => setRev({ e, verdict: "dq" })}><ShieldX size={15} aria-hidden />Шеттету</Button>}
                    {e.review !== "none" && <Button size="sm" variant="ghost" onClick={() => setRev({ e, verdict: "none" })}>Белгіні алу</Button>}
                  </span>}
                </td>
                <td className="px-4 py-3 text-[14px]">{final
                  ? e.diploma ? <><span className="block font-bold">{DEGREE[e.degree as Degree]?.short}</span><span className="block tabular">{e.diploma}</span>{e.promo && <span className="block tabular">{e.promo} · {e.promoOff}%{e.promoUsedAt ? " · қолданылды" : ""}</span>}</> : <span className="text-muted">—</span>
                  : e.degree ? DEGREE[e.degree as Degree]?.short : <span className="text-muted">—</span>}</td>
              </tr>
            ))}</tbody>
          </table>
        </Card>
      ))}
      {log && <LogDialog o={o} e={log} onClose={() => setLog(null)} />}
      {rev && <ReviewDialog o={o} x={rev} onClose={() => setRev(null)} onDone={onChange} />}
      <Dialog open={fin} onOpenChange={setFin} title="Нәтижені бекітесің бе?" text={`Әр сынып ішінде орын беріледі. Дәреже алғандарға диплом, қалғандарына қатысушы сертификаты, XP, жүлделілерге медаль және жеңілдік промокоды беріледі, бәріне хабарлама барады. Шеттетілгендер есепке алынбайды. Бекіткен соң өзгерту мүмкін емес.`}>
        <div className="flex flex-wrap justify-end gap-2.5"><Button variant="outline" onClick={() => setFin(false)}>Жоқ</Button><Button variant="play" disabled={busy} onClick={() => void finalize()}>Бекіту</Button></div>
      </Dialog>
    </>
  );
}

function LogDialog({ o, e, onClose }: { o: AdminOlymp; e: AdminEntry; onClose: () => void }) {
  const [list, setList] = useState<{ kind: string; at: number; ms: number | null }[] | null>(null);
  useEffect(() => { void api<{ log: { kind: string; at: number; ms: number | null }[] }>(`/admin/olympiad/${o.id}?log=${e.userId}`).then((r) => setList(r.ok ? r.data.log : [])); }, [o.id, e.userId]);
  const t0 = e.startedAt ?? o.meta.startAt;
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()} title={`${e.nick}: прокторинг журналы`} text="Тек оқиғаның түрі мен уақыты жазылады. Камера, экран суреті, мәтін жазылмайды.">
      {!list ? <Skeleton className="h-40 rounded-card" /> : list.length === 0 ? <p className="text-muted">Жазба жоқ.</p> : (
        <ol className="grid gap-1.5 text-[15px]">{list.map((x, i) => <li key={i} className="flex gap-3"><span className="tabular w-16 shrink-0 text-muted">+{clockText(Math.max(0, x.at - t0))}</span><span>{EVENT_LABEL[x.kind as EventKind] ?? x.kind}{x.ms ? ` · ${Math.round(x.ms / 1000)} с` : ""}</span></li>)}</ol>
      )}
    </Dialog>
  );
}

function ReviewDialog({ o, x, onClose, onDone }: { o: AdminOlymp; x: { e: AdminEntry; verdict: "ok" | "dq" | "none" }; onClose: () => void; onDone: (o: AdminOlymp) => void }) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const send = async () => {
    setBusy(true);
    const r = await api<AdminOlymp>(`/admin/olympiad/${o.id}`, { method: "POST", body: { t: "review", user: x.e.userId, verdict: x.verdict, note: note.trim() || null } });
    setBusy(false);
    if (!r.ok) { toast(r.error, "bad"); return; }
    toast("Сақталды"); onDone(r.data); onClose();
  };
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()} title={x.verdict === "dq" ? `${x.e.nick}: шеттету` : x.verdict === "ok" ? `${x.e.nick}: дұрыс деп тану` : `${x.e.nick}: белгіні алу`}
      text={x.verdict === "dq" ? "Нәтижесі есепке алынбайды: орын, диплом, промокод берілмейді. Оқушыға «ереже бұзылды» деген хабар барады." : undefined}>
      <Field label="Ескертпе (тек әкімшілерге көрінеді)">{(id) => <Input id={id} value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder="Мысалы: 3 рет беттен шықты, 40 с" />}</Field>
      <div className="mt-6 flex flex-wrap justify-end gap-2.5"><Button variant="outline" onClick={onClose}>Болдырмау</Button><Button variant={x.verdict === "dq" ? "danger" : "primary"} disabled={busy} onClick={() => void send()}>Сақтау</Button></div>
    </Dialog>
  );
}

/* ───────────── Промокод ───────────── */

export function AdminPromo() {
  const [code, setCode] = useState("");
  const [info, setInfo] = useState<PromoInfo | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [ask, setAsk] = useState(false);
  const [manager, setManager] = useState<string | null>(null);
  const [mInput, setMInput] = useState("");
  useEffect(() => {
    if (!SERVER) return;
    void api<{ manager?: string | null }>("/admin/olympiad").then((r) => { if (r.ok) { setManager(r.data.manager ?? null); setMInput(r.data.manager ?? ""); } });
  }, []);
  const find = useCallback(async () => {
    const c = promoSchema.safeParse(code);
    if (!c.success) { setErr(c.error.issues[0].message); setInfo(null); return; }
    const r = await api<{ promo: PromoInfo }>(`/admin/olympiad?promo=${encodeURIComponent(c.data)}`);
    if (r.ok) { setInfo(r.data.promo); setErr(null); } else { setErr(r.error); setInfo(null); }
  }, [code]);
  if (!SERVER) return <Local />;
  const use = async () => {
    if (!info) return;
    const r = await api<{ promo: PromoInfo }>("/admin/olympiad", { method: "POST", body: { t: "promo", code: info.code } });
    setAsk(false);
    if (r.ok) { setInfo(r.data.promo); toast("Промокод қолданылды деп белгіленді"); } else toast(r.error, "bad");
  };
  const saveManager = async () => {
    const r = await api<{ manager: string | null }>("/admin/olympiad", { method: "POST", body: { t: "manager", manager: mInput.trim() || null } });
    if (r.ok) { setManager(r.data.manager); toast(r.data.manager ? "Менеджер сақталды" : "Менеджер өшірілді"); } else toast(r.error, "bad");
  };
  return (
    <>
      <Head title="Промокодтар" text="Оқушы «Жеңілдікті алу» батырмасын басқанда, промокоды бар хабарлама менеджердің Telegram-ына ашылады. Менеджер кодты осында тексеріп, оқушыны курсқа жазғанда «қолданылды» деп белгілейді." />
      <Card className="rounded-card p-5 sm:p-7">
        <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); void find(); }}>
          <Field label="Промокод" className="w-full max-w-[320px]">{(id) => <Input id={id} value={code} onChange={(e) => setCode(e.target.value)} placeholder="OL-XXXX-XXXX" autoComplete="off" className="tabular uppercase" />}</Field>
          <Button type="submit">Тексеру</Button>
        </form>
        {err && <Notice tone="bad" className="mt-5">{err}</Notice>}
        {info && (
          <div className="mt-6 grid gap-1.5 rounded-card bg-mist p-5 text-[16px]">
            <p className="tabular text-[20px] font-black">{info.code}</p>
            <p><b>{info.nick}</b> · {info.grade}</p>
            <p>{info.title} · {info.degree ? DEGREE[info.degree].title : "—"}</p>
            <p className="text-[18px] font-black">Жеңілдік: {info.off}%</p>
            <p className={cn(info.expired && "font-bold text-bad")}>Мерзімі: {kzWhen(info.until)}{info.expired ? " · өтіп кеткен" : ""}</p>
            {info.usedAt ? <Badge tone="line" className="mt-2 justify-self-start">Қолданылған: {kzWhen(info.usedAt)}{info.usedBy ? ` · ${info.usedBy}` : ""}</Badge>
              : !info.expired && <Button variant="play" className="mt-3 justify-self-start" onClick={() => setAsk(true)}>Қолданылды деп белгілеу</Button>}
          </div>
        )}
      </Card>
      <Card className="mt-6 rounded-card p-5 sm:p-7">
        <h2 className="text-[19px] font-bold">Менеджердің Telegram аты</h2>
        <p className="mt-1 mb-4 text-[15px] text-muted">{manager ? `Қазір: @${manager}.` : "Әлі қойылмаған: оқушы «Жеңілдікті алу» батырмасын көрмейді, тек промокодты көшіре алады."}</p>
        <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); void saveManager(); }}>
          <Field label="Telegram аты" className="w-full max-w-[320px]">{(id) => <Input id={id} value={mInput} onChange={(e) => setMInput(e.target.value)} placeholder="@hisi_manager" autoComplete="off" />}</Field>
          <Button type="submit" variant="outline">Сақтау</Button>
        </form>
      </Card>
      <Dialog open={ask} onOpenChange={setAsk} title="Промокод қолданылды ма?" text={info ? `${info.code} · ${info.nick} · ${info.off}%. Бір код бір-ақ рет қолданылады, белгіні алу мүмкін емес.` : undefined}>
        <div className="flex flex-wrap justify-end gap-2.5"><Button variant="outline" onClick={() => setAsk(false)}>Жоқ</Button><Button variant="play" onClick={() => void use()}>Иә, қолданылды</Button></div>
      </Dialog>
    </>
  );
}
