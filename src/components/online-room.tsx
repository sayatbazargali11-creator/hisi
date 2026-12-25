"use client";
import { ArrowRight, Copy } from "lucide-react";
import { type ReactNode, useCallback, useEffect, useState } from "react";
import { Player } from "@/games/player";
import { tasksFromIds } from "@/games/tasks";
import { COUNTS, rank } from "@/lib/arena";
import { api } from "@/lib/remote";
import { liveContent, saveMatch, useContent, useProfile } from "@/lib/store";
import { fmtTime } from "@/lib/utils";
import { Button } from "./ui/button";
import { Field, Input, Segmented, Select } from "./ui/form";
import { Card, Notice } from "./ui/primitives";
import { toast } from "./ui/toast";

export interface LiveRoom {
  code: string;
  topic: string;
  count: number;
  /** Бөлме ашылғанда сервер бекіткен сұрақтар */
  ids: string[];
  status: "waiting" | "playing" | "done";
  host: boolean;
  players: { nick: string; me: boolean; score: number | null; ms: number | null }[];
}

const KEY = "historica.room";
/** Ойын ашылғанда бұл компонент экраннан кетеді, сондықтан бөлме осында есте қалады. */
let last: LiveRoom | null = null;

/** Тек сервер режимінде көрінеді. Күйі екі секунд сайын серверден сұралады. */
export function OnlineRoom({ play }: { play: (x: ReactNode) => void }) {
  const c = useContent();
  const p = useProfile();
  const [room, show] = useState<LiveRoom | null>(() => last);
  const [topic, setTopic] = useState("all");
  const [count, setCount] = useState("10");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const id = room?.code;
  const open = room?.status !== "done";
  const setRoom = useCallback((r: LiveRoom | null) => {
    last = r;
    show(r);
    try { if (r) sessionStorage.setItem(KEY, r.code); else sessionStorage.removeItem(KEY); } catch {}
  }, []);
  const send = useCallback(async (path: string, body: unknown) => {
    setBusy(true);
    const r = await api<{ room: LiveRoom }>(path, { method: "POST", body });
    setBusy(false);
    if (r.ok) { setRoom(r.data.room); setError(""); } else setError(r.error);
    return r.ok;
  }, [setRoom]);
  useEffect(() => {
    // Бет қайта жүктелсе, ашық бөлмеге оралады
    let code = id;
    try { code ??= sessionStorage.getItem(KEY) ?? undefined; } catch {}
    if (!code || !open) return;
    let live = true;
    const pull = async () => { const r = await api<{ room: LiveRoom }>(`/arena/${code}`); if (!live) return; if (r.ok) setRoom(r.data.room); else if (r.status === 403 || r.status === 404) setRoom(null); };
    void pull();
    const t = setInterval(pull, 2000);
    return () => { live = false; clearInterval(t); };
  }, [id, open, setRoom]);

  if (!room)
    return (
      <div className="grid items-start gap-4 sm:gap-5 lg:grid-cols-2">
        <Card className="rounded-hero p-5 sm:p-8"><h2 className="t-section mb-5">Бөлме ашу</h2><form className="space-y-5" onSubmit={(e) => { e.preventDefault(); void send("/arena", { topic, count: Number(count) }); }}><Field label="Тақырып">{(x) => <Select id={x} value={topic} onChange={(e) => setTopic(e.target.value)}><option value="all">Барлық дәуір</option>{c.eras.map((e) => <option key={e.id} value={e.id}>{e.title}</option>)}</Select>}</Field><Segmented label="Сұрақ саны" value={count} onChange={setCount} items={COUNTS.map((x) => ({ id: String(x), label: x }))} className="w-fit" /><Button type="submit" size="lg" className="w-full" disabled={busy}>Бөлме ашу</Button></form></Card>
        <Card className="rounded-hero p-5 sm:p-8"><h2 className="t-section mb-5">Бөлмеге қосылу</h2><form className="space-y-5" onSubmit={(e) => { e.preventDefault(); void send(`/arena/${code.trim().toUpperCase()}`, { action: "join" }); }}><Field label="Бөлме коды" error={error || undefined}>{(x) => <Input id={x} value={code} maxLength={8} autoComplete="off" className="uppercase" onChange={(e) => { setCode(e.target.value); setError(""); }} />}</Field><Button type="submit" size="lg" variant="dark" className="w-full" disabled={busy || code.trim().length < 4}>Қосылу</Button></form></Card>
      </div>
    );
  const me = room.players.find((x) => x.me);
  const start = () => {
    const tasks = tasksFromIds(liveContent(), room.ids, room.code);
    play(
      <Player title={`Бөлме ${room.code}`} mode="arena" tasks={tasks} exit="/arena/live" onExit={() => play(null)}
        onDone={(o) => { void (async () => { const ok = await send(`/arena/${room.code}`, { action: "submit", answers: o.answers, ms: o.session.ms }); if (ok) saveMatch({ kind: "live", topic: room.topic, players: [{ name: p.nick, score: o.session.correct, ms: o.session.ms }] }); })(); }}
        extra={() => <Button variant="outline" className="mt-4" onClick={() => play(null)}>Бөлмедегі кестені көру</Button>} />,
    );
  };
  const list = rank(room.players.map((x) => ({ ...x, score: x.score ?? -1, ms: x.ms ?? 0 })));
  return (
    <Card className="mx-auto max-w-[720px] rounded-hero p-5 text-center sm:p-10">
      <p className="text-muted">{c.eras.find((e) => e.id === room.topic)?.title ?? "Барлық дәуір"} · {room.count} сұрақ</p>
      <p className="face tabular my-5 text-[clamp(44px,6.4vw,76px)] leading-none tracking-[0.04em] select-all">{room.code}</p>
      <Button variant="ghost" size="sm" onClick={() => void navigator.clipboard.writeText(room.code).then(() => toast("Көшірілді"))}><Copy size={18} strokeWidth={2.2} />Кодты көшіру</Button>
      <ul className="my-7 space-y-2 text-left">{list.map((x, i) => <li key={x.nick + i} className="flex min-h-[60px] items-center gap-4 rounded-[30px] bg-white px-6 py-2"><span className="flex-1 text-[17px] font-bold">{x.nick}{x.me && <span className="font-normal text-muted"> · сен</span>}</span>{x.score >= 0 ? <><span className="tabular text-muted">{fmtTime(x.ms)}</span><span className="face tabular text-[22px] leading-none">{x.score} / {room.count}</span></> : <span className="text-[15.5px] text-muted">{room.status === "waiting" ? "Дайын" : "Ойнап жатыр"}</span>}</li>)}</ul>
      {room.status === "waiting" ? (room.host ? <Button size="lg" disabled={busy || room.players.length < 2} onClick={() => void send(`/arena/${room.code}`, { action: "start" })}>{room.players.length < 2 ? "Екінші ойыншыны күтеміз" : "Сайысты бастау"}</Button> : <Notice className="bg-white">Бөлме иесі сайысты бастағанда, батырма осында шығады.</Notice>) : me?.score == null ? <Button size="lg" onClick={start}>Ойнау<ArrowRight size={20} strokeWidth={2.4} /></Button> : <Button size="lg" variant="outline" onClick={() => setRoom(null)}>Жаңа бөлме</Button>}
      {error && <p role="alert" className="mt-4 text-bad">{error}</p>}
    </Card>
  );
}
