"use client";
/**
 * Әкімшіге арналған карта: нүктені координат жазбай, картадан басып көрсетеді, сүйреп түзетеді немесе атауынан іздейді.
 * Қазіргі қалалар мен «Карта нысандары» бағдар үшін көрінеді: олардың нүктесін басса, аты мен орны дайын қойылады.
 */
import { MapPin, Search, Trash2 } from "lucide-react";
import { type ReactNode, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input, Switch } from "@/components/ui/form";
import { toast } from "@/components/ui/toast";
import { DragPin, type MapTools, PinShape, ZoomMap, circlePath } from "@/components/zoom-map";
import { project } from "@/content/geo";
import { CITIES } from "@/lib/duel";
import { useAllContent } from "@/lib/store";
import { cn } from "@/lib/utils";

export interface Pin { name: string; lon: number; lat: number }
interface Ref extends Pin { town: boolean }

const fold = (s: string) => s.toLocaleLowerCase("kk").replace(/[«»"'’`-]/g, " ").replace(/\s+/g, " ").trim();

function useRefs(): Ref[] {
  const places = useAllContent().places;
  return useMemo(() => {
    const own = places.map((p) => ({ name: p.name, lon: p.lon, lat: p.lat, town: false }));
    const names = new Set(own.map((p) => fold(p.name)));
    return [...own, ...CITIES.filter(([n]) => !names.has(fold(n))).map(([name, lon, lat]) => ({ name, lon, lat, town: true }))];
  }, [places]);
}

/** Атаулар бір-бірінің үстіне шықпауы үшін: сыймағаны жасырылады, үлкейткенде ашылады. */
function labelled(refs: Ref[], m: MapTools) {
  const boxes: [number, number, number, number][] = [];
  return refs.flatMap((r) => {
    const at = m.at(r.lon, r.lat);
    if (!at) return [];
    const x = parseFloat(String(at.left)) * 7.2, y = parseFloat(String(at.top)) * 4, w = r.name.length * 7 + 10;
    const box: [number, number, number, number] = [x - 5, y - 8, x + 8 + w, y + 8];
    const clear = boxes.every((b) => box[2] < b[0] || box[0] > b[2] || box[3] < b[1] || box[1] > b[3]);
    if (clear) boxes.push(box);
    return [{ r, at, clear, flip: x + w > 700 }];
  });
}

function PickMap({ pins, active, onTap, onMove, onActive, svg, disabled, tone }: {
  pins: Pin[]; active: number; onTap: (p: { lon: number; lat: number }, name?: string) => void; onMove: (i: number, p: { lon: number; lat: number }) => void; onActive?: (i: number) => void;
  svg?: (k: number) => ReactNode; disabled?: boolean; tone: (i: number) => string;
}) {
  const refs = useRefs();
  const [names, setNames] = useState(true);
  const [q, setQ] = useState("");
  const [focus, setFocus] = useState<{ lon: number; lat: number; key: number } | null>(null);
  const found = useMemo(() => { const f = fold(q); return f.length < 2 ? [] : refs.filter((r) => fold(r.name).includes(f)).sort((a, b) => Number(!fold(a.name).startsWith(f)) - Number(!fold(b.name).startsWith(f))).slice(0, 6); }, [q, refs]);
  const choose = (r: Ref) => { onTap(r, r.name); setQ(""); setFocus((f) => ({ lon: r.lon, lat: r.lat, key: (f?.key ?? 0) + 1 })); };
  return (
    <div className="grid gap-3">
      {!disabled && (
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-[220px] flex-1">
            <Search size={18} aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted" />
            <Input aria-label="Орынды атауынан іздеу" placeholder="Атауынан іздеу: Отырар, Түркістан…" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (found[0]) choose(found[0]); } }} className="h-11 pl-10 text-[16px]" />
            {q.trim().length > 1 && (
              <div className="absolute inset-x-0 top-full z-40 mt-1.5 grid gap-0.5 rounded-[20px] bg-white p-1.5 shadow-[0_18px_40px_-12px_rgb(20_16_58/0.45)] ring-1 ring-ink/10">
                {found.map((r) => <button key={`${r.name}${r.lon}`} type="button" onClick={() => choose(r)} className="flex min-h-11 items-center gap-2.5 rounded-[15px] px-3 text-left text-[16px] font-medium hover:bg-mist"><MapPin size={17} aria-hidden className={r.town ? "text-muted" : "text-violet"} />{r.name}{r.town && <span className="text-[13.5px] text-muted">қазіргі қала</span>}</button>)}
                {!found.length && <p className="px-3 py-2.5 text-[15px] text-muted">Тізімде жоқ. Картадан өзің басып көрсет.</p>}
              </div>
            )}
          </div>
          <label className="flex items-center gap-2.5 text-[15px] font-medium"><Switch label="Атауларды көрсету" checked={names} onChange={setNames} />Атаулар</label>
        </div>
      )}
      <ZoomMap label="Картадан нүктені көрсет" onTap={disabled ? undefined : (p) => onTap(p)} svg={svg} focus={focus}>
        {(m) => (
          <>
            {names && labelled(refs, m).map(({ r, at, clear, flip }) => (
              <button key={`${r.name}${r.lon}`} type="button" disabled={disabled} title={`${r.name}: осы нүктені қою`} aria-label={`${r.name}: осы нүктені қою`} onClick={() => onTap(r, r.name)} style={at}
                className={cn("group absolute z-10 flex size-4 -translate-x-1/2 -translate-y-1/2 items-center justify-center hover:z-20")}>
                <span className={cn("size-[7px] rounded-full ring-2 ring-white transition-transform group-hover:scale-160", r.town ? "bg-[#8a84ad]" : "bg-violet")} />
                <span className={cn("pointer-events-none absolute top-1/2 -translate-y-1/2 text-[11.5px] leading-none font-bold whitespace-nowrap [text-shadow:0_0_3px_#fff,0_0_3px_#fff,0_0_4px_#fff]", flip ? "right-full mr-0.5" : "left-full ml-0.5", r.town ? "text-[#5d5980]" : "text-brand-dark", !clear && "hidden rounded bg-white px-1 py-0.5 group-hover:block")}>{r.name}</span>
              </button>
            ))}
            {pins.map((p, i) => (
              <DragPin key={i} tools={m} style={m.at(p.lon, p.lat)} label={`${p.name || `${i + 1}-нүкте`}: сүйреп жылжыт`} active={active === i} onClick={disabled ? undefined : () => onActive?.(i)} onMove={disabled ? undefined : (x) => onMove(i, x)}>
                <PinShape color={tone(i)} className={cn("transition-transform", active === i && "scale-115")}>{pins.length > 1 || onActive ? i + 1 : ""}</PinShape>
                {p.name && <span className="pointer-events-none absolute top-full left-1/2 mt-0.5 -translate-x-1/2 rounded-full bg-ink px-2 py-0.5 text-[12px] leading-tight font-bold whitespace-nowrap text-white">{p.name}</span>}
              </DragPin>
            ))}
          </>
        )}
      </ZoomMap>
      {!disabled && <p className="text-[13.5px] text-muted">Картаға бассаң, нүкте қойылады. Белгіні сүйреп жылжыт, дәлірек қою үшін + батырмасымен үлкейт. Күлгін нүктелер «Карта нысандарынан», сұр нүктелер қазіргі қалалар.</p>}
    </div>
  );
}

const Coord = ({ p, onChange, disabled }: { p: { lon: number; lat: number }; onChange: (p: { lon: number; lat: number }) => void; disabled?: boolean }) => (
  <details className="text-[14px] text-muted">
    <summary className="tabular w-fit cursor-pointer rounded-full px-1 hover:text-ink">Координат: {p.lat.toFixed(2)}° с.е., {p.lon.toFixed(2)}° ш.б.</summary>
    <div className="mt-2 grid max-w-[340px] grid-cols-2 gap-2">
      <label>Ендік<Input type="number" step="any" disabled={disabled} value={p.lat} onChange={(e) => onChange({ ...p, lat: Number(e.target.value) })} className="mt-1 h-10 text-[15px]" /></label>
      <label>Бойлық<Input type="number" step="any" disabled={disabled} value={p.lon} onChange={(e) => onChange({ ...p, lon: Number(e.target.value) })} className="mt-1 h-10 text-[15px]" /></label>
    </div>
  </details>
);

/** Бірнеше нүкте (3–6), біреуі дұрыс. */
export function PinsPicker({ pins, right, max, disabled, onChange }: { pins: Pin[]; right: number; max: number; disabled?: boolean; onChange: (pins: Pin[], right: number) => void }) {
  const [active, setActive] = useState(-1);
  const add = (p: { lon: number; lat: number }, name = "") => {
    if (name && pins.some((x) => x.name === name)) { toast("Бұл нүкте қойылған.", "bad"); return; }
    if (pins.length >= max) { toast(`Ең көбі ${max} нүкте. Артығын өшір немесе бар нүктені сүйре.`, "bad"); return; }
    onChange([...pins, { name, lon: p.lon, lat: p.lat }], right);
    setActive(pins.length);
  };
  const put = (i: number, x: Partial<Pin>) => onChange(pins.map((p, j) => (j === i ? { ...p, ...x } : p)), right);
  return (
    <div className="grid gap-4">
      <PickMap pins={pins} active={active} onActive={setActive} disabled={disabled} onTap={add} onMove={(i, p) => { setActive(i); put(i, p); }} tone={(i) => (i === right ? "var(--color-ok)" : "var(--color-ink)")} />
      <div className="grid gap-2">
        {pins.map((p, i) => (
          <div key={i} className={cn("grid gap-1.5 rounded-[22px] bg-mist p-3 transition-shadow", active === i && "shadow-[0_0_0_3px_var(--color-violet)]")}>
            <div className="flex items-center gap-2.5">
              <label className="flex shrink-0 cursor-pointer items-center gap-2 text-[14.5px] font-bold"><input type="radio" checked={right === i} disabled={disabled} onChange={() => onChange(pins, i)} className="size-5 accent-ok" aria-label={`${i + 1}-нүкте дұрыс`} />{i + 1}</label>
              <Input key={`${i}-${pins.length}`} aria-label={`${i + 1}-нүктенің аты`} placeholder="Нүктенің атын жаз" autoFocus={!p.name && active === i} value={p.name} maxLength={80} disabled={disabled} onFocus={() => setActive(i)} onChange={(e) => put(i, { name: e.target.value })} className="h-11 text-[16px]" />
              {right === i && <span className="hidden shrink-0 rounded-full bg-ok px-3 py-1 text-[13.5px] font-bold text-white sm:inline">Дұрыс жауап</span>}
              {!disabled && <Button variant="ghost" size="iconSm" aria-label={`${p.name || `${i + 1}-нүкте`}: өшіру`} onClick={() => { onChange(pins.filter((_, j) => j !== i), right > i ? right - 1 : right === i ? 0 : right); setActive(-1); }}><Trash2 size={16} /></Button>}
            </div>
            <Coord p={p} disabled={disabled} onChange={(x) => put(i, x)} />
          </div>
        ))}
        {!pins.length && <p className="rounded-[22px] bg-mist px-4 py-3 text-[15px]">Нүкте әлі жоқ. Картадан кемі үш жерді бас: біреуі дұрыс жауап, қалғаны алдамшы нұсқа болады.</p>}
      </div>
    </div>
  );
}

/** Бір нүкте. km — «Картадан тап» ойынындағы рұқсат етілген ауытқу, rx/ry — аймақтың шамамен алынған радиусы (градус). */
export function PointPicker({ value, name, km, rx, ry, disabled, onChange }: { value: { lon: number; lat: number } | null; name?: string; km?: number; rx?: number; ry?: number; disabled?: boolean; onChange: (p: { lon: number; lat: number }, name?: string) => void }) {
  const [x, y] = value ? project(value.lon, value.lat) : [0, 0];
  return (
    <div className="grid gap-2">
      <PickMap pins={value ? [{ name: name ?? "", ...value }] : []} active={0} disabled={disabled} onTap={onChange} onMove={(_, p) => onChange(p)} tone={() => "var(--color-ok)"}
        svg={(k) => value && (km
          ? <path d={circlePath(value.lon, value.lat, km)} fill="var(--color-ok)" fillOpacity={0.16} stroke="var(--color-ok)" strokeWidth={2.2 / Math.sqrt(k)} strokeDasharray="8 6" />
          : rx && ry ? <ellipse cx={x} cy={y} rx={Math.abs(project(value.lon + rx, value.lat)[0] - x)} ry={Math.abs(project(value.lon, value.lat + ry)[1] - y)} fill="var(--color-orange)" fillOpacity={0.25} stroke="var(--color-orange)" strokeWidth={2.6 / Math.sqrt(k)} strokeDasharray="9 7" /> : null)} />
      {value && <Coord p={value} disabled={disabled} onChange={(p) => onChange(p)} />}
    </div>
  );
}
