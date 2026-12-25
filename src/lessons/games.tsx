"use client";
/**
 * Видеосабақ сұрақтарының ойын көріністері: платформадағы он ойынның бәрі, «Картадан тап» және дереккөзбен жұмыс.
 * Жауап экрандағы реттің нөмірімен беріледі, ұпайды сервер есептейді (lib/olympiad: markTask). review келгенше дұрыс жауап бұл жерде жоқ.
 */
import { ArrowDown, ArrowUp, CalendarCheck, Check, Crosshair, Crown, Eye, FileText, GripVertical, Hourglass, Lightbulb, Link as Chain, Lock, type LucideIcon, Map as MapIcon, Puzzle, Scale, ScrollText, Search, Swords, UserRoundSearch, X } from "lucide-react";
import { AnimatePresence, Reorder, motion, useDragControls } from "motion/react";
import { type KeyboardEvent, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Eagle } from "@/components/eagle";
import type { Tone } from "@/components/look";
import { Button } from "@/components/ui/button";
import { ZoomMap, DragPin, PinShape, circlePath } from "@/components/zoom-map";
import { project } from "@/content/geo";
import { type Answer, DOC_LABEL, type GeoPoint, type Mark, TRUTH, type TaskKind, type TaskView } from "@/lib/olympiad";
import { cn } from "@/lib/utils";
import { LETTERS } from "@/olympiad/tasks";

const EASE = [0.22, 1, 0.36, 1] as const;
const SPRING = { type: "spring", stiffness: 420, damping: 30 } as const;

/** Әр түрдің белгісі мен сахнаның түсі: платформадағы ойын карточкаларымен бірдей. */
export const STAGE: Record<TaskKind, { icon: LucideIcon; tone: Tone }> = {
  quiz: { icon: Lightbulb, tone: "sun" }, truth: { icon: Scale, tone: "teal" }, map: { icon: MapIcon, tone: "teal" }, point: { icon: Crosshair, tone: "blue" },
  order: { icon: Hourglass, tone: "violet" }, who: { icon: UserRoundSearch, tone: "orange" }, match: { icon: Chain, tone: "blue" }, puzzle: { icon: Puzzle, tone: "coral" },
  case: { icon: Search, tone: "coral" }, boss: { icon: Crown, tone: "ink" }, daily: { icon: CalendarCheck, tone: "violet" }, source: { icon: ScrollText, tone: "sun" },
};

interface Props { task: TaskView; value: Answer | undefined; onChange?: (a: Answer) => void; review?: Mark; /** Босс пен Daily қайталауы біткенде */ onSettled?: () => void }
type Of<K extends TaskView["kind"]> = Omit<Props, "task"> & { task: Extract<TaskView, { kind: K }> };

export function LessonBody(p: Props) {
  switch (p.task.kind) {
    case "quiz": return <><Prompt>{p.task.q}</Prompt><Picks options={p.task.options} value={one(p.value)} keyIdx={p.review?.key as number | undefined} onPick={p.onChange} /></>;
    case "truth": return <Truth {...p} task={p.task} />;
    case "map": return <Pins {...p} task={p.task} />;
    case "point": return <PointGame {...p} task={p.task} />;
    case "order": return <Timeline {...p} task={p.task} />;
    case "who": return <Who {...p} task={p.task} />;
    case "match": return p.task.cols.length > 1 ? <Grid {...p} task={p.task} /> : <Links {...p} task={p.task} />;
    case "puzzle": return <Grid {...p} task={p.task} heads={["Дата", "Оқиға", "Нәтиже"]} />;
    case "case": return <Case {...p} task={p.task} />;
    case "boss": case "daily": return <Series {...p} task={p.task} />;
    case "source": return <Source {...p} task={p.task} />;
  }
}

/** Жауап толық па: бірнеше ұяшықты түрлерде бәрі толтырылуы керек, әйтпесе «Тексеру» ашылмайды. */
export function isFull(a: Answer | undefined): boolean {
  if (a === undefined) return false;
  if (typeof a === "number") return a >= 0;
  return Array.isArray(a) ? (a as (number | number[])[]).every((x) => (Array.isArray(x) ? x.every((y) => y >= 0) : x >= 0)) : true;
}

const one = (v: Answer | undefined) => (typeof v === "number" ? v : -1);
const listOf = (v: Answer | undefined, n: number): number[] => (Array.isArray(v) && v.length === n ? (v as number[]) : Array(n).fill(-1));

const Prompt = ({ children, small }: { children: string; small?: boolean }) => <h3 className={cn("face mb-6 text-balance whitespace-pre-line", small ? "text-[clamp(20px,2vw,26px)] leading-[1.18]" : "text-[clamp(22px,2.6vw,33px)] leading-[1.14]")}>{children}</h3>;
const Tip = ({ children }: { children: string }) => <p className="-mt-3 mb-5 text-[15px] font-medium text-muted">{children}</p>;

const CARD = "bg-white text-ink shadow-[0_5px_0_rgb(20_16_58/0.2)]";
const PRESS = "transition-[translate,box-shadow,background-color,opacity] duration-200 enabled:cursor-pointer enabled:hover:-translate-y-0.5 enabled:active:translate-y-1 enabled:active:shadow-none";
const PICKED = "bg-white text-ink shadow-[0_0_0_4px_var(--pick),0_9px_0_2px_rgb(20_16_58/0.22)]";
const GOOD = "bg-ok text-white shadow-[0_0_0_3px_#fff]";
const BAD = "nudge bg-bad text-white shadow-[0_0_0_3px_rgb(255_255_255/0.75)]";

/** Нұсқа карточкалары. keyIdx — дұрыс нұсқа, тек жауап тексерілгеннен кейін келеді. */
export function Picks({ options, value, keyIdx, onPick, cols }: { options: string[]; value: number; keyIdx?: number; onPick?: (i: number) => void; cols?: boolean }) {
  const done = keyIdx !== undefined;
  return (
    <div className={cn("grid gap-3", cols && "sm:grid-cols-2")}>
      {options.map((o, i) => {
        const on = value === i, good = done && i === keyIdx, bad = done && on && !good;
        return (
          <motion.button key={i} type="button" disabled={!onPick} aria-pressed={on} onClick={() => onPick?.(i)} initial={{ opacity: 0, y: 16 }} animate={{ opacity: done && !good && !bad ? 0.62 : 1, y: 0 }} transition={{ duration: 0.28, delay: done ? 0 : 0.06 + i * 0.05, ease: EASE }}
            className={cn("group flex min-h-[62px] w-full items-center gap-3.5 rounded-[28px] py-2.5 pr-5 pl-2.5 text-left text-[17px] leading-snug font-bold", PRESS, good ? GOOD : bad ? BAD : on ? PICKED : CARD)}>
            <span className={cn("grid size-[42px] shrink-0 place-items-center rounded-full text-[16px] font-black transition-colors", good || bad ? "bg-white text-ink" : on ? "bg-(--pick) text-(--pick-ink)" : "bg-mist group-enabled:group-hover:bg-soft")}>
              {good ? <Check size={21} strokeWidth={3.2} className="pop-in" aria-label="Дұрыс жауап" /> : bad ? <X size={21} strokeWidth={3.2} aria-label="Қате жауап" /> : on ? <Check size={20} strokeWidth={3.2} className="pop-in" aria-hidden /> : LETTERS[i]}
            </span>
            <span className="min-w-0 flex-1">{o}</span>
          </motion.button>
        );
      })}
    </div>
  );
}

/* ───────────── Дұрыс немесе бұрыс ───────────── */

function Truth({ task, value, onChange, review }: Of<"truth">) {
  const v = one(value), key = review?.key as number | undefined;
  return (
    <>
      <motion.blockquote initial={{ opacity: 0, rotate: -2.5, y: 20 }} animate={{ opacity: 1, rotate: key === undefined ? (v === 0 ? 1.2 : v === 1 ? -1.2 : 0) : 0, y: 0 }} transition={SPRING}
        className="face relative mb-6 rounded-[30px] bg-white px-6 py-8 text-center text-[clamp(21px,2.4vw,30px)] leading-[1.2] text-balance whitespace-pre-line text-ink shadow-[0_16px_36px_-18px_rgb(20_16_58/0.6)] sm:px-10 sm:py-11">{task.q}</motion.blockquote>
      <div className="grid grid-cols-2 gap-3 sm:gap-4">
        {TRUTH.map((t, i) => {
          const good = key === i, bad = key !== undefined && v === i && !good, Icon = i === 0 ? Check : X;
          return (
            <motion.button key={t} type="button" disabled={!onChange} aria-pressed={v === i} onClick={() => onChange?.(i)} initial={{ opacity: 0, x: i ? 26 : -26 }} animate={{ opacity: key !== undefined && !good && !bad ? 0.62 : 1, x: 0 }} transition={{ ...SPRING, delay: key === undefined ? 0.1 : 0 }}
              className={cn("flex min-h-[104px] flex-col items-center justify-center gap-2 rounded-[30px] px-3 text-[19px] font-black sm:min-h-[124px] sm:text-[22px]", PRESS, good ? GOOD : bad ? BAD : v === i ? PICKED : CARD)}>
              <span className={cn("grid size-12 place-items-center rounded-full", good || bad ? "bg-white text-ink" : v === i ? "bg-(--pick) text-(--pick-ink)" : i === 0 ? "bg-ok-soft text-ok" : "bg-bad-soft text-bad")}><Icon size={26} strokeWidth={3.2} aria-hidden /></span>
              {t}
            </motion.button>
          );
        })}
      </div>
      {key !== undefined && <p className="mt-4 text-center text-[16px] font-bold">Дұрыс жауап: {TRUTH[key]}</p>}
    </>
  );
}

/* ───────────── Карта: дайын нүктелер ───────────── */

const MapNote = () => <p className="mt-2.5 text-[13.5px] text-muted">Ақ нобай қазіргі Қазақстан аумағын бағдар үшін көрсетеді, тарихи шекара емес. Нүктелердің орны шамамен берілген.</p>;

function Pins({ task, value, onChange, review }: Of<"map">) {
  const v = one(value), key = review?.key as number | undefined, names = review?.names;
  return (
    <>
      <Prompt>{task.q}</Prompt>
      <ZoomMap label="Карта: нүктені таңда">
        {(m) => task.pins.map((p, i) => {
          const good = key === i, bad = key !== undefined && v === i && !good, style = m.at(p.lon, p.lat);
          return style && (
            <DragPin key={i} tools={m} style={style} label={names?.[i] ?? `${i + 1}-нүкте`} active={v === i} onClick={onChange ? () => onChange(i) : undefined} className={cn(good || bad || v === i ? "z-20" : "z-10")}>
              <motion.span initial={{ y: -60, opacity: 0 }} animate={{ y: 0, opacity: 1, scale: v === i || good ? 1.18 : 1 }} transition={{ ...SPRING, delay: key === undefined ? i * 0.07 : 0 }} style={{ transformOrigin: "50% 100%" }} className="relative block">
                <PinShape color={good ? "var(--color-ok)" : bad ? "var(--color-bad)" : v === i ? "var(--color-violet)" : "var(--color-ink)"}>{good ? <Check size={16} strokeWidth={3.6} /> : bad ? <X size={16} strokeWidth={3.6} /> : i + 1}</PinShape>
              </motion.span>
              {names && <span className={cn(!good && !bad && "max-sm:hidden", "pop-in absolute top-full left-1/2 mt-1 max-w-[120px] -translate-x-1/2 rounded-full px-2 py-0.5 text-center text-[11.5px] leading-tight font-bold sm:text-[13px]", good ? "bg-ok text-white" : "bg-white/92 text-ink")}>{names[i]}</span>}
            </DragPin>
          );
        })}
      </ZoomMap>
      {onChange && <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Нүктелер">
        {task.pins.map((_, i) => <button key={i} type="button" aria-pressed={v === i} onClick={() => onChange(i)} className={cn("h-11 min-w-11 rounded-full px-4 text-[15px] font-black", v === i ? "bg-(--pick) text-(--pick-ink)" : "bg-white text-ink hover:bg-soft")}>{i + 1}</button>)}
      </div>}
      <MapNote />
    </>
  );
}

/* ───────────── Картадан тап: оқушы орынды өзі басып көрсетеді ───────────── */

const isPoint = (a: Answer | undefined): a is GeoPoint => !!a && typeof a === "object" && !Array.isArray(a);

function PointGame({ task, value, onChange, review }: Of<"point">) {
  const v = isPoint(value) ? value : null;
  const key = review ? (review.key as GeoPoint) : null;
  const hit = !!review && review.got > 0;
  const arrows = (e: KeyboardEvent) => {
    const d = { ArrowLeft: [-0.4, 0], ArrowRight: [0.4, 0], ArrowUp: [0, 0.3], ArrowDown: [0, -0.3] }[e.key];
    if (!d || !onChange) return;
    e.preventDefault();
    const p = v ?? { lon: 67, lat: 48 };
    onChange({ lon: Math.min(90, Math.max(45, p.lon + d[0])), lat: Math.min(56, Math.max(40, p.lat + d[1])) });
  };
  const a = v && project(v.lon, v.lat), b = key && project(key.lon, key.lat);
  return (
    <>
      <Prompt>{task.q}</Prompt>
      {onChange && <Tip>{v ? "Нүктені сүйреп түзете аласың. Дәлірек басу үшін картаны үлкейт." : `Картаға бас. Дұрыс жерден ${task.km} км-ге дейін ауытқуға болады.`}</Tip>}
      <div tabIndex={onChange ? 0 : undefined} onKeyDown={arrows} aria-label="Карта: көрсеткі пернелермен де жылжытуға болады" className="rounded-card">
        <ZoomMap label="Карта: орынды басып көрсет" onTap={onChange ? (p) => onChange(p) : undefined}
          svg={(k) => key && b && (
            <>
              <motion.path d={circlePath(key.lon, key.lat, task.km)} fill="var(--color-ok)" fillOpacity={0.18} stroke="var(--color-ok)" strokeWidth={2.4 / Math.sqrt(k)} strokeDasharray="8 6" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.55 }} />
              {a && !hit && <motion.path d={`M${a[0]} ${a[1]}L${b[0]} ${b[1]}`} fill="none" stroke="var(--color-bad)" strokeWidth={3 / Math.sqrt(k)} strokeLinecap="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.6, ease: EASE }} />}
            </>
          )}>
          {(m) => (
            <>
              {v && (
                <DragPin tools={m} style={m.at(v.lon, v.lat)} label="Сенің нүктең" onMove={onChange ? (p) => onChange(p) : undefined}>
                  <motion.span key={review ? "r" : "e"} initial={review ? false : { y: -70, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={SPRING} className="block"><PinShape color={!review ? "var(--color-violet)" : hit ? "var(--color-ok)" : "var(--color-bad)"} className="scale-110">{!review ? "?" : hit ? <Check size={16} strokeWidth={3.6} /> : <X size={16} strokeWidth={3.6} />}</PinShape></motion.span>
                </DragPin>
              )}
              {key && !hit && (
                <DragPin tools={m} style={m.at(key.lon, key.lat)} label={review?.names?.[0] ?? "Дұрыс орын"}>
                  <motion.span initial={{ y: -80, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ ...SPRING, delay: 0.5 }} className="block"><PinShape color="var(--color-ok)" className="scale-110"><Check size={16} strokeWidth={3.6} /></PinShape></motion.span>
                </DragPin>
              )}
              {key && review?.names?.[0] && m.at(key.lon, key.lat) && <motion.span initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.7 }} style={m.at(key.lon, key.lat)!} className="absolute z-20 mt-1.5 -translate-x-1/2 rounded-full bg-ok px-2.5 py-1 text-[13px] leading-tight font-bold whitespace-nowrap text-white">{review.names[0]}</motion.span>}
            </>
          )}
        </ZoomMap>
      </div>
      {review?.km !== undefined && <p className="tabular mt-3 text-[16.5px] font-bold">{hit ? `Дәл таптың: айырма ${review.km} км.` : `Дұрыс орыннан ${review.km} км қашық.`}</p>}
      <MapNote />
    </>
  );
}

/* ───────────── Уақыт машинасы ───────────── */

function TimelineRow({ x, i, n, text, onMove, good, bad, right }: { x: number; i: number; n: number; text: string; onMove?: (i: number, d: number) => void; good?: boolean; bad?: boolean; right?: number }) {
  const c = useDragControls();
  return (
    <Reorder.Item as="li" value={x} dragListener={false} dragControls={c} drag={onMove ? "y" : false} transition={SPRING} whileDrag={{ scale: 1.03, zIndex: 5 }}
      className={cn("relative flex items-center gap-3 rounded-[26px] py-2 pr-2 pl-3", good ? GOOD : bad ? "bg-bad text-white shadow-[0_0_0_3px_rgb(255_255_255/0.75)]" : CARD)}>
      <span className={cn("tabular grid size-10 shrink-0 place-items-center rounded-full text-[16px] font-black", good || bad ? "bg-white text-ink" : "bg-soft text-brand-dark")}>{good ? <Check size={19} strokeWidth={3.2} aria-label="дұрыс" /> : i + 1}</span>
      <span className="min-w-0 flex-1 py-1.5 text-[16.5px] leading-snug font-bold">{text}{bad && right !== undefined && <span className="tabular block text-[14px] font-semibold">Дұрыс орны: {right + 1}</span>}</span>
      {onMove && (
        <span className="flex shrink-0 items-center gap-1">
          <button type="button" aria-label={`${text}: жоғары`} disabled={i === 0} onClick={() => onMove(i, -1)} className="grid size-11 place-items-center rounded-full bg-mist enabled:hover:bg-soft disabled:opacity-30"><ArrowUp size={19} strokeWidth={2.6} /></button>
          <button type="button" aria-label={`${text}: төмен`} disabled={i === n - 1} onClick={() => onMove(i, 1)} className="grid size-11 place-items-center rounded-full bg-mist enabled:hover:bg-soft disabled:opacity-30"><ArrowDown size={19} strokeWidth={2.6} /></button>
          <span aria-hidden onPointerDown={(e) => c.start(e)} className="hidden size-9 cursor-grab touch-none place-items-center text-muted active:cursor-grabbing sm:grid"><GripVertical size={20} /></span>
        </span>
      )}
    </Reorder.Item>
  );
}

function Timeline({ task, value, onChange, review }: Of<"order">) {
  const n = task.items.length;
  const shown = Array.isArray(value) && value.length === n ? (value as number[]) : task.items.map((_, i) => i);
  const key = review?.key as number[] | undefined;
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= n) return;
    const next = [...shown];
    [next[i], next[j]] = [next[j], next[i]];
    onChange?.(next);
  };
  return (
    <>
      <Prompt>{task.q}</Prompt>
      {!review && <Tip>Жоғарыда ең ерте оқиға тұрсын: сүйре немесе жебемен ауыстыр.</Tip>}
      <div className="flex gap-3">
        <div aria-hidden className="flex w-5 shrink-0 flex-col items-center py-1">
          <span className="size-4 rounded-full bg-sun" /><span className="w-1 flex-1 rounded-full bg-linear-to-b from-sun to-white/50" /><Hourglass size={18} strokeWidth={2.6} className="mt-1" />
        </div>
        <Reorder.Group as="ol" axis="y" values={shown} onReorder={(v: number[]) => onChange?.(v)} className="grid min-w-0 flex-1 gap-2.5">
          {shown.map((x, i) => <TimelineRow key={x} x={x} i={i} n={n} text={task.items[x]} onMove={onChange ? move : undefined} good={key && key[i] === x} bad={key && key[i] !== x} right={key?.indexOf(x)} />)}
        </Reorder.Group>
      </div>
    </>
  );
}

/* ───────────── Мен кіммін? ───────────── */

function Who({ task, value, onChange, review }: Of<"who">) {
  const [open, setOpen] = useState(1);
  const key = review?.key as number | undefined;
  const shown = review ? task.clues.length : open;
  return (
    <>
      <div className="mb-6 grid gap-5 sm:grid-cols-[150px_1fr] sm:items-start">
        <motion.div initial={{ rotateY: 0 }} animate={{ rotateY: key === undefined ? 0 : 360 }} transition={{ duration: 0.8, ease: EASE }} className="mx-auto grid aspect-square w-[118px] place-items-center rounded-[34px] bg-ink text-white sm:w-full" style={{ transformPerspective: 700 }}>
          {key === undefined ? <UserRoundSearch className="size-[52%]" strokeWidth={1.8} aria-hidden /> : <span className="face px-3 text-center text-[17px] leading-tight text-balance sm:text-[19px]">{task.options[key]}</span>}
        </motion.div>
        <div>
          <Prompt>Мен кіммін?</Prompt>
          <ol className="-mt-2 grid gap-2" aria-live="polite">
            <AnimatePresence initial={false}>
              {task.clues.slice(0, shown).map((c, i) => (
                <motion.li key={i} initial={{ opacity: 0, x: -18, height: 0 }} animate={{ opacity: 1, x: 0, height: "auto" }} transition={{ duration: 0.34, ease: EASE }} className="overflow-hidden rounded-[22px] bg-white text-ink">
                  <span className="flex items-baseline gap-3.5 px-4.5 py-3 text-[16.5px] leading-snug font-semibold"><b className="face text-[19px] text-violet">{i + 1}</b>{c}</span>
                </motion.li>
              ))}
            </AnimatePresence>
          </ol>
          {!review && open < task.clues.length && <Button variant="outline" className="mt-3" onClick={() => setOpen((x) => x + 1)}><Eye size={19} strokeWidth={2.2} aria-hidden />Тағы бір белгі <span className="tabular opacity-70">{open}/{task.clues.length}</span></Button>}
        </div>
      </div>
      <Picks options={task.options} value={one(value)} keyIdx={key} onPick={onChange} cols />
    </>
  );
}

/* ───────────── Сәйкестендіру: екі бағанды сызықпен қосу ───────────── */

function Links({ task, value, onChange, review }: Of<"match">) {
  const rows = task.left.length, right = task.cols[0];
  const cur = Array.isArray(value) && value.length === rows ? (value as number[][]).map((r) => r[0]) : Array<number>(rows).fill(-1);
  const key = (review?.key as number[][] | undefined)?.map((r) => r[0]);
  const [sel, setSel] = useState<{ side: "l" | "r"; i: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const [lines, setLines] = useState<{ l: number; d: string }[]>([]);
  const sig = cur.join(",");

  // ResizeObserver бірінші рет те, өлшем өзгергенде де шақырылады: сызықтар карточкаларға ілесіп отырады
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const o = new ResizeObserver(() => {
      const b = el.getBoundingClientRect();
      setLines(sig.split(",").map(Number).flatMap((r, l) => {
        const p = r < 0 ? null : el.querySelector(`[data-l="${l}"]`)?.getBoundingClientRect(), q = r < 0 ? null : el.querySelector(`[data-r="${r}"]`)?.getBoundingClientRect();
        if (!p || !q) return [];
        const x1 = p.right - b.left, y1 = p.top + p.height / 2 - b.top, x2 = q.left - b.left, y2 = q.top + q.height / 2 - b.top, m = (x2 - x1) / 2;
        return [{ l, d: `M${x1} ${y1}C${x1 + m} ${y1} ${x2 - m} ${y2} ${x2} ${y2}` }];
      }));
    });
    o.observe(el);
    return () => o.disconnect();
  }, [sig, review]);

  const link = (l: number, r: number) => { onChange?.(cur.map((x, i) => [i === l ? r : x === r ? -1 : x])); setSel(null); };
  const tap = (side: "l" | "r", i: number) => {
    if (sel && sel.side !== side) { link(side === "l" ? i : sel.i, side === "r" ? i : sel.i); return; }
    setSel(sel?.side === side && sel.i === i ? null : { side, i });
  };
  const cell = "relative z-10 flex min-h-[60px] w-full items-center rounded-[24px] px-3.5 py-2.5 text-left text-[15px] leading-snug font-bold wrap-anywhere sm:px-4.5 sm:text-[16.5px]";
  return (
    <>
      <Prompt>{task.q}</Prompt>
      {!review && <Tip>Сол жақтан біреуін, сосын оң жақтағы жұбын бас.</Tip>}
      <div ref={box} className="relative grid grid-cols-2 gap-x-9 sm:gap-x-24">
        <svg aria-hidden className="pointer-events-none absolute inset-0 size-full overflow-visible">
          {lines.map((x) => <motion.path key={`${x.l}-${cur[x.l]}`} d={x.d} fill="none" stroke={key ? (key[x.l] === cur[x.l] ? "#fff" : "var(--color-bad)") : "var(--color-sun)"} strokeWidth="6" strokeLinecap="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.4, ease: EASE }} />)}
        </svg>
        <div className="grid gap-3">
          {task.left.map((t, i) => {
            const good = key && key[i] === cur[i], bad = key && !good;
            return (
              <button key={i} data-l={i} type="button" disabled={!onChange} aria-pressed={sel?.side === "l" && sel.i === i} onClick={() => tap("l", i)} className={cn(cell, PRESS, good ? GOOD : bad ? "bg-bad text-white" : sel?.side === "l" && sel.i === i ? PICKED : cur[i] >= 0 ? "bg-sun text-ink" : CARD)}>
                <span>{t}{bad && key && <span className="mt-0.5 block text-[13.5px] font-semibold">Дұрысы: {right[key[i]]}</span>}{!key && cur[i] >= 0 && <span className="sr-only">, жұбы: {right[cur[i]]}</span>}</span>
              </button>
            );
          })}
        </div>
        <div className="grid gap-3">
          {right.map((t, i) => <button key={i} data-r={i} type="button" disabled={!onChange} aria-pressed={sel?.side === "r" && sel.i === i} onClick={() => tap("r", i)} className={cn(cell, PRESS, sel?.side === "r" && sel.i === i ? PICKED : !key && cur.includes(i) ? "bg-sun text-ink" : CARD)}>{t}</button>)}
        </div>
      </div>
    </>
  );
}

/* ───────────── Тарихи пазл: ұяшықтарға бөлшек қою ───────────── */

function Grid({ task, value, onChange, review, heads }: (Of<"puzzle"> | Of<"match">) & { heads?: string[] }) {
  const rows = task.left.length, cols = task.cols.length;
  const cur: number[][] = Array.isArray(value) && value.length === rows ? (value as number[][]) : Array.from({ length: rows }, () => Array(cols).fill(-1));
  const key = review?.key as number[][] | undefined;
  const [want, setWant] = useState<{ r: number; c: number } | null>(null);
  const empty = (g: number[][]) => { for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) if (g[r][c] < 0) return { r, c }; return null; };
  const now = want && cur[want.r][want.c] < 0 ? want : empty(cur);
  const put = (r: number, c: number, v: number) => { const next = cur.map((row, i) => row.map((x, j) => (i === r && j === c ? v : x))); setWant(null); onChange?.(next); };
  const id = (c: number, v: number) => `t${task.n}-${c}-${v}`;
  return (
    <>
      <Prompt>{task.q}</Prompt>
      {!review && <Tip>Жарқырап тұрған ұяшыққа төмендегі бөлшекті таңда. Қойылғанын басса, қайтып түседі.</Tip>}
      <div className={cn("grid gap-2 sm:gap-2.5", cols > 1 ? "grid-cols-[minmax(62px,0.62fr)_1fr_1fr]" : "grid-cols-2")}>
        {heads?.map((h) => <p key={h} className="px-1 text-[14.5px] font-black">{h}</p>)}
        {task.left.map((l, r) => (
          <div key={r} className="contents">
            <p className={cn("flex items-center px-1 leading-tight", heads ? "face tabular text-[17px] sm:text-[23px]" : "text-[15.5px] font-bold sm:text-[17px]")}>{l}</p>
            {task.cols.map((col, c) => {
              const v = cur[r][c], good = key && v === key[r][c], bad = key && !good, hot = !key && now?.r === r && now.c === c;
              return (
                <button key={c} type="button" disabled={!onChange} onClick={() => (v >= 0 ? put(r, c, -1) : setWant({ r, c }))} aria-label={`${l}: ${heads?.[c + 1] ?? `${c + 1}-баған`}${v >= 0 ? `, ${col[v]}` : ", бос"}`}
                  className={cn("relative min-h-[70px] rounded-[22px]", v < 0 && "border-[3px] border-dashed", v < 0 && (hot ? "glow border-white bg-white/28" : "border-white/55 bg-white/12"))}>
                  {v >= 0 && <motion.span layoutId={key ? undefined : id(c, v)} transition={SPRING} className={cn("flex size-full min-h-[70px] flex-col justify-center rounded-[22px] px-2.5 py-2 text-left text-[13.5px] leading-snug font-bold wrap-anywhere sm:px-3 sm:text-[16px]", good ? GOOD : bad ? "bg-bad text-white" : CARD)}>{col[v]}{bad && <span className="mt-1 block text-[13px] font-semibold">Дұрысы: {col[key[r][c]]}</span>}</motion.span>}
                </button>
              );
            })}
          </div>
        ))}
      </div>
      {!review && now && (
        <div className="mt-6 rounded-[28px] bg-white/18 p-3.5 sm:p-4">
          <p className="mb-2.5 text-[15px] font-black">{heads ? `${task.left[now.r]}: ${heads[now.c + 1].toLowerCase()} қайсы?` : `«${task.left[now.r]}» жолына қайсы сай?`}</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {task.cols[now.c].map((t, i) => !cur.some((row) => row[now.c] === i) && (
              <motion.button key={id(now.c, i)} layoutId={id(now.c, i)} transition={SPRING} type="button" onClick={() => put(now.r, now.c, i)} className={cn("min-h-[54px] rounded-[22px] px-4 py-2.5 text-left text-[15.5px] leading-snug font-bold sm:text-[16.5px]", CARD, "cursor-pointer hover:bg-soft")}>{t}</motion.button>
            ))}
          </div>
        </div>
      )}
    </>
  );
}

/* ───────────── Тарихи детектив ───────────── */

function Case({ task, value, onChange, review }: Of<"case">) {
  const [open, setOpen] = useState<number[]>([0]);
  return (
    <>
      <Prompt>{`«${task.title}» ісі`}</Prompt>
      <p className="-mt-3 mb-5 max-w-[68ch] text-[16.5px] leading-relaxed whitespace-pre-line">{task.brief}</p>
      <div className="mb-7 grid gap-3 sm:grid-cols-2">
        {task.docs.map((d, i) => (review || open.includes(i) ? (
          <motion.article key={i} initial={review ? false : { opacity: 0, rotateX: -70, y: 10 }} animate={{ opacity: 1, rotateX: 0, y: 0 }} transition={{ duration: 0.45, ease: EASE }} style={{ transformPerspective: 900, transformOrigin: "50% 0" }} className={cn("rounded-[26px] bg-white p-5 text-ink", d.kind === "fiction" && "outline-3 -outline-offset-8 outline-dashed outline-violet/35")}>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2"><p className="text-[16.5px] leading-tight font-black">{d.title}</p><span className={cn("rounded-full px-2.5 py-1 text-[12.5px] font-bold", d.kind === "fiction" ? "bg-soft text-brand-dark" : "bg-mist")}>{DOC_LABEL[d.kind]}</span></div>
            <p className={cn("text-[15.5px] leading-relaxed whitespace-pre-line", d.kind === "fiction" && "text-[#5d5980] italic")}>{d.text}</p>
          </motion.article>
        ) : (
          <motion.button key={i} type="button" whileHover={{ rotate: i % 2 ? 1 : -1, y: -3 }} whileTap={{ scale: 0.97 }} transition={SPRING} onClick={() => setOpen((x) => [...x, i])} className="flex min-h-[124px] flex-col items-start justify-between rounded-[26px] border-[3px] border-dashed border-ink/45 bg-white/22 p-5 text-left hover:bg-white/34">
            <span className="flex w-full items-center justify-between"><FileText size={25} strokeWidth={2.1} aria-hidden /><Lock size={19} strokeWidth={2.4} aria-hidden /></span>
            <span><span className="block text-[17px] font-black">{i + 1}-айғақ</span><span className="text-[15px] font-medium">Ашып оқы</span></span>
          </motion.button>
        )))}
      </div>
      <Prompt small>{task.q}</Prompt>
      <Picks options={task.options} value={one(value)} keyIdx={review?.key as number | undefined} onPick={onChange} />
    </>
  );
}

/* ───────────── Boss Level мен Daily Challenge ───────────── */

const STRIKE_MS = 760;

/** Босс: қара сауытты қорғаушы. Тарихи тұлға емес, ойын кейіпкері. */
function BossArt({ down, className }: { down: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 160 170" aria-hidden className={className}>
      <path d="M30 70C6 56 2 28 14 8c5 22 17 34 36 40ZM130 70c24-14 28-42 16-62-5 22-17 34-36 40Z" fill="#e8e0fd" />
      <path d="M80 14c38 0 56 26 56 62v32c0 15-8 27-20 33l-36 21-36-21c-12-6-20-18-20-33V76c0-36 18-62 56-62Z" fill="#5a22d8" />
      <path d="M80 14c38 0 56 26 56 62v32c0 15-8 27-20 33l-36 21Z" fill="#3c13a0" />
      <path d="M72 8h16l4 62-12 10-12-10Z" fill="#ffcb0f" /><path d="M80 8h8l4 62-12 10Z" fill="#e0a800" />
      <path d="M38 80h84l-9 27H92l-12 15-12-15H47Z" fill="#0b0826" />
      {down
        ? <path d="m52 88 13 11m0-11L52 99m43-11 13 11m0-11L95 99" stroke="#8f88c4" strokeWidth="5" strokeLinecap="round" />
        : <g className="beat" style={{ transformBox: "fill-box", transformOrigin: "center" }}><path d="m48 86 24 8-5 8-15-3Z" fill="#ff6a1a" /><path d="m112 86-24 8 5 8 15-3Z" fill="#ff6a1a" /></g>}
      <path d="M58 132h44M64 142h32" stroke="#0b0826" strokeWidth="5" strokeLinecap="round" opacity=".55" />
    </svg>
  );
}

function Series({ task, value, onChange, review, onSettled }: Of<"boss" | "daily">) {
  const n = task.items.length, boss = task.kind === "boss";
  const cur = listOf(value, n), key = review?.key as number[] | undefined;
  const [i, setI] = useState(() => Math.max(0, cur.indexOf(-1)));
  // Жауап жаңа ғана тексерілсе, соққылар бір-бірден көрсетіледі; кейін қайта ашқанда бірден нәтиже
  const [played, setPlayed] = useState(() => (review ? n : 0));
  const settled = useRef(onSettled);
  useEffect(() => { settled.current = onSettled; });
  useEffect(() => {
    if (!review) return;
    if (played >= n) { settled.current?.(); return; }
    const t = setTimeout(() => setPlayed((x) => x + 1), played ? STRIKE_MS : 420);
    return () => clearTimeout(t);
  }, [review, played, n]);
  const wait = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(wait.current), []);

  const ok = (j: number) => !!key && key[j] === cur[j];
  const hits = key ? cur.slice(0, played).filter((_, j) => ok(j)).length : 0;
  const all = key ? key.filter((_, j) => ok(j)).length : 0;
  const lastHit = played > 0 && ok(played - 1);
  const over = !!key && played >= n;
  const ready = cur.filter((x) => x >= 0).length;
  const pick = (v: number) => {
    onChange?.(cur.map((x, j) => (j === i ? v : x)));
    clearTimeout(wait.current);
    const next = cur.findIndex((x, j) => j !== i && x < 0 && j > i), first = cur.findIndex((x, j) => j !== i && x < 0);
    const to = next >= 0 ? next : first;
    if (to >= 0) wait.current = setTimeout(() => setI(to), 340);
  };

  const verdict = all === n ? "Босс толық жеңілді!" : all * 10 >= n * 7 ? "Босс шегінді!" : "Босс әлі күшті";
  return (
    <>
      {boss ? (
        <div className="relative mb-6 overflow-hidden rounded-[30px] bg-white/10 px-4 pt-4 pb-5 sm:px-6">
          <div className="flex items-end justify-between gap-3">
            <motion.div key={`e${played}`} animate={played > 0 && !over ? (lastHit ? { x: [0, 34, 0] } : { x: [0, -12, 8, 0] }) : { x: 0 }} transition={{ duration: 0.5 }} className="w-[86px] shrink-0 sm:w-[124px]">
              <Eagle mood={over ? (all * 10 >= n * 7 ? "win" : "sad") : "fire"} sizes="124px" enter={false} className="h-auto w-full" />
            </motion.div>
            <div className="relative min-w-0 flex-1 pb-3 text-center">
              {over ? <p className="face pop-in text-[clamp(20px,2.6vw,32px)] leading-tight">{verdict}</p> : <Swords aria-hidden className={cn("mx-auto size-9 text-sun sm:size-11", !review && "sway")} strokeWidth={2} />}
              <AnimatePresence mode="popLayout">
                {review && played > 0 && !over && <motion.p key={played} initial={{ opacity: 0, y: 16, scale: 0.7 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -18 }} transition={SPRING} className={cn("face mt-1 text-[20px] sm:text-[25px]", lastHit ? "text-sun" : "text-[#ff9aa5]")}>{lastHit ? "Дәл тиді!" : "Мүлт кетті"}</motion.p>}
              </AnimatePresence>
            </div>
            <motion.div key={`b${played}`} animate={lastHit && !over ? { x: [0, 16, -10, 6, 0], rotate: [0, 7, -4, 2, 0] } : over && all === n ? { y: 14, rotate: 12, opacity: 0.55 } : { x: 0 }} transition={{ duration: 0.5, delay: lastHit && !over ? 0.12 : 0 }} className="w-[92px] shrink-0 sm:w-[132px]"><BossArt down={over && all * 10 >= n * 7} className="h-auto w-full" /></motion.div>
          </div>
          <div className="mt-3 flex items-center justify-between gap-3 text-[14.5px] font-bold"><span className="truncate">{task.title}</span><span className="tabular shrink-0">{review ? `Қуаты ${n - hits} / ${n}` : `Дайын соққы ${ready} / ${n}`}</span></div>
          <div role="img" aria-label={review ? `Босстың қуаты ${n - hits} / ${n}` : `Босстың қуаты толық, ${n}`} className="mt-1.5 flex gap-1">
            {Array.from({ length: n }, (_, j) => <span key={j} className="h-3.5 flex-1 overflow-hidden rounded-full bg-white/18"><motion.span initial={false} animate={{ scaleX: j < n - hits ? 1 : 0 }} transition={{ duration: 0.35, ease: EASE }} style={{ transformOrigin: "0 50%" }} className="block size-full rounded-full bg-linear-to-r from-orange to-coral" /></span>)}
          </div>
        </div>
      ) : <Prompt>{task.title}</Prompt>}

      <ol className="mb-5 flex flex-wrap gap-2" aria-label="Сұрақтар">
        {task.items.map((_, j) => {
          const shown = !!key && j < played, good = shown && ok(j);
          return (
            <li key={j}>
              <button type="button" disabled={!!review} aria-current={!review && j === i ? "step" : undefined} aria-label={`${j + 1}-сұрақ${cur[j] >= 0 ? ", жауап берілді" : ""}`} onClick={() => setI(j)}
                className={cn("tabular grid size-11 place-items-center rounded-full text-[15.5px] font-black transition-[background-color,scale]", shown ? cn("pop-in", good ? "bg-ok text-white ring-3 ring-white" : "bg-bad text-white ring-3 ring-white/70") : cur[j] >= 0 ? "bg-sun text-ink" : "bg-white/24", !review && j === i && "scale-110 outline-3 outline-offset-2 outline-current")}>
                {shown ? (good ? <Check size={20} strokeWidth={3.2} aria-label="дұрыс" /> : <X size={20} strokeWidth={3.2} aria-label="қате" />) : j + 1}
              </button>
            </li>
          );
        })}
      </ol>

      {!review && (
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={i} initial={{ opacity: 0, x: 40 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -40 }} transition={{ duration: 0.2, ease: EASE }}>
            <Prompt small>{task.items[i].q}</Prompt>
            <Picks options={task.items[i].options} value={cur[i]} onPick={pick} cols />
          </motion.div>
        </AnimatePresence>
      )}
      {over && key && (
        <ol className="grid gap-2">
          {task.items.map((x, j) => (
            <motion.li key={j} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25, delay: j * 0.04 }} className="flex gap-3 rounded-[24px] bg-white p-3 pr-4 text-ink">
              <span className={cn("grid size-9 shrink-0 place-items-center rounded-full text-white", ok(j) ? "bg-ok" : "bg-bad")}>{ok(j) ? <Check size={18} strokeWidth={3.2} aria-label="дұрыс" /> : <X size={18} strokeWidth={3.2} aria-label="қате" />}</span>
              <span className="min-w-0 text-[15.5px] leading-snug"><b className="block">{x.q}</b><span className="text-ok">{x.options[key[j]]}</span>{!ok(j) && cur[j] >= 0 && <span className="text-bad line-through decoration-2"> {x.options[cur[j]]}</span>}</span>
            </motion.li>
          ))}
        </ol>
      )}
    </>
  );
}

/* ───────────── Дереккөзбен жұмыс ───────────── */

function Source({ task, value, onChange, review }: Of<"source">) {
  const cur = listOf(value, task.items.length), key = review?.key as number[] | undefined;
  return (
    <>
      <motion.article initial={{ opacity: 0, y: 20, rotate: -0.8 }} animate={{ opacity: 1, y: 0, rotate: 0 }} transition={{ duration: 0.45, ease: EASE }} className="mb-7 rounded-[28px] bg-[#fffdf5] p-6 text-ink shadow-[0_18px_36px_-22px_rgb(20_16_58/0.7)] sm:p-8">
        <h3 className="face text-[clamp(20px,2vw,26px)] leading-tight">{task.title}</h3>
        <p className="mt-3.5 max-w-[70ch] text-[16.5px] leading-relaxed whitespace-pre-line">{task.text}</p>
        {task.origin && <p className="mt-3.5 text-[14px] text-[#5d5980]">Дереккөз: {task.origin}</p>}
      </motion.article>
      <div className="grid gap-8">
        {task.items.map((x, j) => (
          <section key={j}>
            <Prompt small>{`${j + 1}. ${x.q}`}</Prompt>
            <Picks options={x.options} value={cur[j]} keyIdx={key?.[j]} onPick={onChange ? (i) => onChange(cur.map((y, k) => (k === j ? i : y))) : undefined} />
          </section>
        ))}
      </div>
    </>
  );
}
