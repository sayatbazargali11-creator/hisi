"use client";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useSyncExternalStore } from "react";

const axis = { tick: { fill: "#5d5980", fontSize: 14 }, tickLine: false, axisLine: false } as const;

function Tip({ active, payload, unit }: { active?: boolean; payload?: { payload: Point }[]; unit: string }) {
  const p = payload?.[0]?.payload;
  if (!active || !p) return null;
  return <div className="paper rounded-[18px] bg-ink px-4 py-2.5 text-[14.5px] text-white shadow-window"><p>{p.full ?? p.x}</p><p className="tabular text-[17px] font-bold">{p.y} {unit}</p></div>;
}

const useStill = () => useSyncExternalStore(() => () => {}, () => window.matchMedia("(prefers-reduced-motion: reduce)").matches, () => true);

export interface Point { x: string; y: number; full?: string }

function Table({ data, head }: { data: Point[]; head: [string, string] }) {
  return <table className="sr-only"><thead><tr><th>{head[0]}</th><th>{head[1]}</th></tr></thead><tbody>{data.map((d, i) => <tr key={i}><td>{d.full ?? d.x}</td><td>{d.y}</td></tr>)}</tbody></table>;
}

/** Осьтің жоғарғы шегі: төрт тең бөлікке бөлінетін дөңгелек сан. */
function top(m: number) {
  const step = m / 4;
  const p = 10 ** Math.floor(Math.log10(step));
  return 4 * Math.max(1, p * ([1, 1.5, 2, 2.5, 3, 5, 7.5, 10].find((x) => x * p >= step && Number.isInteger(x * p)) ?? 10));
}

/** Бір көрсеткіштің бағанды графигі. Дәл мән меңзер апарғанда шығады. */
export function Bars({ data, unit, height = 200, goal, head }: { data: Point[]; unit: string; height?: number; goal?: number; head: [string, string] }) {
  const still = useStill();
  return (
    <div>
      <div aria-hidden style={{ height }}>
        <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 600, height }}>
          <BarChart data={data} margin={{ top: 8, right: 0, bottom: 0, left: -22 }} barCategoryGap="28%">
            <CartesianGrid vertical={false} stroke="#dfdaf2" />
            <XAxis dataKey="x" {...axis} interval="preserveStartEnd" />
            <YAxis {...axis} allowDecimals={false} width={52} domain={[0, (m: number) => top(Math.max(goal ?? 0, m, 4))]} />
            <Tooltip cursor={{ fill: "rgb(90 34 216 / 0.08)" }} content={<Tip unit={unit} />} />
            {goal !== undefined && <ReferenceLine y={goal} stroke="var(--color-orange)" strokeWidth={2.5} strokeDasharray="7 6" />}
            <Bar dataKey="y" fill="var(--color-brand)" radius={[10, 10, 0, 0]} maxBarSize={44} isAnimationActive={!still} animationDuration={320} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <Table data={data} head={head} />
    </div>
  );
}

export function Trend({ data, unit, height = 200, line, max, head }: { data: Point[]; unit: string; height?: number; line?: number; max?: number; head: [string, string] }) {
  const still = useStill();
  return (
    <div>
      <div aria-hidden style={{ height }}>
        <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 600, height }}>
          <LineChart data={data} margin={{ top: 8, right: 10, bottom: 0, left: -22 }}>
            <CartesianGrid vertical={false} stroke="#dfdaf2" />
            <XAxis dataKey="x" {...axis} interval="preserveStartEnd" minTickGap={18} />
            <YAxis {...axis} allowDecimals={false} width={52} domain={[0, max ?? "auto"]} />
            <Tooltip cursor={{ stroke: "#b9abec", strokeWidth: 2 }} content={<Tip unit={unit} />} />
            {line !== undefined && <ReferenceLine y={line} stroke="var(--color-orange)" strokeWidth={2.5} strokeDasharray="7 6" />}
            <Line type="linear" dataKey="y" stroke="var(--color-brand)" strokeWidth={4} dot={{ r: 6, fill: "var(--color-brand)", stroke: "#fff", strokeWidth: 3 }} activeDot={{ r: 8 }} isAnimationActive={!still} animationDuration={320} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <Table data={data} head={head} />
    </div>
  );
}

/** Көлденең салыстыру жолақтары: атауы, жолақ, мәні */
export function Rows({ data, unit = "%" }: { data: { label: string; value: number; note?: string }[]; unit?: string }) {
  const max = unit === "%" ? 100 : Math.max(1, ...data.map((d) => d.value));
  return (
    <ul className="space-y-4">
      {data.map((d) => (
        <li key={d.label} title={d.note}>
          <div className="mb-2 flex items-baseline justify-between gap-4 text-[16.5px]"><span className="font-medium">{d.label}</span><span className="tabular font-bold">{d.value}{unit === "%" ? "%" : ` ${unit}`}</span></div>
          <div className="h-3 overflow-hidden rounded-full bg-(--track)"><div className="h-full rounded-full bg-(--bar) transition-[width] duration-500 ease-out-soft" style={{ width: `${(d.value / max) * 100}%` }} /></div>
        </li>
      ))}
    </ul>
  );
}
