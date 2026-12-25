"use client";
/**
 * Тапсырма редакторының өрістері: нұсқалар тізімі, ойын түрлерінің өрістері және «Дайын материалдан толтыру».
 * Олимпиада редакторы да, видеосабақ сұрақтары да осыны қолданады.
 */
import { Plus, Trash2, WandSparkles } from "lucide-react";
import { useMemo, useState } from "react";
import { PointPicker } from "@/components/map-picker";
import { Button } from "@/components/ui/button";
import { Field, Input, Segmented, Select, Textarea } from "@/components/ui/form";
import type { Content, Question } from "@/content/types";
import { DAILY_SIZE, DOC_KINDS, DOC_LABEL, type DocKind, LESSON_KINDS, TRUTH, type Task, type TaskKind } from "@/lib/olympiad";
import { useContent } from "@/lib/store";
import { cn } from "@/lib/utils";
import { STAGE } from "@/lessons/games";
import { TONE } from "@/components/look";

export const small = "h-11 text-[16px]";
type QuizItem = { q: string; options: string[]; right: number };
const emptyQuiz = (): QuizItem => ({ q: "", options: ["", "", "", ""], right: 0 });

export const blank = (kind: TaskKind): Task => {
  switch (kind) {
    case "quiz": return { kind, points: 1, ...emptyQuiz() };
    case "order": return { kind, points: 2, q: "Оқиғаларды ертеден кейінгіге қарай орналастыр.", items: ["", "", "", ""] };
    case "match": return { kind, points: 2, q: "Сәйкестендір.", rows: [["", ""], ["", ""], ["", ""], ["", ""]] };
    case "map": return { kind, points: 1, q: "", pins: [], right: 0 };
    case "source": return { kind, points: 1, title: "", text: "", origin: "", items: [emptyQuiz()] };
    case "truth": return { kind, points: 1, q: "", right: true };
    case "who": return { kind, points: 1, clues: ["", "", ""], options: ["", "", "", ""], right: 0 };
    case "case": return { kind, points: 2, title: "", brief: "", docs: [{ kind: "fact", title: "", text: "" }, { kind: "source", title: "", text: "" }], q: "Қорытындың қандай?", options: ["", "", ""], right: 0 };
    case "puzzle": return { kind, points: 3, q: "Әр датаға оқиғасы мен нәтижесін қой.", rows: [["", "", ""], ["", "", ""], ["", "", ""]] };
    case "boss": return { kind, points: 1, title: "Тақырып боссы", items: [emptyQuiz(), emptyQuiz(), emptyQuiz()] };
    case "daily": return { kind, points: 1, title: "Бес жылдам сұрақ", items: Array.from({ length: DAILY_SIZE }, emptyQuiz) };
    case "point": return { kind, points: 2, q: "", name: "", lon: 0, lat: 0, km: 150 };
  }
};

export function Lines({ label, list, min, max, onChange, disabled, mark, maxLength = 200, note }: { label: string; list: string[]; min: number; max: number; onChange: (x: string[]) => void; disabled: boolean; mark?: { right: number; set: (i: number) => void }; maxLength?: number; note?: string }) {
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-2 text-[15.5px] font-bold">{label}</legend>
      {list.map((x, i) => (
        <div key={i} className="flex items-center gap-2">
          {mark ? <input type="radio" aria-label={`${i + 1}-нұсқа дұрыс`} checked={mark.right === i} disabled={disabled} onChange={() => mark.set(i)} className="size-5 shrink-0 accent-ok" /> : <span className="tabular w-5 shrink-0 text-center text-[14px] font-bold text-muted">{i + 1}</span>}
          <Input aria-label={`${label}: ${i + 1}`} className={small} value={x} maxLength={maxLength} disabled={disabled} onChange={(e) => onChange(list.map((y, j) => (j === i ? e.target.value : y)))} />
          {!disabled && list.length > min && <Button variant="ghost" size="iconSm" aria-label={`${i + 1}-жолды өшіру`} onClick={() => { onChange(list.filter((_, j) => j !== i)); if (mark && mark.right >= i && mark.right > 0) mark.set(mark.right === i ? 0 : mark.right - 1); }}><Trash2 size={16} /></Button>}
        </div>
      ))}
      {!disabled && list.length < max && <Button variant="ghost" size="sm" className="justify-self-start" onClick={() => onChange([...list, ""])}><Plus size={15} aria-hidden />Тағы қосу</Button>}
      {(note || mark) && <p className="text-[13.5px] text-muted">{note ?? "Дұрыс жауаптың алдындағы шеңберді белгіле. Оқушыға нұсқалар араласып көрінеді."}</p>}
    </fieldset>
  );
}

/** Нұсқалар мен дұрыс жауап бірге өзгереді: жол өшкенде белгі дұрыс нұсқада қалады. */
function Choice({ x, onChange, disabled }: { x: { options: string[]; right: number }; onChange: (x: { options: string[]; right: number }) => void; disabled: boolean }) {
  const drop = (i: number) => onChange({ options: x.options.filter((_, j) => j !== i), right: x.right > i ? x.right - 1 : x.right === i ? 0 : x.right });
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-2 text-[15.5px] font-bold">Нұсқалар</legend>
      {x.options.map((o, i) => (
        <div key={i} className="flex items-center gap-2">
          <input type="radio" aria-label={`${i + 1}-нұсқа дұрыс`} checked={x.right === i} disabled={disabled} onChange={() => onChange({ ...x, right: i })} className="size-5 shrink-0 accent-ok" />
          <Input aria-label={`${i + 1}-нұсқа`} className={small} value={o} maxLength={200} disabled={disabled} onChange={(e) => onChange({ ...x, options: x.options.map((y, j) => (j === i ? e.target.value : y)) })} />
          {!disabled && x.options.length > 2 && <Button variant="ghost" size="iconSm" aria-label={`${i + 1}-нұсқаны өшіру`} onClick={() => drop(i)}><Trash2 size={16} /></Button>}
        </div>
      ))}
      {!disabled && x.options.length < 6 && <Button variant="ghost" size="sm" className="justify-self-start" onClick={() => onChange({ ...x, options: [...x.options, ""] })}><Plus size={15} aria-hidden />Нұсқа қосу</Button>}
      <p className="text-[13.5px] text-muted">Дұрыс жауаптың алдындағы шеңберді белгіле.</p>
    </fieldset>
  );
}

function QuizItems({ items, onChange, disabled, fixed }: { items: QuizItem[]; onChange: (x: QuizItem[]) => void; disabled: boolean; fixed?: boolean }) {
  const [open, setOpen] = useState(0);
  const put = (i: number, x: Partial<QuizItem>) => onChange(items.map((y, j) => (j === i ? { ...y, ...x } : y)));
  const truth = (x: QuizItem) => x.options.length === 2 && x.options[0] === TRUTH[0] && x.options[1] === TRUTH[1];
  return (
    <div className="grid gap-2">
      {items.map((x, i) => (
        <div key={i} className="rounded-[24px] bg-mist p-3.5">
          <div className="flex items-center gap-2.5">
            <button type="button" aria-expanded={open === i} onClick={() => setOpen(open === i ? -1 : i)} className="flex min-h-10 min-w-0 flex-1 items-center gap-3 text-left">
              <span className="tabular grid size-8 shrink-0 place-items-center rounded-full bg-ink text-[14px] font-black text-white">{i + 1}</span>
              <span className={cn("min-w-0 flex-1 truncate text-[15.5px] font-bold", !x.q && "text-muted")}>{x.q || "Сұрақ жазылмаған"}</span>
              <span className="hidden max-w-[34%] truncate text-[14px] font-medium text-ok sm:block">{x.options[x.right]}</span>
            </button>
            {!disabled && !fixed && items.length > 3 && <Button variant="ghost" size="iconSm" aria-label={`${i + 1}-сұрақты өшіру`} onClick={() => onChange(items.filter((_, j) => j !== i))}><Trash2 size={16} /></Button>}
          </div>
          {open === i && (
            <div className="mt-3 grid gap-3">
              <Textarea aria-label={`${i + 1}-сұрақ`} placeholder="Сұрақ не тұжырым" value={x.q} maxLength={600} disabled={disabled} onChange={(e) => put(i, { q: e.target.value })} />
              {!disabled && <Segmented label="Сұрақтың түрі" value={truth(x) ? "tf" : "mcq"} onChange={(v) => put(i, v === "tf" ? { options: [...TRUTH], right: 0 } : { options: ["", "", "", ""], right: 0 })} items={[{ id: "mcq", label: "Нұсқалары бар" }, { id: "tf", label: "Дұрыс / бұрыс" }]} />}
              {truth(x)
                ? <div className="flex gap-4">{TRUTH.map((t, k) => <label key={t} className="flex items-center gap-2 text-[16px] font-medium"><input type="radio" checked={x.right === k} disabled={disabled} onChange={() => put(i, { right: k })} className="size-5 accent-ok" />{t}</label>)}</div>
                : <Choice x={x} disabled={disabled} onChange={(y) => put(i, y)} />}
            </div>
          )}
        </div>
      ))}
      {!disabled && !fixed && items.length < 12 && <Button variant="ghost" size="sm" className="justify-self-start" onClick={() => { onChange([...items, emptyQuiz()]); setOpen(items.length); }}><Plus size={15} aria-hidden />Сұрақ қосу</Button>}
    </div>
  );
}

/** Ойын түрлерінің өрістері (олимпиаданың бес түрінен басқасы). */
export function GameFields({ t, onChange, disabled: dis }: { t: Task; onChange: (t: Task) => void; disabled: boolean }) {
  switch (t.kind) {
    case "truth": return (
      <>
        <Field label="Тұжырым">{(id) => <Textarea id={id} value={t.q} maxLength={600} disabled={dis} onChange={(e) => onChange({ ...t, q: e.target.value })} placeholder="Мысалы: Қазақ хандығының негізін Керей мен Жәнібек қалады." />}</Field>
        <Segmented label="Дұрыс жауап" value={t.right ? "1" : "0"} onChange={(v) => !dis && onChange({ ...t, right: v === "1" })} items={[{ id: "1", label: "Бұл дұрыс" }, { id: "0", label: "Бұл бұрыс" }]} />
      </>
    );
    case "who": return (
      <>
        <Lines label="Белгілер: қиынынан оңайына қарай" list={t.clues} min={2} max={6} maxLength={300} disabled={dis} onChange={(clues) => onChange({ ...t, clues })} note="Оқушы белгілерді бір-бірлеп ашады. Тұлғаның атын белгіге жазба." />
        <Choice x={t} disabled={dis} onChange={(x) => onChange({ ...t, ...x })} />
      </>
    );
    case "case": return (
      <>
        <Field label="Істің аты">{(id) => <Input id={id} className={small} value={t.title} maxLength={160} disabled={dis} onChange={(e) => onChange({ ...t, title: e.target.value })} placeholder="Мысалы: Отырар қалай құлады" />}</Field>
        <Field label="Істің мәні">{(id) => <Textarea id={id} value={t.brief} maxLength={800} disabled={dis} onChange={(e) => onChange({ ...t, brief: e.target.value })} />}</Field>
        <fieldset className="grid gap-2">
          <legend className="mb-2 text-[15.5px] font-bold">Айғақтар (2–6)</legend>
          {t.docs.map((d, i) => {
            const put = (x: Partial<typeof d>) => onChange({ ...t, docs: t.docs.map((y, j) => (j === i ? { ...y, ...x } : y)) });
            return (
              <div key={i} className="grid gap-2 rounded-[24px] bg-mist p-3.5">
                <div className="flex flex-wrap items-center gap-2">
                  <Input aria-label={`${i + 1}-айғақтың аты`} placeholder={`${i + 1}-айғақтың аты`} className={cn(small, "min-w-[180px] flex-1")} value={d.title} maxLength={160} disabled={dis} onChange={(e) => put({ title: e.target.value })} />
                  <Select aria-label="Айғақтың түрі" className="h-11 w-auto text-[15px]" value={d.kind} disabled={dis} onChange={(e) => put({ kind: e.target.value as DocKind })}>{DOC_KINDS.map((k) => <option key={k} value={k}>{DOC_LABEL[k]}</option>)}</Select>
                  {!dis && t.docs.length > 2 && <Button variant="ghost" size="iconSm" aria-label={`${i + 1}-айғақты өшіру`} onClick={() => onChange({ ...t, docs: t.docs.filter((_, j) => j !== i) })}><Trash2 size={16} /></Button>}
                </div>
                <Textarea aria-label={`${i + 1}-айғақтың мәтіні`} placeholder="Мәтіні" value={d.text} maxLength={1000} disabled={dis} onChange={(e) => put({ text: e.target.value })} />
              </div>
            );
          })}
          {!dis && t.docs.length < 6 && <Button variant="ghost" size="sm" className="justify-self-start" onClick={() => onChange({ ...t, docs: [...t.docs, { kind: "fact", title: "", text: "" }] })}><Plus size={15} aria-hidden />Айғақ қосу</Button>}
          <p className="text-[13.5px] text-muted">Ойдан жазылған мәтінді міндетті түрде «{DOC_LABEL.fiction}» деп белгіле: оқушы оның дерек емес екенін көреді.</p>
        </fieldset>
        <Field label="Сұрақ">{(id) => <Input id={id} className={small} value={t.q} maxLength={600} disabled={dis} onChange={(e) => onChange({ ...t, q: e.target.value })} />}</Field>
        <Choice x={t} disabled={dis} onChange={(x) => onChange({ ...t, ...x })} />
      </>
    );
    case "puzzle": return (
      <>
        <Field label="Тапсырма">{(id) => <Input id={id} className={small} value={t.q} maxLength={600} disabled={dis} onChange={(e) => onChange({ ...t, q: e.target.value })} />}</Field>
        <fieldset className="grid gap-2">
          <legend className="mb-2 text-[15.5px] font-bold">Дұрыс жолдар (3–6)</legend>
          {t.rows.map((r, i) => (
            <div key={i} className="flex items-center gap-2 rounded-[24px] bg-mist p-2.5">
              <div className="grid flex-1 gap-2 sm:grid-cols-[130px_1fr_1fr]">
                {["Дата", "Оқиға", "Нәтиже"].map((h, k) => <Input key={h} aria-label={`${i + 1}-жол: ${h}`} placeholder={h} className={small} value={r[k] ?? ""} maxLength={200} disabled={dis} onChange={(e) => onChange({ ...t, rows: t.rows.map((x, a) => (a === i ? x.map((y, b) => (b === k ? e.target.value : y)) : x)) })} />)}
              </div>
              {!dis && t.rows.length > 3 && <Button variant="ghost" size="iconSm" aria-label={`${i + 1}-жолды өшіру`} onClick={() => onChange({ ...t, rows: t.rows.filter((_, a) => a !== i) })}><Trash2 size={16} /></Button>}
            </div>
          ))}
          {!dis && t.rows.length < 6 && <Button variant="ghost" size="sm" className="justify-self-start" onClick={() => onChange({ ...t, rows: [...t.rows, ["", "", ""]] })}><Plus size={15} aria-hidden />Жол қосу</Button>}
        </fieldset>
      </>
    );
    case "boss": case "daily": return (
      <>
        <Field label={t.kind === "boss" ? "Босстың аты" : "Тақырыбы"}>{(id) => <Input id={id} className={small} value={t.title} maxLength={120} disabled={dis} onChange={(e) => onChange({ ...t, title: e.target.value })} />}</Field>
        <p className="-mb-1 text-[15.5px] font-bold">{t.kind === "boss" ? "Сұрақтар (3–12): әр дұрыс жауап боссқа бір соққы" : `Дәл ${DAILY_SIZE} сұрақ`}</p>
        <QuizItems items={t.items} disabled={dis} fixed={t.kind === "daily"} onChange={(items) => onChange({ ...t, items })} />
      </>
    );
    case "point": return (
      <>
        <Field label="Сұрақ">{(id) => <Input id={id} className={small} value={t.q} maxLength={600} disabled={dis} onChange={(e) => onChange({ ...t, q: e.target.value })} placeholder="Мысалы: Отырар қаласы қай жерде болған? Картадан көрсет." />}</Field>
        <div className="grid gap-2">
          <p className="text-[15.5px] font-bold">Дұрыс орын: картадан бас</p>
          <PointPicker value={t.lon || t.lat ? { lon: t.lon, lat: t.lat } : null} name={t.name} km={t.km} disabled={dis} onChange={(p, name) => onChange({ ...t, lon: p.lon, lat: p.lat, ...(name ? { name } : {}) })} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Орынның аты" hint="Жауаптан кейін көрінеді">{(id) => <Input id={id} className={small} value={t.name} maxLength={80} disabled={dis} onChange={(e) => onChange({ ...t, name: e.target.value })} />}</Field>
          <Field label={`Рұқсат етілген ауытқу: ${t.km} км`} hint="Картадағы жасыл шеңбердің ішіне басса, жауап дұрыс">{(id) => <input id={id} type="range" min={20} max={500} step={10} value={t.km} disabled={dis} onChange={(e) => onChange({ ...t, km: Number(e.target.value) })} className="h-11 w-full accent-ok" />}</Field>
        </div>
      </>
    );
    default: return null;
  }
}

/* ───────────── Дайын материалдан толтыру ───────────── */

const mix = <T,>(xs: T[]) => { const a = [...xs]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
/** Базада дұрыс жауап көбіне бірінші тұр, ал апталық сынақ нұсқаны әкімші енгізген ретпен көрсетеді. Сондықтан көшіргенде бір рет араласады («Дұрыс / Бұрыс» жұбынан басқасы). */
const ask = (x: Question): QuizItem => {
  const p = x.kind === "tf" ? x.options.map((_, i) => i) : mix(x.options.map((_, i) => i));
  return { q: cut(x.ctx ? `${x.ctx}\n\n${x.q}` : x.q, 600), options: p.map((i) => cut(x.options[i], 200)), right: p.indexOf(x.answer) };
};
const oneEach = <T,>(xs: T[], key: (x: T) => string) => { const seen = new Set<string>(); return xs.filter((x) => { const k = key(x).toLowerCase(); return !seen.has(k) && !!seen.add(k); }); };

/** Банктен таңдалатын нәрсе: жеке материал (items) немесе тұтас дәуір (era, кездейсоқ жиналады). */
function bankOf(kind: TaskKind, c: Content): { mode: "item" | "era"; list: { id: string; era: string; name: string }[] } | null {
  switch (kind) {
    case "quiz": return { mode: "item", list: c.questions.filter((x) => x.kind !== "tf").map((x) => ({ id: x.id, era: x.era, name: x.q })) };
    case "truth": return { mode: "item", list: c.questions.filter((x) => x.kind === "tf").map((x) => ({ id: x.id, era: x.era, name: x.q })) };
    case "who": return { mode: "item", list: c.people.filter((x) => x.clues.length > 1).map((x) => ({ id: x.id, era: x.era, name: x.name })) };
    case "case": return { mode: "item", list: c.cases.map((x) => ({ id: x.id, era: x.era, name: x.title })) };
    case "puzzle": return { mode: "item", list: c.puzzles.map((x) => ({ id: x.id, era: x.era, name: x.title })) };
    case "point": return { mode: "item", list: c.places.filter((x) => x.kind !== "region").map((x) => ({ id: x.id, era: x.era, name: x.name })) };
    case "map": return { mode: "item", list: c.places.filter((x) => x.kind !== "region").map((x) => ({ id: x.id, era: x.era, name: x.name })) };
    case "order": case "match": case "boss": case "daily": return { mode: "era", list: c.eras.map((x) => ({ id: x.id, era: x.id, name: x.title })) };
    case "source": return null;
  }
}

function fromBank(t: Task, id: string, c: Content): Task | null {
  const keep = { points: t.points };
  switch (t.kind) {
    case "quiz": { const x = c.questions.find((y) => y.id === id); return x ? { kind: "quiz", ...keep, ...ask(x), explain: x.explain } : null; }
    case "truth": { const x = c.questions.find((y) => y.id === id); return x ? { kind: "truth", ...keep, q: x.q, right: x.answer === 0, explain: x.explain } : null; }
    case "who": {
      const x = c.people.find((y) => y.id === id);
      if (!x) return null;
      const near = mix(c.people.filter((y) => y.id !== id && y.era === x.era)), far = mix(c.people.filter((y) => y.era !== x.era));
      const options = mix(oneEach([x, ...near, ...far], (y) => y.name).slice(0, 4)).map((y) => y.name);
      return { kind: "who", ...keep, clues: x.clues.slice(0, 6), options, right: options.indexOf(x.name), explain: x.bio };
    }
    case "case": { const x = c.cases.find((y) => y.id === id); return x ? { kind: "case", ...keep, title: x.title, brief: x.brief, docs: x.docs.slice(0, 6), q: "Қорытындың қандай?", options: x.options, right: x.answer, explain: x.explain } : null; }
    case "puzzle": { const x = c.puzzles.find((y) => y.id === id); return x ? { kind: "puzzle", ...keep, q: x.title, rows: x.rows.map((r) => [...r]), explain: x.explain } : null; }
    case "point": { const x = c.places.find((y) => y.id === id); return x ? { kind: "point", ...keep, q: x.q, name: x.name, lon: x.lon, lat: x.lat, km: t.km, explain: x.note } : null; }
    case "map": {
      const x = c.places.find((y) => y.id === id);
      if (!x) return null;
      // Алдамшы нүктелер дұрыс жауаппен қабаттаспауы үшін кемі 2 градус қашық болсын
      const pins = [x];
      for (const y of mix(c.places.filter((p) => p.kind !== "region" && p.id !== id))) if (pins.length < 4 && pins.every((p) => p.name !== y.name && Math.hypot(p.lon - y.lon, p.lat - y.lat) > 2)) pins.push(y);
      const list = mix(pins);
      return { kind: "map", ...keep, q: x.q, pins: list.map((p) => ({ name: p.name, lon: p.lon, lat: p.lat })), right: list.indexOf(x), explain: x.note };
    }
    case "order": { const list = oneEach(oneEach(mix(c.events.filter((x) => x.era === id)), (x) => String(Math.floor(x.year))), (x) => x.title).slice(0, 5).sort((a, b) => a.year - b.year); return list.length < 3 ? null : { kind: "order", ...keep, q: t.q, items: list.map((x) => cut(x.title, 200)), explain: cut(list.map((x) => `${x.label}: ${x.title}`).join("\n"), 800) }; }
    case "match": { const all = c.pairs.filter((x) => x.era === id), kind = mix(["term", "capital", "deed"]).find((k) => all.filter((x) => x.kind === k).length >= 4); const list = oneEach(oneEach(mix(kind ? all.filter((x) => x.kind === kind) : all), (x) => x.a), (x) => x.b).slice(0, 4); return list.length < 3 ? null : { kind: "match", ...keep, q: t.q, rows: list.map((x) => [cut(x.a, 200), cut(x.b, 200)]) }; }
    case "boss": case "daily": {
      const n = t.kind === "daily" ? DAILY_SIZE : 6, items = mix(c.questions.filter((x) => x.era === id && x.kind !== "context")).slice(0, n).map(ask);
      return items.length < (t.kind === "daily" ? DAILY_SIZE : 3) ? null : { ...t, title: c.eras.find((e) => e.id === id)?.title ?? t.title, items };
    }
    case "source": return null;
  }
}

/** exact — тек нақты бір материалды таңдауға болады, кездейсоқ жиналатын түрі көрсетілмейді. */
export function FillBank({ t, exact, onChange }: { t: Task; exact?: boolean; onChange: (t: Task) => void }) {
  const c = useContent();
  const bank = useMemo(() => bankOf(t.kind, c), [t.kind, c]);
  const [bad, setBad] = useState(false);
  if (!bank?.list.length || (exact && bank.mode === "era")) return null;
  const eras = [...c.eras].sort((a, b) => a.n - b.n);
  const pick = (id: string) => { if (!id) return; const x = fromBank(t, id, c); setBad(!x); if (x) onChange(x); };
  return (
    <div className="grid gap-1.5 rounded-[22px] bg-soft p-3">
      <label className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="flex items-center gap-2 text-[15px] font-bold text-brand-dark"><WandSparkles size={18} aria-hidden />Дайын материалдан толтыру</span>
        <Select value="" onChange={(e) => pick(e.target.value)} className="h-11 min-w-[200px] flex-1 text-[15.5px]">
          <option value="">{bank.mode === "era" ? "Дәуірді таңда: кездейсоқ жиналады" : "Платформадағы материалды таңда"}</option>
          {bank.mode === "era" ? bank.list.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)
            : eras.map((e) => { const own = bank.list.filter((x) => x.era === e.id); return own.length > 0 && <optgroup key={e.id} label={e.title}>{own.map((x) => <option key={x.id} value={x.id}>{cut(x.name, 90)}</option>)}</optgroup>; })}
        </Select>
      </label>
      {bad && <p className="px-1 text-[14px] font-medium text-bad">Бұл дәуірде материал жеткіліксіз. Басқасын таңда немесе өзің жаз.</p>}
    </div>
  );
}

/* ───────────── Ойын түрін таңдау ───────────── */

export function AddGame({ onAdd }: { onAdd: (k: TaskKind) => void }) {
  return (
    <section aria-label="Ойын қосу" className="mt-5 rounded-[28px] bg-mist p-4 sm:p-5">
      <p className="text-[17px] font-black">Ойын қосу</p>
      <p className="mt-0.5 mb-3.5 text-[14.5px] text-muted">Бір сабақта бірнеше түрін араластыруға болады. Картаға қатысты екеуі: «Тарихи карта» (дайын нүктелер) және «Картадан тап» (оқушы өзі басады).</p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
        {LESSON_KINDS.map(({ kind, title }) => {
          const { icon: Icon, tone } = STAGE[kind];
          return (
            <button key={kind} type="button" onClick={() => onAdd(kind)} className="group flex min-h-[60px] items-center gap-2.5 rounded-[20px] bg-white p-2 pr-3 text-left text-[14.5px] leading-tight font-bold transition-[translate,box-shadow] hover:-translate-y-0.5 hover:shadow-[0_10px_20px_-12px_rgb(20_16_58/0.5)]">
              <span className={cn("grid size-11 shrink-0 place-items-center rounded-[15px] transition-transform group-hover:-rotate-6", TONE[tone])}><Icon size={22} strokeWidth={2.3} aria-hidden /></span>{title}
            </button>
          );
        })}
      </div>
    </section>
  );
}
