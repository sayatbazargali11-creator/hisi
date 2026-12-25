"use client";
import { ArrowDown, ArrowUp, Plus, RotateCcw, Trash2 } from "lucide-react";
import { type ReactNode, useCallback, useMemo, useState } from "react";
import { PointPicker } from "@/components/map-picker";
import { Button } from "@/components/ui/button";
import { Dialog, Field, Input, Segmented, Select, Switch, Textarea } from "@/components/ui/form";
import { Notice } from "@/components/ui/primitives";
import { toast } from "@/components/ui/toast";
import { parseItem } from "@/content/schema";
import type { Case, Collection, Content, HEvent, ItemOf, Person, Place, Puzzle, Question, Status } from "@/content/types";
import { type Task, caseTask, mapTask, puzzleTask, timelineTask, whoTask } from "@/games/tasks";
import { ShortcutsContext, TaskView } from "@/games/views";
import { quizFromQuestion, rng } from "@/lib/engine";
import { putItem } from "@/lib/store";
import { cn } from "@/lib/utils";
import { type FieldSpec, SPEC, STATUS } from "./spec";

type Draft = Record<string, unknown>;
const str = (x: unknown) => (typeof x === "string" ? x : "");
const list = <T,>(x: unknown) => (Array.isArray(x) ? (x as T[]) : []);
const move = <T,>(l: T[], i: number, d: number) => { const a = [...l]; const [x] = a.splice(i, 1); a.splice(i + d, 0, x); return a; };

/** Тапсырманың оқушыға көрінетін түрі. Мәтін толмаған болса, көрсетілмейді. */
function previewTask(k: Collection, x: Draft, c: Content, seed: number): Task | null {
  const r = rng(seed);
  switch (k) {
    case "questions": { const q = quizFromQuestion(x as unknown as Question, r); return { type: q.label === "Дұрыс немесе бұрыс" ? "truth" : "quiz", key: `pv${seed}`, quiz: q }; }
    case "people": return { ...whoTask(x as unknown as Person, c, r), key: `pv${seed}` };
    case "places": return { ...mapTask(x as unknown as Place, c, r), key: `pv${seed}` };
    case "cases": return { ...caseTask(x as unknown as Case, r), key: `pv${seed}` };
    case "puzzles": return { ...puzzleTask(x as unknown as Puzzle, r), key: `pv${seed}` };
    case "events": { const e = x as unknown as HEvent; const years = new Set([e.year]); const others = c.events.filter((y) => y.id !== e.id && y.era === e.era && !years.has(y.year) && years.add(y.year)).slice(0, 3); return timelineTask([e, ...others], r, `pv${seed}`); }
    default: return null;
  }
}

function Preview({ k, x, c }: { k: Collection; x: Draft; c: Content }) {
  const [n, setN] = useState(1);
  const [done, setDone] = useState(false);
  const task = useMemo(() => previewTask(k, x, c, n), [k, x, c, n]);
  const submit = useCallback(() => setDone(true), []);
  if (!task) return <Notice>Бұл материалдың ойын көрінісі жоқ.</Notice>;
  return (
    <ShortcutsContext value={false}>
      <div className="rounded-hero bg-violet p-5 lit sm:p-7"><TaskView key={task.key} task={task} done={done} submit={submit} />{done && <p className="mt-5 border-t pt-4 text-[15.5px] leading-relaxed">{str(x.explain) || str(x.note) || str(x.bio)}</p>}</div>
      <Button variant="mist" size="sm" className="mt-4" onClick={() => { setN((v) => v + 1); setDone(false); }}><RotateCcw size={15} />Қайта көру</Button>
    </ShortcutsContext>
  );
}

function Repeat<T>({ value, onChange, blank, render, add, min = 0, max = 20 }: { value: T[]; onChange: (v: T[]) => void; blank: T; render: (x: T, set: (v: T) => void, i: number) => ReactNode; add: string; min?: number; max?: number }) {
  return (
    <div className="space-y-3">
      {value.map((x, i) => (
        <div key={i} className="flex gap-2 rounded-card bg-mist p-3 sm:p-4">
          <div className="flex-1 space-y-2.5">{render(x, (v) => onChange(value.map((y, k) => (k === i ? v : y))), i)}</div>
          <div className="flex flex-col">
            <Button variant="ghost" size="iconSm" aria-label="Жоғары жылжыту" disabled={i === 0} onClick={() => onChange(move(value, i, -1))}><ArrowUp size={16} /></Button>
            <Button variant="ghost" size="iconSm" aria-label="Төмен жылжыту" disabled={i === value.length - 1} onClick={() => onChange(move(value, i, 1))}><ArrowDown size={16} /></Button>
            <Button variant="ghost" size="iconSm" aria-label="Алып тастау" disabled={value.length <= min} onClick={() => onChange(value.filter((_, k) => k !== i))}><Trash2 size={16} /></Button>
          </div>
        </div>
      ))}
      {value.length < max && <Button variant="outline" size="sm" onClick={() => onChange([...value, blank])}><Plus size={15} />{add}</Button>}
    </div>
  );
}

function Picker({ value, onChange, options, empty }: { value: string[]; onChange: (v: string[]) => void; options: { id: string; label: string }[]; empty: string }) {
  if (!options.length) return <Notice>{empty}</Notice>;
  return <div className="flex flex-wrap gap-2">{options.map((o) => { const on = value.includes(o.id); return <button key={o.id} type="button" aria-pressed={on} onClick={() => onChange(on ? value.filter((x) => x !== o.id) : [...value, o.id])} className={cn("min-h-10 rounded-full border px-4 py-1.5 text-left text-[15.5px] transition-colors", on ? "border-brand bg-soft text-brand-dark" : "bg-white text-muted hover:text-ink")}>{o.label}</button>; })}</div>;
}

function Control({ f, id, x, set, c }: { f: FieldSpec; id: string; x: Draft; set: (patch: Draft) => void; c: Content }) {
  const v = x[f.key];
  const put = (value: unknown) => set({ [f.key]: value });
  const era = str(x.era) || c.chapters.find((y) => y.id === x.chapter)?.era || "";
  switch (f.kind) {
    case "text": return <Input id={id} value={str(v)} onChange={(e) => put(e.target.value)} />;
    case "point": return <PointPicker value={typeof x.lon === "number" && typeof x.lat === "number" ? { lon: x.lon, lat: x.lat } : null} name={str(x.name)} rx={x.kind === "region" ? Number(x.rx ?? 3) : undefined} ry={x.kind === "region" ? Number(x.ry ?? 1.5) : undefined} onChange={(p, name) => set({ lon: p.lon, lat: p.lat, ...(name && !str(x.name).trim() ? { name } : {}) })} />;
    case "area": return <Textarea id={id} value={str(v)} onChange={(e) => put(e.target.value)} />;
    case "number": return <Input id={id} type="number" step="any" value={v === undefined || Number.isNaN(v) ? "" : String(v)} onChange={(e) => put(e.target.value === "" ? undefined : Number(e.target.value))} />;
    case "select": return <Select id={id} value={String(v)} onChange={(e) => { const o = f.options.find(([k]) => String(k) === e.target.value); if (!o) return; if (f.key === "kind" && o[0] === "tf") set({ kind: "tf", options: ["Дұрыс", "Бұрыс"], answer: 0 }); else if (f.key === "kind" && x.kind === "tf") set({ kind: o[0], options: ["", "", "", ""], answer: 0 }); else put(o[0]); }}>{f.options.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>;
    case "era": return <Select id={id} value={str(v)} onChange={(e) => set({ era: e.target.value, ...("chapter" in x ? { chapter: c.chapters.find((y) => y.era === e.target.value)?.id ?? "" } : {}) })}>{c.eras.map((e) => <option key={e.id} value={e.id}>{e.title}</option>)}</Select>;
    case "chapter": return <Select id={id} value={str(v)} onChange={(e) => put(e.target.value)}>{("era" in x ? c.chapters.filter((y) => y.era === x.era) : c.chapters).map((y) => <option key={y.id} value={y.id}>{y.title}</option>)}</Select>;
    case "lines": return <Textarea id={id} value={list<string>(v).join("\n")} rows={5} onChange={(e) => put(e.target.value.split("\n"))} />;
    case "options": {
      const opts = list<string>(v);
      return <div role="radiogroup" aria-label={f.label} className="space-y-2">{opts.map((o, i) => <div key={i} className="flex items-center gap-2.5"><button type="button" role="radio" aria-checked={x.answer === i} aria-label={`${i + 1}-нұсқа дұрыс`} onClick={() => set({ answer: i })} className={cn("grid size-9 shrink-0 place-items-center rounded-full border-2 transition-colors", x.answer === i ? "border-ok" : "border-[#b9abec]")}>{x.answer === i && <span className="size-4 rounded-full bg-ok" />}</button><Input id={i === 0 ? id : undefined} aria-label={`${i + 1}-нұсқа`} value={o} disabled={x.kind === "tf"} onChange={(e) => put(opts.map((y, k) => (k === i ? e.target.value : y)))} /></div>)}</div>;
    }
    case "blocks": return <Repeat value={list<{ h: string; p: string }>(v)} onChange={put} blank={{ h: "", p: "" }} min={1} add="Бөлім қосу" render={(b, s) => <><Input aria-label="Тақырыпша" placeholder="Тақырыпша" value={b.h} onChange={(e) => s({ ...b, h: e.target.value })} /><Textarea aria-label="Мәтін" placeholder="Мәтін" value={b.p} onChange={(e) => s({ ...b, p: e.target.value })} /></>} />;
    case "docs": return <Repeat value={list<Case["docs"][number]>(v)} onChange={put} blank={{ kind: "fact", title: "", text: "" }} min={2} max={8} add="Айғақ қосу" render={(d, s) => <><div className="grid gap-2.5 sm:grid-cols-2"><Input aria-label="Айғақ атауы" placeholder="Айғақ атауы" value={d.title} onChange={(e) => s({ ...d, title: e.target.value })} /><Select aria-label="Айғақ түрі" value={d.kind} onChange={(e) => s({ ...d, kind: e.target.value as "fact" })}><option value="fact">Факт</option><option value="source">Дереккөз</option><option value="fiction">Көркем реконструкция</option></Select></div><Textarea aria-label="Айғақ мәтіні" placeholder="Мәтін" value={d.text} onChange={(e) => s({ ...d, text: e.target.value })} /></>} />;
    case "rows": { const rows = list<[string, string, string]>(v); return <div className="space-y-2.5">{rows.map((r, i) => <div key={i} className="grid gap-2 sm:grid-cols-[130px_1fr_1fr]">{(["Дата", "Оқиға", "Нәтиже"] as const).map((l, k) => <Input key={l} aria-label={`${i + 1}-жол, ${l}`} placeholder={l} value={r[k]} onChange={(e) => put(rows.map((y, n) => (n === i ? y.map((z, m) => (m === k ? e.target.value : z)) : y)))} />)}</div>)}</div>; }
    case "events": return <Picker value={list<string>(v)} onChange={put} empty="Бұл дәуірде оқиға жоқ. Алдымен «Даталар мен оқиғалар» бөлімінен қос." options={c.events.filter((e) => e.era === era).sort((a, b) => a.year - b.year).map((e) => ({ id: e.id, label: `${e.label} · ${e.title}` }))} />;
    case "people": return <Picker value={list<string>(v)} onChange={put} empty="Бұл дәуірде тұлға жоқ. Алдымен «Тарихи тұлғалар» бөлімінен қос." options={c.people.filter((e) => e.era === era).map((e) => ({ id: e.id, label: e.name }))} />;
  }
}

export function Editor({ k, item, c, canPublish, onClose }: { k: Collection; item: Draft; c: Content; canPublish: boolean; onClose: () => void }) {
  const s = SPEC[k];
  const [x, setX] = useState<Draft>(item);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [tab, setTab] = useState<"edit" | "view">("edit");
  const isNew = !(c[k] as { id: string }[]).some((y) => y.id === item.id);
  const base = k !== "sources" && k !== "achievements" && k !== "modes";
  const playable = ["questions", "people", "places", "cases", "puzzles", "events"].includes(k);
  const dirty = JSON.stringify(x) !== JSON.stringify(item);
  const clean = (): Draft => {
    const y = { ...x };
    for (const f of s.fields) {
      if (f.kind === "lines") y[f.key] = list<string>(y[f.key]).map((l) => l.trim()).filter(Boolean);
      if (f.when && !f.when(y)) delete y[f.key];
    }
    if (y.url === "") delete y.url;
    return y;
  };
  const save = () => {
    const r = parseItem(k, clean());
    if (!r.ok) { setErrors(r.errors); setTab("edit"); toast("Белгіленген өрістерді түзет", "bad"); return; }
    putItem(k, r.item as ItemOf<typeof k>);
    toast(isNew ? "Материал қосылды" : "Өзгеріс сақталды");
    onClose();
  };
  const view = () => { const r = parseItem(k, clean()); if (r.ok) { setErrors({}); setTab("view"); } else { setErrors(r.errors); toast("Алдымен міндетті өрістерді толтыр", "bad"); } };
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()} wide title={isNew ? `Жаңа ${s.one}` : s.name(item as never) || `Атаусыз ${s.one}`}>
      <form noValidate onSubmit={(e) => { e.preventDefault(); save(); }}>
        {playable && <Segmented label="Көрініс" value={tab} onChange={(t) => (t === "view" ? view() : setTab("edit"))} items={[{ id: "edit", label: "Өңдеу" }, { id: "view", label: "Оқушыға көрінуі" }]} className="mb-6 w-fit" />}
        {tab === "view" ? <Preview k={k} x={clean()} c={c} /> : (
          <div className="grid gap-x-4 gap-y-5 sm:grid-cols-2">
            {s.fields.filter((f) => !f.when || f.when(x)).map((f) => <Field key={f.key} label={f.label} hint={f.hint} error={errors[f.key]} className={f.wide ? "sm:col-span-2" : undefined}>{(id) => <Control f={f} id={id} x={x} c={c} set={(p) => setX((y) => ({ ...y, ...p }))} />}</Field>)}
            {base && <Field label="Дереккөздер" error={errors.sources} className="sm:col-span-2">{() => <Picker value={list<string>(x.sources)} onChange={(v) => setX((y) => ({ ...y, sources: v }))} empty="Дереккөз жоқ" options={c.sources.map((z) => ({ id: z.id, label: z.title }))} />}</Field>}
            {base && <div className="flex items-center justify-between gap-5 rounded-card bg-mist p-4 sm:col-span-2"><span><span className="block text-[15.5px] font-medium">Мұғалім тексерді</span><span className="text-[15.5px] text-muted">Қосылмаса, оқушыға «мұғалімнің тексеруін күтеді» деген белгі көрінеді</span></span><Switch label="Мұғалім тексерді" checked={x.verified === true} onChange={(v) => setX((y) => ({ ...y, verified: v || undefined }))} /></div>}
          </div>
        )}
        <div className="sticky -bottom-6 -mx-6 mt-7 flex flex-wrap items-center justify-between gap-3 border-t bg-white px-6 py-4">
          <Segmented<Status> label="Күйі" value={x.status as Status} onChange={(v) => setX((y) => ({ ...y, status: v }))} items={(canPublish || x.status === "published" ? (["draft", "review", "published"] as const) : (["draft", "review"] as const)).map((z) => ({ id: z, label: STATUS[z] }))} />
          <div className="flex gap-2"><Button variant="ghost" onClick={onClose}>Болдырмау</Button><Button type="submit" disabled={!dirty && !isNew}>Сақтау</Button></div>
        </div>
      </form>
    </Dialog>
  );
}
