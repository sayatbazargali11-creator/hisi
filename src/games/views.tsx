"use client";
import { DndContext, type DragEndEvent, KeyboardSensor, MouseSensor, PointerSensor, TouchSensor, closestCenter, useDraggable, useDroppable, useSensor, useSensors } from "@dnd-kit/core";
import { restrictToVertical } from "./dnd";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ArrowDown, ArrowUp, Check, Eye, FileText, GripVertical, Lock, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { type KeyboardEventHandler, type ReactNode, createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/primitives";
import { LAND, MAP_H, MAP_W, RIVERS, WATER, project } from "@/content/geo";
import type { Answer, Quiz } from "@/lib/engine";
import { cn } from "@/lib/utils";
import type { Task } from "./tasks";

export interface ViewProps<T> {
  task: T;
  /** Жауап тексерілді, енді тек нәтиже көрсетіледі */
  done: boolean;
  submit: (a: Answer[]) => void;
}
type Of<K extends Task["type"]> = Extract<Task, { type: K }>;

const ease = [0.22, 1, 0.36, 1] as const;

/* Ойын карточкасының күйлері: қалыпты, таңдалған, дұрыс, қате. Фон кез келген түсті болса да, карточка өз түсін сақтайды. */
const CARD = "bg-white paper";
const HELD = "bg-sun inked";
const GOOD = "bg-sun inked";
const BAD = "bg-ink lit";
const LIFT = "hover:shadow-[0_0_0_4px_rgb(255_255_255/0.3),0_14px_30px_-18px_rgb(20_16_58/0.6)]";

export function Question({ children, sub, small }: { children: ReactNode; sub?: ReactNode; small?: boolean }) {
  return (
    <div className="mb-7">
      <h2 className={cn("face text-balance", small ? "text-[clamp(21px,2.2vw,28px)] leading-[1.16]" : "text-[clamp(24px,3.1vw,40px)] leading-[1.1]")}>{children}</h2>
      {sub && <p className="mt-3 text-[16.5px] leading-relaxed">{sub}</p>}
    </div>
  );
}

/* ───────────── Жауап карточкалары ───────────── */

/** Лендингтегі демода пернетақта қысқартулары өшіріледі, әйтпесе олар бетті басып алады. */
export const ShortcutsContext = createContext(true);

const isTyping = (e: KeyboardEvent) => e.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);

/** right — дұрыс нұсқаның реті. Жауап берілгенше ол ешбір атрибутқа жазылмайды. */
export function Options({ options, right, picked, done, onPick, cols, big }: { options: ReactNode[]; right: number; picked: number | null; done: boolean; onPick: (i: number) => void; cols?: boolean; big?: boolean }) {
  const keys = useContext(ShortcutsContext);
  useEffect(() => {
    if (done || !keys) return;
    const f = (e: KeyboardEvent) => {
      const i = Number(e.key) - 1;
      if (!isTyping(e) && !e.metaKey && !e.ctrlKey && i >= 0 && i < options.length) { e.preventDefault(); onPick(i); }
    };
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, [done, onPick, options.length, keys]);
  return (
    <div className={cn("grid gap-3", cols && "sm:grid-cols-2")}>
      {options.map((x, i) => {
        const good = done && i === right;
        const bad = done && i === picked && i !== right;
        return (
          <motion.button key={i} type="button" disabled={done} onClick={() => onPick(i)} initial={{ opacity: 0, y: 8 }} animate={{ opacity: done && !good && !bad ? 0.72 : 1, y: 0 }} transition={{ duration: 0.22, delay: done ? 0 : i * 0.035, ease }}
            className={cn("group flex w-full items-center gap-3.5 rounded-[32px] text-left font-bold transition-[background-color,box-shadow] duration-200", big ? "min-h-[92px] px-5 py-5 text-[21px] leading-tight sm:min-h-[108px]" : "min-h-[62px] py-2.5 pr-6 pl-2.5 text-[17px] leading-snug", good ? GOOD : bad ? cn(BAD, "nudge") : CARD, !done && cn(LIFT, "active:bg-soft"))}>
            <span className={cn("grid size-[42px] shrink-0 place-items-center rounded-full bg-mist text-[16px] transition-colors", !done && "group-hover:bg-violet group-hover:text-white", good && "bg-ink text-white", bad && "bg-white text-ink")}>
              {good ? <Check size={21} strokeWidth={3} aria-label="Дұрыс жауап" /> : bad ? <X size={21} strokeWidth={3} aria-label="Қате жауап" /> : "ABCDEF"[i]}
            </span>
            <span>{x}</span>
          </motion.button>
        );
      })}
    </div>
  );
}

const short = (list: string[]) => list.every((x) => x.length <= 34);

export function QuizBody({ quiz, done, picked, onPick }: { quiz: Quiz; done: boolean; picked: number | null; onPick: (i: number) => void }) {
  const tf = quiz.label === "Дұрыс немесе бұрыс";
  return (
    <>
      {quiz.ctx && <blockquote className={cn("mb-6 rounded-card px-6 py-5 text-[16.5px] leading-[1.65]", CARD)}>{quiz.ctx}</blockquote>}
      <Question small={!!quiz.ctx}>{quiz.q}</Question>
      <Options options={quiz.options} right={quiz.right} picked={picked} done={done} onPick={onPick} cols={tf || short(quiz.options)} big={tf} />
    </>
  );
}

function QuizView({ task, done, submit }: ViewProps<Of<"quiz" | "truth">>) {
  const [picked, setPicked] = useState<number | null>(null);
  const q = task.quiz;
  const pick = useCallback((i: number) => { setPicked(i); submit([q.toAnswer(i)]); }, [q, submit]);
  return <QuizBody quiz={q} done={done} picked={picked} onPick={pick} />;
}

/* ───────────── 01. Уақыт машинасы ───────────── */

function TimeRow({ id, i, n, title, label, note, done, ok, held, onTap, onMove }: { id: string; i: number; n: number; title: string; label: string; note: string; done: boolean; ok?: boolean; held: boolean; onTap: () => void; onMove: (d: -1 | 1) => void }) {
  const { setNodeRef, attributes, listeners, transform, transition, isDragging } = useSortable({ id, disabled: done });
  // Тышқанмен бүкіл карточканы, саусақпен ұстап тұрып, пернетақтамен тұтқадан жылжытуға болады
  const { onKeyDown, ...grab } = listeners ?? {};
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform && { ...transform, scaleX: 1, scaleY: 1 }), transition }} className={cn("relative flex items-stretch gap-4 sm:gap-5", isDragging && "z-10")}>
      <div className="relative w-5 shrink-0" aria-hidden>
        <span className={cn("absolute left-1/2 w-1 -translate-x-1/2 bg-(--track)", i === 0 ? "top-1/2" : "-top-3", i === n - 1 ? "bottom-1/2" : "-bottom-3")} />
        <span className={cn("absolute top-1/2 left-1/2 size-[18px] -translate-x-1/2 -translate-y-1/2 rounded-full border-4 border-white transition-colors duration-300", done ? (ok ? "bg-sun" : "bg-ink") : "bg-ink/70")} />
      </div>
      <div {...grab} className={cn("flex min-h-[70px] flex-1 items-center rounded-[26px] select-none [-webkit-touch-callout:none] transition-[box-shadow,background-color] duration-200", done ? (ok ? GOOD : BAD) : held ? HELD : CARD, isDragging && "shadow-window")}>
        {!done && (
          <button type="button" aria-label={`${title}: сүйреп жылжыту`} className="grid h-full w-12 shrink-0 cursor-grab touch-none place-items-center self-stretch text-muted hover:text-ink active:cursor-grabbing" {...attributes} onKeyDown={onKeyDown as KeyboardEventHandler}><GripVertical size={21} strokeWidth={2.2} /></button>
        )}
        <button type="button" disabled={done} onClick={onTap} aria-pressed={held} className={cn("flex-1 py-3.5 pr-2 text-left text-[17px] leading-snug font-bold", done && "px-6")}>
          <AnimatePresence initial={false}>
            {done && <motion.span initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} transition={{ duration: 0.28, delay: 0.12 + i * 0.06 }} className="face tabular block text-[20px] leading-tight">{label}</motion.span>}
          </AnimatePresence>
          {title}
          {done && <span className="mt-1 block text-[15.5px] leading-snug font-normal text-muted">{note}</span>}
        </button>
        {!done && (
          <span className="flex shrink-0 pr-1.5 max-sm:flex-col">
            <button type="button" aria-label="Жоғары" disabled={i === 0} onClick={() => onMove(-1)} className="grid size-11 place-items-center rounded-full hover:bg-ink/8 disabled:opacity-25"><ArrowUp size={20} strokeWidth={2.2} /></button>
            <button type="button" aria-label="Төмен" disabled={i === n - 1} onClick={() => onMove(1)} className="grid size-11 place-items-center rounded-full hover:bg-ink/8 disabled:opacity-25"><ArrowDown size={20} strokeWidth={2.2} /></button>
          </span>
        )}
      </div>
    </li>
  );
}

function TimelineView({ task, done, submit }: ViewProps<Of<"timeline">>) {
  const [ids, setIds] = useState(() => task.events.map((e) => e.id));
  const [held, setHeld] = useState<string | null>(null);
  const [mine, setMine] = useState<string[]>([]);
  const by = Object.fromEntries(task.events.map((e) => [e.id, e]));
  const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 5 } }), useSensor(TouchSensor, { activationConstraint: { delay: 140, tolerance: 8 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const end = ({ active, over }: DragEndEvent) => {
    if (over && active.id !== over.id) setIds((l) => arrayMove(l, l.indexOf(String(active.id)), l.indexOf(String(over.id))));
  };
  const tap = (id: string) => {
    if (!held) return setHeld(id);
    if (held !== id) setIds((l) => { const a = [...l]; const x = a.indexOf(held); const y = a.indexOf(id); [a[x], a[y]] = [a[y], a[x]]; return a; });
    setHeld(null);
  };
  const right = [...task.events].sort((a, b) => a.year - b.year).map((e) => e.id);
  const check = () => { setMine(ids); setHeld(null); submit([{ t: "order", ids }]); setTimeout(() => setIds(right), 260); };
  return (
    <>
      <Question sub={done ? "Дұрыс рет осындай. Қою карточкалар басқа орында тұрған." : "Карточканы сүйре немесе екі карточканы кезекпен басып, орнын ауыстыр. Ең ерте оқиға жоғарыда тұрсын."}>Оқиғаларды хронологиялық ретпен орналастыр</Question>
      <DndContext id={task.key} sensors={sensors} collisionDetection={closestCenter} modifiers={[restrictToVertical]} onDragEnd={end}>
        <SortableContext items={ids} strategy={verticalListSortingStrategy}>
          <ol className="space-y-3">
            {ids.map((id, i) => {
              const e = by[id];
              return (
                <motion.div key={id} layout={done ? "position" : false} transition={{ duration: 0.34, ease }}>
                  <TimeRow id={id} i={i} n={ids.length} title={e.title} label={e.label} note={e.note} done={done} ok={mine.indexOf(id) === right.indexOf(id)} held={held === id} onTap={() => tap(id)} onMove={(d) => setIds((l) => arrayMove(l, i, i + d))} />
                </motion.div>
              );
            })}
          </ol>
        </SortableContext>
      </DndContext>
      {!done && <Action onClick={check}>Ретін тексеру</Action>}
    </>
  );
}

export function Action({ children, onClick, disabled }: { children: ReactNode; onClick: () => void; disabled?: boolean }) {
  const keys = useContext(ShortcutsContext);
  useEffect(() => {
    if (!keys) return;
    const f = (e: KeyboardEvent) => {
      if (e.key === "Enter" && !disabled && !(e.target instanceof HTMLButtonElement) && !isTyping(e)) { e.preventDefault(); e.stopImmediatePropagation(); onClick(); }
    };
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, [onClick, disabled, keys]);
  return <div className={cn("mt-7 flex justify-end", !disabled && "max-sm:sticky max-sm:bottom-3")}><Button size="lg" variant="play" disabled={disabled} onClick={onClick} className="max-sm:w-full">{children}</Button></div>;
}

/* ───────────── 02. Мен кіммін? ───────────── */

function WhoView({ task, done, submit }: ViewProps<Of<"who">>) {
  const { person, options } = task;
  const [open, setOpen] = useState(1);
  const [picked, setPicked] = useState<number | null>(null);
  const shown = done ? person.clues.length : open;
  const pick = useCallback((i: number) => { setPicked(i); submit([{ t: "person", id: person.id, v: options[i].id, hints: open - 1 }]); }, [options, person.id, open, submit]);
  return (
    <>
      <Question>Мен кіммін?</Question>
      <ol className="mb-5 space-y-2.5" aria-live="polite">
        {person.clues.slice(0, shown).map((x, i) => (
          <motion.li key={x} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.28, ease }} className={cn("flex items-baseline gap-4 rounded-[26px] px-5 py-3.5 text-[17px] leading-snug font-medium", CARD)}>
            <span aria-hidden className="face w-4 shrink-0 text-[20px] leading-none text-violet">{i + 1}</span>
            {x}
          </motion.li>
        ))}
      </ol>
      {!done && (
        <div className="mb-7 flex flex-wrap items-center gap-x-4 gap-y-2">
          <Button variant="outline" disabled={open >= person.clues.length} onClick={() => setOpen((x) => x + 1)}><Eye size={20} strokeWidth={2.2} />Тағы бір белгі</Button>
          <span className="text-[15.5px]">{open >= person.clues.length ? "Барлық белгі ашылды" : `Әр белгі ұпайды 2 XP-ге азайтады · ${open}/${person.clues.length}`}</span>
        </div>
      )}
      <Options options={options.map((x) => x.name)} right={options.indexOf(person)} picked={picked} done={done} onPick={pick} cols />
      {done && (
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, delay: 0.1, ease }} className={cn("mt-5 rounded-card p-6", CARD)}>
          <p className="face text-[24px] leading-tight">{person.name}</p>
          <p className="mt-1.5 text-[15.5px] text-muted">{person.role}{person.life ? ` · ${person.life}` : ""}</p>
        </motion.div>
      )}
    </>
  );
}

/* ───────────── 03. Тарихи карта ───────────── */

export function MapCanvas({ children, className }: { children?: ReactNode; className?: string }) {
  return (
    <div className={cn("paper relative w-full overflow-hidden rounded-card bg-[#dfd8f7]", className)} style={{ aspectRatio: `${MAP_W} / ${MAP_H}` }}>
      <svg viewBox={`0 0 ${MAP_W} ${MAP_H}`} className="absolute inset-0 h-full w-full" aria-hidden>
        <path d={LAND} fill="#fff" stroke="#b9abec" strokeWidth="1.6" />
        <path d={WATER} fill="#b5e6e8" stroke="#7fd0d3" strokeWidth="1" />
        <path d={RIVERS} fill="none" stroke="#93d7da" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      {children}
    </div>
  );
}

const at = (lon: number, lat: number) => {
  const [x, y] = project(lon, lat);
  return { left: `${(x / MAP_W) * 100}%`, top: `${(y / MAP_H) * 100}%` };
};

function MapView({ task, done, submit }: ViewProps<Of<"map">>) {
  const [picked, setPicked] = useState<string | null>(null);
  return (
    <>
      <Question>{task.place.q}</Question>
      <MapCanvas>
        {task.pins.map((p, i) => {
          const good = done && p.id === task.place.id;
          const bad = done && p.id === picked && !good;
          const pos = at(p.lon, p.lat);
          const flip = parseFloat(pos.left) > 72;
          return (
            <button key={p.id} type="button" disabled={done} aria-label={done ? p.name : `${i + 1}-нүкте`} onClick={() => { setPicked(p.id); submit([{ t: "place", id: task.place.id, v: p.id }]); }} style={pos} className="group absolute z-10 grid size-11 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full">
              <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ duration: 0.3, delay: i * 0.05, ease }} className={cn("grid size-[34px] place-items-center rounded-full border-[3px] border-white bg-violet text-[15px] font-bold text-white shadow-[0_3px_10px_rgb(20_16_58/0.35)] transition-[background-color,transform] duration-200 group-hover:scale-115 max-sm:size-[28px] max-sm:text-[14px]", good && "scale-115 bg-sun text-ink", bad && "bg-ink", done && !good && !bad && "bg-[#8f89b5]")}>
                {good ? <Check size={18} strokeWidth={3.4} /> : bad ? <X size={18} strokeWidth={3.4} /> : i + 1}
              </motion.span>
              {done && <span className={cn("pointer-events-none absolute top-1/2 -translate-y-1/2 rounded-full bg-white px-2 py-0.5 text-[14px] font-bold whitespace-nowrap", flip ? "right-10" : "left-10", !good && !bad && "text-muted max-sm:hidden")}>{p.name}</span>}
            </button>
          );
        })}
      </MapCanvas>
      <MapNote>Ақ нобай қазіргі Қазақстан аумағын бағдар үшін көрсетеді, тарихи шекара емес. Нүктелердің орны шамамен берілген.</MapNote>
    </>
  );
}

const MapNote = ({ children }: { children: ReactNode }) => <p className="mt-3 text-[14.5px] leading-relaxed text-muted">{children}</p>;

function RegionView({ task, done, submit }: ViewProps<Of<"region">>) {
  const { place, options } = task;
  const [picked, setPicked] = useState<number | null>(null);
  const pick = useCallback((i: number) => { setPicked(i); submit([{ t: "place", id: place.id, v: options[i].id }]); }, [options, place.id, submit]);
  const [x, y] = project(place.lon, place.lat);
  const rx = Math.abs(project(place.lon + (place.rx ?? 3), place.lat)[0] - x);
  const ry = Math.abs(project(place.lon, place.lat + (place.ry ?? 1.5))[1] - y);
  // Жиегі сәл толқынды пішін аймақтың нақты еместігін көрсетеді
  const blob = Array.from({ length: 28 }, (_, i) => {
    const a = (i / 28) * Math.PI * 2;
    const k = 1 + 0.07 * Math.sin(a * 3 + place.lon) + 0.05 * Math.cos(a * 5 + place.lat);
    return `${(x + rx * k * Math.cos(a)).toFixed(1)},${(y + ry * k * Math.sin(a)).toFixed(1)}`;
  }).join(" ");
  return (
    <>
      <Question>{place.q}</Question>
      <MapCanvas className="mb-5">
        <svg viewBox={`0 0 ${MAP_W} ${MAP_H}`} className="absolute inset-0 h-full w-full" aria-hidden>
          <motion.polygon points={blob} fill="var(--color-orange)" fillOpacity="0.32" stroke="var(--color-orange)" strokeWidth="3.5" strokeDasharray="10 8" strokeLinejoin="round" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.35 }} />
          {done && <text x={x} y={y + 6} textAnchor="middle" fontSize="24" fontWeight="700" fill="var(--color-ink)">{place.name}</text>}
        </svg>
      </MapCanvas>
      <MapNote>Тарихи шекара шамамен көрсетілген. Ақ нобай қазіргі Қазақстан аумағы, ол бағдар үшін ғана берілген.</MapNote>
      <div className="mt-5"><Options options={options.map((o) => o.name)} right={options.indexOf(place)} picked={picked} done={done} onPick={pick} cols /></div>
    </>
  );
}

/* ───────────── 04. Сәйкестендіру ───────────── */

function MatchView({ task, done, submit }: ViewProps<Of<"match">>) {
  const [links, setLinks] = useState<Record<string, string>>({});
  const [sel, setSel] = useState<{ side: "l" | "r"; id: string } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const nodes = useRef<Record<string, HTMLElement | null>>({});
  const [lines, setLines] = useState<{ id: string; d: string; ok: boolean }[]>([]);

  const measure = useCallback(() => {
    const b = box.current?.getBoundingClientRect();
    if (!b) return;
    setLines(Object.entries(links).flatMap(([l, r]) => {
      const p = nodes.current[`l${l}`]?.getBoundingClientRect();
      const q = nodes.current[`r${r}`]?.getBoundingClientRect();
      if (!p || !q) return [];
      const x1 = p.right - b.left, y1 = p.top + p.height / 2 - b.top, x2 = q.left - b.left, y2 = q.top + q.height / 2 - b.top;
      const m = (x2 - x1) / 2;
      return [{ id: l, d: `M${x1} ${y1}C${x1 + m} ${y1} ${x2 - m} ${y2} ${x2} ${y2}`, ok: l === r }];
    }));
  }, [links]);
  useLayoutEffect(() => {
    measure();
    const o = new ResizeObserver(measure);
    if (box.current) o.observe(box.current);
    return () => o.disconnect();
  }, [measure]);

  const link = (l: string, r: string) => setLinks((x) => ({ ...Object.fromEntries(Object.entries(x).filter(([a, b]) => a !== l && b !== r)), [l]: r }));
  const tap = (side: "l" | "r", id: string) => {
    if (sel && sel.side !== side) { link(side === "r" ? sel.id : id, side === "r" ? id : sel.id); return setSel(null); }
    setSel(sel?.id === id ? null : { side, id });
  };
  const check = () => {
    setSel(null);
    const label = (id: string) => task.left.find((x) => x.id === id)!.text;
    submit(task.left.map((x) => (task.kind === "date" ? { t: "date", id: x.id, v: label(links[x.id]) } : { t: "pair", id: x.id, v: links[x.id] })));
  };
  const taken = new Set(Object.values(links));
  const cell = (side: "l" | "r", x: { id: string; text: string }) => {
    const on = sel?.side === side && sel.id === x.id;
    const linked = side === "l" ? !!links[x.id] : taken.has(x.id);
    const ok = side === "l" ? links[x.id] === x.id : links[x.id] === x.id;
    return (
      <button key={side + x.id} ref={(el) => { nodes.current[side + x.id] = el; }} type="button" disabled={done} aria-pressed={on} onClick={() => tap(side, x.id)}
        className={cn("flex min-h-[68px] w-full items-center rounded-[24px] px-4 py-3 text-left text-[15.5px] leading-snug transition-[background-color,box-shadow] duration-200 sm:px-5 sm:text-[16.5px]", side === "l" ? "font-bold" : "font-medium", done ? (ok ? GOOD : BAD) : on ? HELD : CARD, !done && LIFT, linked && !done && "shadow-[inset_0_0_0_3px_var(--color-sun)]")}>
        {x.text}
      </button>
    );
  };
  const n = Object.keys(links).length;
  return (
    <>
      <Question sub={done ? undefined : "Сол жақтан біреуін, кейін оң жақтан оның жұбын таңда."}>{task.title}</Question>
      <div ref={box} className="relative grid grid-cols-[minmax(0,5fr)_minmax(0,7fr)] gap-x-9 sm:gap-x-24">
        <svg className="pointer-events-none absolute inset-0 h-full w-full overflow-visible" fill="none" aria-hidden>
          {lines.map((l) => <motion.path key={l.id + l.d} d={l.d} stroke={done && !l.ok ? "var(--color-ink)" : "var(--color-sun)"} strokeWidth="5" strokeLinecap="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.28, ease }} />)}
        </svg>
        <div className="flex flex-col gap-3">{task.left.map((x) => cell("l", x))}</div>
        <div className="flex flex-col gap-3">{task.right.map((x) => cell("r", x))}</div>
      </div>
      {done ? (
        task.left.some((x) => links[x.id] !== x.id) && (
          <div className={cn("mt-6 rounded-card p-6", CARD)}>
            <p className="mb-2.5 text-[17px] font-bold">Дұрыс жұптар</p>
            <ul className="space-y-2 text-[16.5px] leading-snug">{task.left.filter((x) => links[x.id] !== x.id).map((x) => <li key={x.id}><b>{x.text}</b> — {task.right.find((r) => r.id === x.id)?.text}</li>)}</ul>
          </div>
        )
      ) : <Action disabled={n < task.left.length} onClick={check}>{n < task.left.length ? `${n} / ${task.left.length} жұп` : "Жұптарды тексеру"}</Action>}
    </>
  );
}

/* ───────────── 05. Тарихи детектив ───────────── */

const DOC = { fact: "Факт", source: "Дереккөз", fiction: "Көркем реконструкция" } as const;

function CaseView({ task, done, submit }: ViewProps<Of<"case">>) {
  const { item, order } = task;
  const [open, setOpen] = useState<number[]>([0]);
  const [picked, setPicked] = useState<number | null>(null);
  const pick = useCallback((i: number) => { setPicked(i); submit([{ t: "case", id: item.id, v: order[i], hints: open.length - 1 }]); }, [item.id, order, open.length, submit]);
  return (
    <>
      <Question sub={item.brief}>«{item.title}» ісі</Question>
      <div className="mb-7 grid gap-3 sm:grid-cols-2">
        {item.docs.map((d, i) => {
          const on = done || open.includes(i);
          return on ? (
            <motion.article key={i} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.28, ease }} className={cn("rounded-card p-5", CARD, d.kind === "fiction" && "outline-3 -outline-offset-8 outline-dashed outline-violet/35")}>
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                <p className="text-[17px] leading-tight font-bold">{d.title}</p>
                <Badge tone={d.kind === "fiction" ? "soft" : "mist"}>{DOC[d.kind]}</Badge>
              </div>
              <p className={cn("text-[16px] leading-relaxed", d.kind === "fiction" && "text-muted italic")}>{d.text}</p>
            </motion.article>
          ) : (
            <button key={i} type="button" onClick={() => setOpen((x) => [...x, i])} className="group flex min-h-[128px] flex-col items-start justify-between rounded-card bg-white/16 p-5 text-left transition-colors duration-200 hover:bg-white/26">
              <span className="flex w-full items-center justify-between"><FileText size={25} strokeWidth={2.1} /><Lock size={20} strokeWidth={2.2} /></span>
              <span><span className="block text-[17px] font-bold">{i + 1}-айғақ</span><span className="text-[15px]">Ашу · 2 XP</span></span>
            </button>
          );
        })}
      </div>
      <p className="face mb-3.5 text-[23px] leading-tight">Қорытындың қандай?</p>
      <Options options={order.map((i) => item.options[i])} right={order.indexOf(item.answer)} picked={picked} done={done} onPick={pick} />
    </>
  );
}

/* ───────────── 08. Тарихи пазл ───────────── */

function Tile({ i, text, on, onTap }: { i: number; text: string; on: boolean; onTap: () => void }) {
  const { setNodeRef, attributes, listeners, transform, isDragging } = useDraggable({ id: `t${i}` });
  return (
    <button ref={setNodeRef} type="button" onClick={onTap} {...attributes} {...listeners} aria-pressed={on} style={{ transform: CSS.Translate.toString(transform) }} className={cn("min-h-[52px] cursor-grab touch-none rounded-[22px] px-4 py-2.5 text-left text-[15.5px] leading-snug font-bold transition-[box-shadow,background-color] duration-200 active:cursor-grabbing sm:px-5", on ? HELD : CARD, LIFT, isDragging && "relative z-20 shadow-window")}>{text}</button>
  );
}

function Slot({ id, text, done, ok, armed, onTap, hint }: { id: string; text?: string; done: boolean; ok: boolean; armed: boolean; onTap: () => void; hint: string }) {
  const { setNodeRef, isOver } = useDroppable({ id, disabled: done });
  return (
    <button ref={setNodeRef} type="button" disabled={done || (!text && !armed)} onClick={onTap} className={cn("grid min-h-[80px] w-full place-items-center rounded-[24px] px-3 py-3 text-center text-[15px] leading-snug transition-colors duration-200", text ? cn("font-bold", done ? (ok ? GOOD : BAD) : CARD) : "border-[3px] border-dashed border-white/55 bg-white/10 font-medium", armed && !text && "border-sun bg-white/22", isOver && "border-sun bg-white/30")}>{text ?? hint}</button>
  );
}

function PuzzleView({ task, done, submit }: ViewProps<Of<"puzzle">>) {
  const { item, tiles } = task;
  const [put, setPut] = useState<Record<string, number>>({});
  const [sel, setSel] = useState<number | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }), useSensor(TouchSensor, { activationConstraint: { delay: 60, tolerance: 8 } }), useSensor(KeyboardSensor));
  const place = (slot: string, i: number) => {
    if (Number(slot.split("-")[1]) !== tiles[i].col) return;
    setPut((p) => ({ ...Object.fromEntries(Object.entries(p).filter(([k, v]) => v !== i && k !== slot)), [slot]: i }));
    setSel(null);
  };
  const used = new Set(Object.values(put));
  const full = used.size === tiles.length;
  const end = ({ active, over }: DragEndEvent) => { if (over) place(String(over.id), Number(String(active.id).slice(1))); };
  const check = () => submit([{ t: "puzzle", id: item.id, v: item.rows.map((r, i) => [r[0], tiles[put[`${i}-1`]].text, tiles[put[`${i}-2`]].text]) }]);
  return (
    <DndContext id={task.key} sensors={sensors} collisionDetection={closestCenter} onDragEnd={end}>
      <Question sub={done ? undefined : "Әр датаға оқиғасы мен нәтижесін қой. Бөлшекті сүйре немесе алдымен бөлшекті, кейін ұяшықты бас."}>{item.title}</Question>
      <div className="grid grid-cols-[minmax(64px,0.6fr)_1fr_1fr] gap-2 sm:gap-3">
        {["Дата", "Оқиға", "Нәтиже"].map((x) => <p key={x} className="px-1 text-[15px] font-bold">{x}</p>)}
        {item.rows.map((row, i) => (
          <div key={row[0]} className="contents">
            <p className="face tabular flex items-center px-1 text-[17px] leading-tight sm:text-[25px]">{row[0]}</p>
            {([1, 2] as const).map((col) => {
              const slot = `${i}-${col}`;
              const t = put[slot] === undefined ? undefined : tiles[put[slot]].text;
              return <Slot key={slot} id={slot} text={t} done={done} ok={t === row[col]} armed={sel !== null && tiles[sel].col === col} hint={col === 1 ? "Оқиға" : "Нәтиже"} onTap={() => { if (sel !== null && tiles[sel].col === col) place(slot, sel); else if (t) setPut((p) => Object.fromEntries(Object.entries(p).filter(([k]) => k !== slot))); }} />;
            })}
          </div>
        ))}
      </div>
      {!done && (
        <>
          <div className="mt-6 grid grid-cols-2 gap-3 sm:gap-5">
            {([1, 2] as const).map((col) => (
              <div key={col}>
                <p className="mb-2.5 text-[15px] font-bold">{col === 1 ? "Оқиғалар" : "Нәтижелер"}</p>
                <div className="flex gap-2 max-sm:flex-col sm:flex-wrap">{tiles.map((t, i) => t.col === col && !used.has(i) && <Tile key={i} i={i} text={t.text} on={sel === i} onTap={() => setSel(sel === i ? null : i)} />)}</div>
              </div>
            ))}
          </div>
          <Action disabled={!full} onClick={check}>Пазлды тексеру</Action>
        </>
      )}
      {done && item.rows.some((r, i) => tiles[put[`${i}-1`]]?.text !== r[1] || tiles[put[`${i}-2`]]?.text !== r[2]) && (
        <div className={cn("mt-6 rounded-card p-6", CARD)}>
          <p className="mb-2.5 text-[17px] font-bold">Дұрыс тізбек</p>
          <ul className="space-y-2 text-[16.5px] leading-snug">{item.rows.map((r) => <li key={r[0]}><b className="tabular">{r[0]}</b> · {r[1]} → {r[2]}</li>)}</ul>
        </div>
      )}
    </DndContext>
  );
}

export function TaskView(p: ViewProps<Task>) {
  switch (p.task.type) {
    case "quiz":
    case "truth": return <QuizView {...p} task={p.task} />;
    case "timeline": return <TimelineView {...p} task={p.task} />;
    case "who": return <WhoView {...p} task={p.task} />;
    case "map": return <MapView {...p} task={p.task} />;
    case "region": return <RegionView {...p} task={p.task} />;
    case "match": return <MatchView {...p} task={p.task} />;
    case "case": return <CaseView {...p} task={p.task} />;
    case "puzzle": return <PuzzleView {...p} task={p.task} />;
  }
}
