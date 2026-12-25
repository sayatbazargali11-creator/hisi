"use client";
/**
 * Олимпиада тапсырмаларының экрандағы түрі. Оқушы беті, тексерудегі жауаптар және мұғалімнің «оқушы көзімен» қарауы осыны қолданады.
 * Жауап экрандағы реттің нөмірімен беріледі (lib/olympiad: Answer).
 */
import { ArrowDown, ArrowUp, Check, ChevronDown, X } from "lucide-react";
import { project, MAP_H, MAP_W } from "@/content/geo";
import { MapCanvas } from "@/games/views";
import { type Answer, KIND, type Mark, type TaskView } from "@/lib/olympiad";
import { cn } from "@/lib/utils";

export const LETTERS = ["А", "Ә", "Б", "В", "Г", "Ғ"];

/** only — мәтіннің тек осы сұрағы көрсетіледі (апталық сынақтың бір ұяшығы), first — мәтіннің бірінші сұрағының нөмірі. */
type Props = { task: TaskView; value: Answer | undefined; onChange?: (a: Answer) => void; review?: Mark; only?: number; first?: number };

export function TaskBody(p: Props) {
  switch (p.task.kind) {
    case "quiz": return <Quiz {...p} task={p.task} />;
    case "order": return <Order {...p} task={p.task} />;
    case "match": return <Match {...p} task={p.task} />;
    case "map": return <MapTask {...p} task={p.task} />;
    case "source": return <Source {...p} task={p.task} />;
    default: return null; // Қалған ойын түрлері видеосабақта ғана: lessons/games
  }
}

type Of<K extends TaskView["kind"]> = Omit<Props, "task"> & { task: Extract<TaskView, { kind: K }> };

/** to — тапсырма бірнеше нөмірді алса, соңғысы («11–15 / 20»), one — мәтіннің бір сұрағы ғана тұр. */
export const TaskHead = ({ task, i, total, to = 0, one }: { task: TaskView; i: number; total: number; to?: number; one?: boolean }) => (
  <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-[14.5px] font-bold text-muted">
    <span className="tabular rounded-full bg-ink px-3 py-1 text-white">{to > i + 1 ? `${i + 1}–${to}` : i + 1} / {total}</span>
    <span>{KIND[task.kind].title}</span>
    <span>· {task.kind === "source" && !one ? `әр сұраққа ${task.points} ұпай` : `${task.points} ұпай`}</span>
  </div>
);

const Q = ({ children }: { children: string }) => <p className="mb-5 text-[19px] leading-snug font-bold whitespace-pre-line sm:text-[21px]">{children}</p>;
const Hint = ({ children }: { children: string }) => <p className="-mt-3 mb-4 text-[14.5px] text-muted">{children}</p>;

/** Нұсқа батырмасы: таңдалғаны, тексерудегі дұрыс/қате күйі. */
function Option({ letter, text, on, good, bad, disabled, onClick }: { letter: string; text: string; on: boolean; good?: boolean; bad?: boolean; disabled: boolean; onClick: () => void }) {
  return (
    <button type="button" disabled={disabled} aria-pressed={on} onClick={onClick}
      className={cn("flex min-h-[56px] w-full items-center gap-3.5 rounded-field border-2 px-4 py-2.5 text-left text-[16.5px] font-medium transition-colors",
        good ? "border-ok bg-ok-soft" : bad ? "border-bad bg-bad-soft" : on ? "border-violet bg-soft" : "border-[#d5cfec] bg-white enabled:hover:border-violet")}>
      <span className={cn("grid size-9 shrink-0 place-items-center rounded-full text-[15px] font-black", good ? "bg-ok text-white" : bad ? "bg-bad text-white" : on ? "bg-violet text-white" : "bg-mist")}>
        {good ? <Check size={17} strokeWidth={3.2} /> : bad ? <X size={17} strokeWidth={3.2} /> : letter}
      </span>
      <span className="min-w-0 flex-1">{text}</span>
    </button>
  );
}

function Choices({ options, value, keyIdx, onPick }: { options: string[]; value: number; keyIdx?: number; onPick?: (i: number) => void }) {
  return (
    <div className="grid gap-2.5">
      {options.map((o, i) => (
        <Option key={i} letter={LETTERS[i]} text={o} on={value === i} disabled={!onPick} onClick={() => onPick?.(i)}
          good={keyIdx !== undefined && i === keyIdx} bad={keyIdx !== undefined && value === i && i !== keyIdx} />
      ))}
    </div>
  );
}

function Quiz({ task, value, onChange, review }: Of<"quiz">) {
  return <><Q>{task.q}</Q><Choices options={task.options} value={typeof value === "number" ? value : -1} keyIdx={review?.key as number | undefined} onPick={onChange} /></>;
}

function Order({ task, value, onChange, review }: Of<"order">) {
  const n = task.items.length;
  const cur = Array.isArray(value) && value.length === n ? (value as number[]) : null;
  const shown = cur ?? task.items.map((_, i) => i);
  const key = review?.key as number[] | undefined;
  const move = (i: number, d: number) => {
    const j = i + d;
    if (!onChange || j < 0 || j >= n) return;
    const next = [...shown];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };
  return (
    <>
      <Q>{task.q}</Q>
      {!review && <Hint>Жоғарыда — ең ерте оқиға. Жебелермен ретін ауыстыр.</Hint>}
      <ol className="grid gap-2">
        {shown.map((x, i) => {
          const good = key && cur?.[i] === key[i], bad = key && !good;
          return (
            <li key={x} className={cn("flex items-center gap-3 rounded-field border-2 bg-white py-2 pr-2 pl-4", good ? "border-ok bg-ok-soft" : bad ? "border-bad bg-bad-soft" : "border-[#d5cfec]")}>
              <span className="tabular w-6 shrink-0 text-[15px] font-black text-muted">{i + 1}</span>
              <span className="min-w-0 flex-1 text-[16.5px] font-medium">{task.items[x]}</span>
              {onChange && <span className="flex shrink-0 gap-1">
                <button type="button" aria-label={`${i + 1}-орынды жоғары`} disabled={i === 0} onClick={() => move(i, -1)} className="grid size-11 place-items-center rounded-full bg-mist enabled:hover:bg-soft disabled:opacity-30"><ArrowUp size={19} strokeWidth={2.6} /></button>
                <button type="button" aria-label={`${i + 1}-орынды төмен`} disabled={i === n - 1} onClick={() => move(i, 1)} className="grid size-11 place-items-center rounded-full bg-mist enabled:hover:bg-soft disabled:opacity-30"><ArrowDown size={19} strokeWidth={2.6} /></button>
              </span>}
            </li>
          );
        })}
      </ol>
      {onChange && !cur && <button type="button" onClick={() => onChange(shown)} className="mt-3 h-11 rounded-full bg-soft px-5 text-[15px] font-bold text-brand-dark hover:bg-[#dcd0fb]">Осы рет дұрыс</button>}
      {onChange && cur && <p className="mt-3 text-[14.5px] font-medium text-ok">Рет сақталды. Қаласаң, әлі де ауыстыра аласың.</p>}
      {key && <p className="mt-3 text-[15px]"><b>Дұрыс рет:</b> {key.map((k) => task.items[k]).join(" → ")}</p>}
    </>
  );
}

function Match({ task, value, onChange, review }: Of<"match">) {
  const rows = task.left.length, cols = task.cols.length;
  const cur: number[][] = Array.isArray(value) && value.length === rows ? (value as number[][]) : Array.from({ length: rows }, () => Array(cols).fill(-1));
  const key = review?.key as number[][] | undefined;
  const set = (r: number, c: number, v: number) => onChange?.(cur.map((row, i) => (i === r ? row.map((x, j) => (j === c ? v : x)) : row)));
  return (
    <>
      <Q>{task.q}</Q>
      {!review && <Hint>Әр жолдың оң жағынан сәйкесін таңда.</Hint>}
      <div className="grid gap-2.5">
        {task.left.map((l, r) => (
          <div key={r} className="grid gap-2 rounded-card bg-mist p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] sm:items-center">
            <p className="px-1 text-[16.5px] font-bold">{l}</p>
            <div className={cn("grid gap-2", cols > 1 && "sm:grid-cols-2")}>
              {task.cols.map((col, c) => {
                const v = cur[r]?.[c] ?? -1;
                const good = key && v === key[r][c], bad = key && !good;
                return (
                  <div key={c} className="relative">
                    {onChange && <ChevronDown size={20} strokeWidth={2.4} aria-hidden className="pointer-events-none absolute top-[16px] right-3.5 text-muted" />}
                    <select aria-label={`${l}: ${c + 1}-баған`} disabled={!onChange} value={v} onChange={(e) => set(r, c, Number(e.target.value))}
                      className={cn("h-[52px] w-full appearance-none rounded-field border-2 bg-white pr-10 pl-3.5 text-[16px] font-medium outline-none focus:border-violet disabled:opacity-100", good ? "border-ok bg-ok-soft" : bad ? "border-bad bg-bad-soft" : "border-[#d5cfec]")}>
                      <option value={-1}>— таңда —</option>
                      {col.map((o, i) => <option key={i} value={i}>{o}</option>)}
                    </select>
                    {bad && <p className="mt-1 px-1 text-[14px] text-ok">Дұрысы: {col[key[r][c]]}</p>}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

function MapTask({ task, value, onChange, review }: Of<"map">) {
  const v = typeof value === "number" ? value : -1;
  const key = review?.key as number | undefined;
  return (
    <>
      <Q>{task.q}</Q>
      <MapCanvas>
        {task.pins.map((p, i) => {
          const [x, y] = project(p.lon, p.lat);
          const good = key !== undefined && i === key, bad = key !== undefined && v === i && !good;
          return (
            <button key={i} type="button" disabled={!onChange} aria-pressed={v === i} aria-label={`${i + 1}-нүкте`} onClick={() => onChange?.(i)}
              style={{ left: `${(x / MAP_W) * 100}%`, top: `${(y / MAP_H) * 100}%` }} className="absolute z-10 grid size-11 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full">
              <span className={cn("grid size-8 place-items-center rounded-full text-[14px] font-black shadow-[0_2px_6px_rgb(20_16_58/0.3)] ring-2 ring-white transition-transform", good ? "bg-ok text-white" : bad ? "bg-bad text-white" : v === i ? "scale-110 bg-violet text-white" : "bg-ink text-white")}>
                {good ? <Check size={16} strokeWidth={3.2} /> : bad ? <X size={16} strokeWidth={3.2} /> : i + 1}
              </span>
            </button>
          );
        })}
      </MapCanvas>
      <p className="mt-2 text-[13.5px] text-muted">Ақ нобай қазіргі Қазақстан аумағын бағдар үшін көрсетеді, тарихи шекара емес. Нүктелердің орны шамамен берілген.</p>
      {v >= 0 && !review && <p className="mt-1 text-[15px] font-bold">Таңдалғаны: {v + 1}-нүкте</p>}
    </>
  );
}

function Source({ task, value, onChange, review, only, first = 1 }: Of<"source">) {
  const cur: number[] = Array.isArray(value) && value.length === task.items.length ? (value as number[]) : task.items.map(() => -1);
  const key = review?.key as number[] | undefined;
  const one = only !== undefined;
  return (
    <div className={cn(one && "lg:grid lg:grid-cols-2 lg:items-start lg:gap-8")}>
      <article className={cn("mb-6 rounded-card bg-[#fbf6e9] p-5 ring-1 ring-[#eadfbf] sm:p-6", one && "lg:mb-0")}>
        <h3 className="text-[18px] font-black">{task.title}</h3>
        <p className="mt-3 text-[16.5px] leading-relaxed whitespace-pre-line">{task.text}</p>
        {task.origin && <p className="mt-3 text-[14px] text-muted">Дереккөз: {task.origin}</p>}
      </article>
      <div className="grid gap-6">
        {task.items.map((x, j) => (one && j !== only ? null : (
          <section key={j}>
            {one ? <Q>{x.q}</Q> : <p className="mb-3 text-[17.5px] leading-snug font-bold whitespace-pre-line">{first + j}. {x.q}</p>}
            <Choices options={x.options} value={cur[j]} keyIdx={key?.[j]} onPick={onChange ? (i) => onChange(cur.map((y, k) => (k === j ? i : y))) : undefined} />
          </section>
        )))}
      </div>
    </div>
  );
}
