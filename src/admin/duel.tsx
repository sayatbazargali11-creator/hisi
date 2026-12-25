"use client";
import { Download, RefreshCw, Search, Trash2 } from "lucide-react";
import { type ReactNode, useCallback, useEffect, useState } from "react";
import { Button, ButtonLink, buttonStyles } from "@/components/ui/button";
import { Dialog, Field, Input, Segmented, Select, Switch, Textarea } from "@/components/ui/form";
import { Badge, Card, Empty, Notice, Skeleton } from "@/components/ui/primitives";
import { toast } from "@/components/ui/toast";
import type { Content } from "@/content/types";
import { CARD_XP, type CardRules, POINTS } from "@/lib/cards";
import { AWARD_STATUS, type AwardStatus, periodName } from "@/lib/duel";
import { SERVER } from "@/lib/env";
import { api } from "@/lib/remote";
import { cn, fmtNum } from "@/lib/utils";

const Head = ({ title, text, aside }: { title: string; text?: string; aside?: ReactNode }) => <div className="mb-7 flex flex-wrap items-end justify-between gap-4"><div><h1 className="t-section text-[clamp(30px,3.2vw,44px)]">{title}</h1>{text && <p className="mt-1.5 max-w-[70ch] text-muted">{text}</p>}</div>{aside}</div>;
const Local = () => <Empty mood="book" title="Бұл бөлім сайтта жұмыс істейді" text="Дуэль, рейтинг пен жеңімпаздар серверде есептеледі. Демо нұсқада олар жоқ." />;
const when = (t: number | string | Date) => new Date(t).toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

function useAdmin<T>(q: string) {
  const [data, setData] = useState<T | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!SERVER) return;
    let live = true;
    void api<T>(`/admin/duel?${q}`).then((r) => { if (!live) return; if (r.ok) { setData(r.data); setErr(null); } else setErr(r.error); });
    return () => { live = false; };
  }, [q, tick]);
  return { data, err, reload: useCallback(() => setTick((x) => x + 1), []) };
}

async function act(body: object, ok: string) {
  const r = await api("/admin/duel", { method: "POST", body });
  toast(r.ok ? ok : r.error, r.ok ? "ink" : "bad");
  return r.ok;
}

const Exports = ({ q }: { q: string }) => (
  <div className="flex flex-wrap gap-2">
    <a href={`/api/admin/duel/export?${q}&format=xlsx`} download className={buttonStyles({ variant: "outline", size: "sm" })}><Download size={16} aria-hidden />Excel</a>
    <a href={`/api/admin/duel/export?${q}&format=csv`} download className={buttonStyles({ variant: "outline", size: "sm" })}><Download size={16} aria-hidden />CSV</a>
  </div>
);

/* ───────────── Рейтинг ───────────── */

interface TableRow { place: number; nick: string; region: string | null; games: number; wins: number; rp: number }
interface TableData { period: { id: string; name: string }; rows: TableRow[]; periods: { id: string; kind: string; closedAt: number | null }[] }

export function AdminRating({ admin }: { admin: boolean }) {
  const [kind, setKind] = useState<"week" | "month" | "all">("week");
  const [period, setPeriod] = useState("");
  const q = `view=table&kind=${kind}${period ? `&period=${encodeURIComponent(period)}` : ""}`;
  const { data, err, reload } = useAdmin<TableData>(q);
  if (!SERVER) return <Local />;
  const archive = (data?.periods ?? []).filter((p) => p.kind === kind);
  return (
    <>
      <Head title="Рейтинг" text="Апталық, айлық және барлық уақыттағы кесте. Жабылған кезеңдерді таңдап, Excel не CSV етіп жүктеуге болады. Экспортта тек ойын аты мен өңір бар." aside={admin && <Button variant="outline" onClick={() => void act({ action: "close" }, "Біткен кезеңдер тексерілді").then(reload)}><RefreshCw size={17} aria-hidden />Біткен кезеңдерді жабу</Button>} />
      <div className="mb-5 flex flex-wrap items-end gap-3">
        <Segmented label="Кезең түрі" value={kind} onChange={(k) => { setKind(k); setPeriod(""); }} items={[{ id: "week", label: "Апта" }, { id: "month", label: "Ай" }, { id: "all", label: "Барлық уақыт" }]} />
        {kind !== "all" && archive.length > 0 && <Field label="Кезең" className="w-[240px]">{(id) => <Select id={id} value={period} onChange={(e) => setPeriod(e.target.value)}><option value="">Ағымдағы</option>{archive.map((p) => <option key={p.id} value={p.id}>{periodName(p.id)}{p.closedAt ? " · жабылған" : ""}</option>)}</Select>}</Field>}
        <Exports q={`what=table&kind=${kind}${period ? `&period=${encodeURIComponent(period)}` : ""}`} />
      </div>
      {err ? <Notice tone="bad">{err}</Notice> : !data ? <Skeleton className="h-[360px] rounded-card" /> : data.rows.length === 0 ? <Empty title="Кесте бос" text={`${data.period.name}: рейтингтік матч әлі болған жоқ.`} /> : (
        <Card className="overflow-x-auto rounded-card p-0">
          <table className="w-full min-w-[640px] text-left text-[15px]">
            <caption className="px-5 pt-4 text-left font-bold">{data.period.name} · {data.rows.length} ойыншы</caption>
            <thead className="text-[13.5px] text-muted"><tr>{["Орын", "Ойыншы", "Өңір", "Ойын", "Жеңіс", "Жеңіс %", "RP"].map((h) => <th key={h} scope="col" className="px-5 py-3 font-bold">{h}</th>)}</tr></thead>
            <tbody>{data.rows.slice(0, 500).map((r) => <tr key={r.place} className="border-t border-line"><td className="tabular px-5 py-2.5 font-bold">{r.place}</td><td className="px-5 py-2.5 font-bold">{r.nick}</td><td className="px-5 py-2.5 text-muted">{r.region ?? "—"}</td><td className="tabular px-5 py-2.5">{r.games}</td><td className="tabular px-5 py-2.5">{r.wins}</td><td className="tabular px-5 py-2.5">{r.games ? Math.round((r.wins / r.games) * 100) : 0}%</td><td className="tabular px-5 py-2.5 font-black">{fmtNum(r.rp)}</td></tr>)}</tbody>
          </table>
        </Card>
      )}
    </>
  );
}

/* ───────────── Жеңімпаздар ───────────── */

interface Winner { id: number; period: string; place: number; title: string; xp: number; status: AwardStatus; nick: string; grade: string; at: string }
const STATUS_TONE: Record<AwardStatus, "line" | "soft" | "ok"> = { pending: "line", confirmed: "soft", awarded: "ok" };

export function AdminWinners({ admin }: { admin: boolean }) {
  const { data, err, reload } = useAdmin<{ list: Winner[] }>("view=winners");
  if (!SERVER) return <Local />;
  const set = async (id: number, status: AwardStatus) => { if (await act({ action: "award", id, status }, "Күйі сақталды")) reload(); };
  return (
    <>
      <Head title="Жеңімпаздар" text="Апта мен ай жабылғанда ТОП-10 автоматты түрде жазылады, XP бірден беріледі. Нақты сыйлықты тапсырғанда күйін ауыстыр: Күтілуде → Расталды → Марапатталды." aside={<Exports q="what=winners" />} />
      {err ? <Notice tone="bad">{err}</Notice> : !data ? <Skeleton className="h-[360px] rounded-card" /> : data.list.length === 0 ? <Empty title="Әзірге жеңімпаз жоқ" text="Алғашқы апта дүйсенбі 00:00-де (Алматы) жабылғанда, жеңімпаздар осында шығады." /> : (
        <div className="grid gap-2.5">
          {data.list.map((w) => (
            <Card key={w.id} className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-card p-4">
              <span className="tabular grid size-11 shrink-0 place-items-center rounded-full bg-mist text-[17px] font-black">{w.place}</span>
              <span className="min-w-[200px] flex-1"><span className="block font-bold">{w.nick} · {w.grade}</span><span className="block text-[14px] text-muted">{w.title} · {periodName(w.period)} · +{w.xp} XP</span></span>
              <Badge tone={STATUS_TONE[w.status]}>{AWARD_STATUS[w.status]}</Badge>
              {admin && <Select aria-label={`${w.nick}: марапат күйі`} value={w.status} onChange={(e) => void set(w.id, e.target.value as AwardStatus)} className="h-11 w-[190px]">{Object.entries(AWARD_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>}
            </Card>
          ))}
        </div>
      )}
    </>
  );
}

/* ───────────── Матчтар ───────────── */

interface MatchRow { id: string; kind: string; status: string; rated: boolean; createdAt: number; endedAt: number | null; endReason: string | null; voidReason: string | null; players: { seat: number; nick: string; score: number; result: string | null; rpDelta: number | null; bot: boolean }[] }
const KIND: Record<string, string> = { ranked: "Кездейсоқ", friend: "Доспен", bot: "Бот" };
const STATE: Record<string, string> = { playing: "Жүріп жатыр", done: "Аяқталды", void: "Жойылды" };

export function AdminMatches({ admin }: { admin: boolean }) {
  const [term, setTerm] = useState("");
  const [q, setQ] = useState("");
  const [kill, setKill] = useState<MatchRow | null>(null);
  const [reason, setReason] = useState("");
  const { data, err, reload } = useAdmin<{ list: MatchRow[] }>(`view=matches&q=${encodeURIComponent(q)}`);
  if (!SERVER) return <Local />;
  const doVoid = async () => { if (kill && (await act({ action: "void", id: kill.id, reason }, "Матч жойылды, рейтинг қайта есептелді"))) { setKill(null); setReason(""); reload(); } };
  return (
    <>
      <Head title="Матчтар тарихы" text="Соңғы 200 матч. Күдікті матчты себебін жазып жоюға болады: RP өзгерісі алынып, ойыншылардың рейтингі журналдан қайта есептеледі. Жабылған кезеңнің мұрағаты өзгермейді." />
      <form className="mb-5 flex max-w-[520px] gap-2" onSubmit={(e) => { e.preventDefault(); setQ(term); }}><label htmlFor="m-q" className="sr-only">Ойыншы аты</label><Input id="m-q" value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Ойын аты бойынша іздеу" /><Button type="submit" size="icon" aria-label="Іздеу"><Search size={19} /></Button></form>
      {err ? <Notice tone="bad">{err}</Notice> : !data ? <Skeleton className="h-[360px] rounded-card" /> : data.list.length === 0 ? <Empty title="Матч табылмады" text="Іздеуді өзгертіп көр." /> : (
        <div className="grid gap-2">
          {data.list.map((m) => (
            <Card key={m.id} className={cn("flex flex-wrap items-center gap-x-5 gap-y-2 rounded-card p-4", m.status === "void" && "opacity-70")}>
              <span className="min-w-[150px] text-[14px] text-muted">{when(m.createdAt)}<br />{KIND[m.kind]}{m.kind === "ranked" && (m.rated ? " · рейтингтік" : " · рейтингсіз")}</span>
              <span className="min-w-[240px] flex-1 font-bold">{m.players.map((p) => `${p.nick} ${p.score}${p.rpDelta !== null ? ` (${p.rpDelta > 0 ? "+" : ""}${p.rpDelta})` : ""}`).join("  —  ")}</span>
              <span className="text-[14px]"><Badge tone={m.status === "void" ? "bad" : m.status === "done" ? "ok" : "soft"}>{STATE[m.status]}</Badge>{m.endReason === "leave" && <span className="ml-2 text-muted">шығып кету</span>}</span>
              {m.voidReason && <span className="w-full text-[14px] text-muted">Себебі: {m.voidReason}</span>}
              {admin && m.status !== "void" && m.rated && <Button variant="danger" size="sm" onClick={() => { setKill(m); setReason(""); }}><Trash2 size={16} aria-hidden />Жою</Button>}
            </Card>
          ))}
        </div>
      )}
      <Dialog open={!!kill} onOpenChange={(v) => !v && setKill(null)} title="Матчты жою" text="Матч есептен шығады, RP қайта есептеледі. Әрекет журналға жазылады.">
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void doVoid(); }}>
          <Field label="Себебі" hint="Мысалы: бір сыныптан келісіп ойнаған">{(id) => <Textarea id={id} value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} />}</Field>
          <div className="flex justify-end gap-2.5"><Button variant="outline" onClick={() => setKill(null)}>Болдырмау</Button><Button type="submit" variant="danger" disabled={reason.trim().length < 3}>Жою</Button></div>
        </form>
      </Dialog>
    </>
  );
}

/* ───────────── Күдікті әрекет ───────────── */

interface Flags { pairs: { a: string; b: string; n: number }[]; fast: { nick: string; n: number; avg: number }[]; leavers: { nick: string; n: number }[]; shared: { a: string; b: string; n: number }[] }

export function AdminFlags() {
  const { data, err } = useAdmin<Flags>("view=suspicious");
  if (!SERVER) return <Local />;
  const block = (title: string, text: string, rows: string[]) => (
    <Card className="rounded-card p-5">
      <h2 className="text-[19px] font-bold">{title}</h2><p className="mt-1 text-[14.5px] text-muted">{text}</p>
      {rows.length === 0 ? <p className="mt-3 rounded-[16px] bg-mist px-4 py-3 text-muted">Ештеңе табылмады</p> : <ul className="mt-3 grid gap-1.5">{rows.map((r) => <li key={r} className="rounded-[14px] bg-mist px-4 py-2.5 font-medium">{r}</li>)}</ul>}
    </Card>
  );
  return (
    <>
      <Head title="Күдікті әрекет" text="Автоматты белгілер — бұл айып емес, тексеруге арналған тізім. Шешім қабылдау үшін «Матчтар» бөлімінде ойыншы атымен ізде." />
      {err ? <Notice tone="bad">{err}</Notice> : !data ? <Skeleton className="h-[360px] rounded-card" /> : (
        <div className="grid gap-4 lg:grid-cols-2">
          {block("Бір жұп жиі ойнайды", "7 күнде 4 және одан көп рейтингтік матч. Тәулігіне 3 матчтан кейін жұп рейтингсіз ойнайды.", data.pairs.map((x) => `${x.a} ↔ ${x.b}: ${x.n} матч`))}
          {block("Бір желіден", "Бір желідегі екі аккаунт кездескен. Ондай матч рейтингке есептелмейді.", data.shared.map((x) => `${x.a} ↔ ${x.b}: ${x.n} рет`))}
          {block("Тым жылдам дұрыс жауаптар", "30 күнде кемінде 20 дұрыс жауап, орташа уақыты 1,5 секундтан аз.", data.fast.map((x) => `${x.nick}: ${x.n} жауап, орташа ${(x.avg / 1000).toFixed(2)} с`))}
          {block("Жиі шығып кетеді", "7 күнде 3 және одан көп рет матчтан шыққан.", data.leavers.map((x) => `${x.nick}: ${x.n} рет`))}
        </div>
      )}
    </>
  );
}

/* ───────────── Журнал ───────────── */

interface Log { id: number; action: string; target: string; detail: unknown; at: string; nick: string | null }

export function AdminLogs() {
  const { data, err } = useAdmin<{ list: Log[] }>("view=logs");
  if (!SERVER) return <Local />;
  return (
    <>
      <Head title="Әкімші журналы" text="Есеп пен карточканы қарау, экспорт, қоңырау, курс пен рөл құқығын өзгерту, келісім, баптау — әр әрекет серверде тексеріліп, осында жазылады. Телефон нөмірі жазылмайды." />
      {err ? <Notice tone="bad">{err}</Notice> : !data ? <Skeleton className="h-[360px] rounded-card" /> : data.list.length === 0 ? <Empty title="Журнал бос" text="Әкімші әрекеттері осында жазылады." /> : (
        <Card className="overflow-x-auto rounded-card p-0">
          <table className="w-full min-w-[640px] text-left text-[15px]">
            <thead className="text-[13.5px] text-muted"><tr>{["Уақыты", "Кім", "Әрекет", "Нысан", "Толығырақ"].map((h) => <th key={h} scope="col" className="px-5 py-3 font-bold">{h}</th>)}</tr></thead>
            <tbody>{data.list.map((l) => <tr key={l.id} className="border-t border-line align-top"><td className="px-5 py-2.5 whitespace-nowrap text-muted">{when(l.at)}</td><td className="px-5 py-2.5 font-bold">{l.nick ?? "—"}</td><td className="px-5 py-2.5">{l.action}</td><td className="px-5 py-2.5 break-all">{l.target}</td><td className="px-5 py-2.5 text-[13.5px] break-all text-muted">{l.detail ? JSON.stringify(l.detail) : ""}</td></tr>)}</tbody>
          </table>
        </Card>
      )}
    </>
  );
}

/* ───────────── Дуэль баптауы ───────────── */

export function AdminDuelRules({ c }: { c: Content }) {
  const { data, reload } = useAdmin<{ rules: { count: number; seconds: number }; cards: CardRules }>("view=rules");
  const [form, setForm] = useState<{ count: number; seconds: number } | null>(null);
  const [cards, setCards] = useState<CardRules | null>(null);
  if (!SERVER) return <Local />;
  const v = form ?? data?.rules ?? null;
  const k = cards ?? data?.cards ?? null;
  const saveCards = async () => { if (k && (await act({ action: "cards", rules: k }, "Карточка баптауы сақталды"))) { setCards(null); reload(); } };
  const pool = c.questions.filter((q) => q.kind === "mcq" && q.options.length === 4 && q.status === "published").length;
  const save = async () => { if (v && (await act({ action: "rules", rules: v }, "Дуэль баптауы сақталды"))) { setForm(null); reload(); } };
  return (
    <>
      <Head title="Дуэль баптауы" text="Жаңа матчтарға қолданылады. Жүріп жатқан матч өз баптауымен аяқталады." />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="rounded-card p-6">
          {!v ? <Skeleton className="h-40" /> : <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
            <Field label="Сұрақ саны" hint="5-тен 20-ға дейін">{(id) => <Input id={id} type="number" min={5} max={20} value={v.count} onChange={(e) => setForm({ ...v, count: Number(e.target.value) })} />}</Field>
            <Field label="Бір сұраққа уақыт, секунд" hint="10-нан 30-ға дейін">{(id) => <Input id={id} type="number" min={10} max={30} value={v.seconds} onChange={(e) => setForm({ ...v, seconds: Number(e.target.value) })} />}</Field>
            <Button type="submit" disabled={!form}>Сақтау</Button>
          </form>}
        </Card>
        <Card className="rounded-card p-6">
          <h2 className="text-[19px] font-bold">Сұрақ банкі</h2>
          <p className="mt-2 text-muted">Дуэльге жарияланған, төрт нұсқалы тест сұрақтары алынады.</p>
          <p className="face tabular mt-4 text-[40px]">{pool}</p>
          <p className="text-muted">сұрақ қазір дуэльге жарамды</p>
          {v && pool < v.count * 3 && <Notice tone="bad" className="mt-4">Сұрақ аз: ойыншылар бір сұрақты жиі көреді. Кемінде {v.count * 3} сұрақ болғаны жақсы.</Notice>}
          <ButtonLink href="/admin/questions" variant="outline" className="mt-5">Сұрақтарды өңдеу</ButtonLink>
        </Card>
      </div>
      <Notice className="mt-4">Ұпай: дұрыс жауап +100 және жылдамдық бонусы floor(50 × қалған уақыт / барлық уақыт). RP: жеңіс +25, тең +10, жеңіліс −10, матчтан шығу −15, 0-ден төмен түспейді. Бот пен доспен ойын рейтингке есептелмейді.</Notice>
      <Head title="«Тарих карточкасы» баптауы" text="Ойын қазір «Курс және бөлімдер» бетіндегі қосқышпен басқарылады. 2–5 ойыншы, бөлме 15 секундта жиналады. Жаңа бөлмелерге қолданылады." />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="rounded-card p-6">
          {!k ? <Skeleton className="h-40" /> : <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void saveCards(); }}>
            <Field label="Раунд саны" hint="1-ден 5-ке дейін">{(id) => <Input id={id} type="number" min={1} max={5} value={k.rounds} onChange={(e) => setCards({ ...k, rounds: Number(e.target.value) })} />}</Field>
            <Field label="Жазуға уақыт, секунд" hint="30-дан 120-ға дейін">{(id) => <Input id={id} type="number" min={30} max={120} value={k.seconds} onChange={(e) => setCards({ ...k, seconds: Number(e.target.value) })} />}</Field>
            <Field label="Дауыс беруге уақыт, секунд" hint="20-дан 60-қа дейін">{(id) => <Input id={id} type="number" min={20} max={60} value={k.vote} onChange={(e) => setCards({ ...k, vote: Number(e.target.value) })} />}</Field>
            <Switch checked={k.letter} onChange={(x) => setCards({ ...k, letter: x })} label="Әр раундта кездейсоқ әріп" />
            <Button type="submit" disabled={!cards}>Сақтау</Button>
          </form>}
        </Card>
        <Notice>Жауаптың дұрысын тек ойыншылардың дауысы шешеді: басқалардың көпшілігі «Дұрыс» десе не дауыс тең болса, жауап қабылданады (+{POINTS} ұпай). Сервер тек бос, әріпке сай емес және әдепсіз жауаптарды өзі алып тастайды. XP: қабылданған әр жауапқа +{CARD_XP.answer}, жеңіс +{CARD_XP.win}, тең +{CARD_XP.draw}; бір күнде бұл ойыннан {CARD_XP.day} XP-тен артық емес. Рейтингке (RP) әсер етпейді. Бүркіт-ботпен ойында XP тек боттың сөздігіндегі жауаптарға беріледі; сөздік мұғалімнің тексеруін күтеді.</Notice>
      </div>
    </>
  );
}
