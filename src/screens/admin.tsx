"use client";
import { Award, Megaphone, Clapperboard, ClipboardList, Filter, FolderOpen, MonitorPlay, Send, FileClock, Medal, ShieldAlert, TicketPercent, Swords, Timer, ArrowLeft, BadgeCheck, ChartColumn, ChevronLeft, ChevronRight, CircleHelp, Gamepad2, Layers, LayoutDashboard, type LucideIcon, MapPin, Pencil, Plus, Puzzle, Route, Search, SearchCheck, Settings2, Sparkles, Trash2, Trophy, Link2, BookOpen, CalendarDays, Library, UserRound, Users } from "lucide-react";
import { type ReactNode, useDeferredValue, useEffect, useState } from "react";
import { AdminDuelRules, AdminFlags, AdminLogs, AdminMatches, AdminRating, AdminWinners } from "@/admin/duel";
import { AdminAi } from "@/admin/ai";
import { AdminCourse } from "@/admin/course";
import { AdminFunnel } from "@/admin/funnel";
import { AdminCerts, AdminLeads } from "@/admin/sales";
import { AdminStudents, AdminWatch } from "@/admin/students";
import { AdminWeekly } from "@/admin/weekly";
import { AdminMaterials } from "@/admin/materials";
import { AdminPosts } from "@/admin/posts";
import { AdminVideos } from "@/admin/videos";
import { AdminOlympiads, AdminPromo } from "@/admin/olympiad";
import { Editor } from "@/admin/editor";
import { SPEC, STATUS, STATUS_TONE } from "@/admin/spec";
import { Rows } from "@/components/charts";
import { Logo } from "@/components/logo";
import { Button, ButtonLink } from "@/components/ui/button";
import { Dialog, Field, Input, Select, Textarea } from "@/components/ui/form";
import { Badge, Card, Empty, PageSkeleton, SectionHead } from "@/components/ui/primitives";
import { toast } from "@/components/ui/toast";
import { dependents } from "@/content/integrity";
import { settingsSchema } from "@/content/schema";
import type { Collection, Content, ItemOf, Settings, Status } from "@/content/types";
import { indexOf } from "@/lib/engine";
import { SERVER } from "@/lib/env";
import { MODE_LABEL } from "@/lib/journey";
import { Link, useNav } from "@/lib/nav";
import { api, useRemoteStatus } from "@/lib/remote";
import { type Profile, type Role, putItem, putSettings, removeItem, resetContent, setState, useAllContent, useProfile, useReady, useStore } from "@/lib/store";
import { cn, fmtNum } from "@/lib/utils";

/** sales — менеджер де көреді (менеджерге тек осылар), admin — тек әкімші, белгісізі — мұғалім мен әкімші. Құқықты сервер бөлек тексереді. */
const NAV: { id: string; label: string; icon: LucideIcon; admin?: boolean; sales?: boolean; group?: string }[] = [
  { id: "overview", label: "Шолу", icon: LayoutDashboard },
  { id: "students", label: "Оқушылар", icon: Users, admin: true, group: "Курс" },
  { id: "watch", label: "Видеосабақтар есебі", icon: MonitorPlay, admin: true },
  { id: "leads", label: "Тіркелгендер", icon: Send, sales: true },
  { id: "certs", label: "Сертификаттар", icon: BadgeCheck, sales: true },
  { id: "analytics", label: "Аналитика", icon: Filter, admin: true },
  { id: "videos", label: "Видеосабақтар", icon: Clapperboard, admin: true },
  { id: "materials", label: "Материалдар", icon: FolderOpen, admin: true },
  { id: "telegram", label: "Telegram хабарландыру", icon: Megaphone, admin: true },
  { id: "course", label: "Курс және бөлімдер", icon: Settings2, admin: true },
  { id: "weekly", label: "Апталық сынақтар", icon: ClipboardList, admin: true, group: "ҰБТ" },
  { id: "eras", label: "Дәуірлер", icon: Layers, group: "Оқу жолы" },
  { id: "chapters", label: "Тараулар", icon: Route },
  { id: "lessons", label: "Сабақтар", icon: BookOpen },
  { id: "questions", label: "Сұрақтар", icon: CircleHelp, group: "Тапсырмалар" },
  { id: "events", label: "Даталар мен оқиғалар", icon: CalendarDays },
  { id: "people", label: "Тұлғалар", icon: UserRound },
  { id: "pairs", label: "Жұптар", icon: Link2 },
  { id: "places", label: "Карта нысандары", icon: MapPin },
  { id: "cases", label: "Детектив істері", icon: SearchCheck },
  { id: "puzzles", label: "Пазлдар", icon: Puzzle },
  { id: "modes", label: "Ойын режимдері", icon: Gamepad2 },
  { id: "sources", label: "Дереккөздер", icon: Library, group: "Жүйе" },
  { id: "achievements", label: "Жетістіктер", icon: Trophy },
  { id: "rules", label: "XP және ҰБТ", icon: Settings2, admin: true },
  { id: "users", label: "Пайдаланушылар", icon: Users, admin: true },
  { id: "stats", label: "Ойын статистикасы", icon: ChartColumn },
  { id: "rating", label: "Рейтинг", icon: Trophy, group: "Дуэль" },
  { id: "winners", label: "Жеңімпаздар", icon: Award },
  { id: "matches", label: "Матчтар", icon: Swords },
  { id: "flags", label: "Күдікті әрекет", icon: ShieldAlert },
  { id: "logs", label: "Әкімші журналы", icon: FileClock },
  { id: "duel", label: "Дуэль баптауы", icon: Timer, admin: true },
  { id: "olympiad", label: "Олимпиадалар", icon: Medal, group: "Олимпиада" },
  { id: "promo", label: "Промокодтар", icon: TicketPercent, admin: true },
  { id: "hisi-ai", label: "HiSi AI", icon: Sparkles, admin: true, group: "HiSi AI" },
];
const ROLE: Record<Role, string> = { student: "Оқушы", teacher: "Мұғалім", manager: "Менеджер", admin: "Әкімші" };

export function AdminScreen({ section }: { section?: string }) {
  const ready = useReady();
  const remote = useRemoteStatus();
  const p = useProfile();
  const c = useAllContent();
  const nav = useNav();
  if (!ready || remote === "loading") return <PageSkeleton />;
  if (remote === "guest" || p.role === "student")
    return <div className="page py-20"><Empty title="Бұл бөлім қызметкерлерге арналған" text="Рөліңді әкімші өзгерте алады. Басқа профильмен кіріп көр." action={<><ButtonLink href="/login">Профиль таңдау</ButtonLink><ButtonLink href="/app" variant="outline">Оқу кеңістігіне</ButtonLink></>} /></div>;
  const admin = p.role === "admin";
  const manager = p.role === "manager";
  const items = NAV.filter((x) => admin || (manager ? x.sales : !x.admin && !x.sales));
  const at = NAV.find((x) => x.id === section) ?? items[0];
  let body: ReactNode;
  if (!items.includes(at)) body = <Empty title="Бұл бетке рұқсатың жоқ" text={manager ? "Менеджерге «Тіркелгендер» мен «Сертификаттар» беті ашық." : "Мұғалім материалды өңдеп, тексеруге жібере алады. Қалғаны әкімшіге ашық."} />;
  else if (at.id === "overview") body = <Overview c={c} admin={admin} />;
  else if (at.id === "students") body = <AdminStudents />;
  else if (at.id === "watch") body = <AdminWatch />;
  else if (at.id === "leads") body = <AdminLeads />;
  else if (at.id === "certs") body = <AdminCerts />;
  else if (at.id === "weekly") body = <AdminWeekly />;
  else if (at.id === "course") body = <AdminCourse />;
  else if (at.id === "rules") body = <Rules c={c} />;
  else if (at.id === "users") body = SERVER ? <RemoteUsers /> : <LocalUsers />;
  else if (at.id === "analytics") body = <AdminFunnel />;
  else if (at.id === "stats") body = SERVER ? <RemoteAnalytics c={c} /> : <LocalAnalytics c={c} />;
  else if (at.id === "rating") body = <AdminRating admin={admin} />;
  else if (at.id === "winners") body = <AdminWinners admin={admin} />;
  else if (at.id === "matches") body = <AdminMatches admin={admin} />;
  else if (at.id === "flags") body = <AdminFlags />;
  else if (at.id === "logs") body = <AdminLogs />;
  else if (at.id === "duel") body = <AdminDuelRules c={c} />;
  else if (at.id === "olympiad") body = <AdminOlympiads admin={admin} />;
  else if (at.id === "promo") body = <AdminPromo />;
  else if (at.id === "hisi-ai") body = <AdminAi />;
  else if (at.id === "videos") body = <AdminVideos />;
  else if (at.id === "materials") body = <AdminMaterials />;
  else if (at.id === "telegram") body = <AdminPosts />;
  else body = <List key={at.id} k={at.id as Collection} c={c} admin={admin} />;
  return (
    <div className="flex min-h-dvh max-lg:flex-col">
      <aside className="sticky top-0 hidden h-dvh w-[252px] shrink-0 flex-col border-r lg:flex">
        <Link href="/app" className="flex h-[84px] items-center px-7" aria-label="Оқу кеңістігіне оралу"><Logo /></Link>
        <nav aria-label="Басқару панелі" className="no-bar flex-1 overflow-y-auto px-4 pb-4">
          {items.map(({ id, label, icon: Icon, group }) => (
            <div key={id}>
              {group && <p className="px-3.5 pt-5 pb-1.5 text-[15.5px] text-muted">{group}</p>}
              <Link href={`/admin/${id}`} aria-current={at.id === id ? "page" : undefined} className={cn("flex min-h-11 items-center gap-3 rounded-full px-4 py-1.5 text-[15.5px] leading-tight font-medium transition-colors", at.id === id ? "bg-ink text-white" : "hover:bg-mist")}><Icon size={18} strokeWidth={2.1} aria-hidden className="shrink-0" />{label}</Link>
            </div>
          ))}
        </nav>
        <Link href="/app" className="m-4 flex h-11 items-center gap-3 rounded-full px-4 text-[15.5px] font-medium hover:bg-mist"><ArrowLeft size={18} strokeWidth={2.1} />Оқу кеңістігі</Link>
      </aside>
      <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b bg-white px-4 lg:hidden">
        <Button variant="ghost" size="icon" aria-label="Оқу кеңістігіне оралу" onClick={() => nav.push("/app")}><ArrowLeft size={20} strokeWidth={2.1} /></Button>
        <Select aria-label="Бөлім" value={items.includes(at) ? at.id : ""} onChange={(e) => nav.push(`/admin/${e.target.value}`)} className="flex-1">{items.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</Select>
      </header>
      <main className="min-w-0 flex-1"><div className="mx-auto w-full max-w-[1240px] px-4 py-8 sm:px-8 lg:py-10">{body}</div></main>
    </div>
  );
}

const Head = ({ title, text, aside }: { title: string; text?: string; aside?: ReactNode }) => <div className="mb-7 flex flex-wrap items-end justify-between gap-4"><div><h1 className="t-section text-[clamp(30px,3.2vw,44px)]">{title}</h1>{text && <p className="mt-1.5 text-muted">{text}</p>}</div>{aside}</div>;

/* ───────────── Шолу ───────────── */

type Any = { id: string; status: Status; verified?: boolean; era?: string; chapter?: string };
const LEARN: Collection[] = ["lessons", "questions", "events", "people", "pairs", "places", "cases", "puzzles"];

function Overview({ c, admin }: { c: Content; admin: boolean }) {
  const s = useStore();
  const [ask, setAsk] = useState(false);
  const all = LEARN.flatMap((k) => c[k] as Any[]);
  const by = (st: Status) => all.filter((x) => x.status === st).length;
  const checked = all.filter((x) => x.verified).length;
  const edits = Object.values(s.edits.put).reduce((n, x) => n + Object.keys(x ?? {}).length, 0) + Object.values(s.edits.del).reduce((n, x) => n + (x?.length ?? 0), 0) + (s.edits.settings ? 1 : 0);
  return (
    <>
      <Head title="Шолу" text="Материалдардың күйі және келесі қадамдар" aside={!SERVER && admin && edits > 0 && <Button variant="outline" onClick={() => setAsk(true)}>Бастапқы контентке қайтару</Button>} />
      <dl className="grid grid-cols-2 gap-4 xl:grid-cols-4">{([["Жарияланған", by("published")], ["Тексеруде", by("review")], ["Жоба", by("draft")], ["Мұғалім тексерген", `${checked} / ${all.length}`]] as const).map(([k, v]) => <Card key={k} className="p-5 sm:p-6"><dt className="text-[15.5px] text-muted">{k}</dt><dd className="face tabular mt-2.5 text-[36px] leading-none">{v}</dd></Card>)}</dl>
      {checked < all.length && <div className="mt-5 rounded-card bg-soft px-6 py-5"><p className="text-[18px] font-bold text-brand-dark">{all.length - checked} материал мұғалімнің тексеруін күтеді</p><p className="mt-1 max-w-[76ch] text-[15.5px]">Демо контент ашық дереккөздерге сүйеніп дайындалған, бірақ маман тексермеген. Материалды ашып, фактілерін салыстыр да, «Мұғалім тексерді» белгісін қос.</p></div>}
      <section className="mt-12">
        <SectionHead title="Дәуірлер бойынша қамту" />
        <div className="overflow-x-auto rounded-card bg-mist"><table className="w-full min-w-[720px] text-[15.5px]"><thead><tr className="border-b text-left text-[15.5px] text-muted"><th className="px-5 py-3.5 font-medium">Дәуір</th>{LEARN.map((k) => <th key={k} className="px-2 py-3.5 text-right font-medium last:pr-5">{{ lessons: "Сабақ", questions: "Сұрақ", events: "Дата", people: "Тұлға", pairs: "Жұп", places: "Карта", cases: "Іс", puzzles: "Пазл" }[k as "lessons"]}</th>)}</tr></thead><tbody className="divide-y">{c.eras.map((e) => <tr key={e.id}><td className="px-5 py-3.5 font-medium">{e.title}</td>{LEARN.map((k) => { const n = (c[k] as Any[]).filter((x) => x.era === e.id || (k === "lessons" && c.chapters.find((y) => y.id === x.chapter)?.era === e.id)).length; return <td key={k} className={cn("tabular px-2 py-3.5 text-right last:pr-5", !n && "text-bad")}>{n}</td>; })}</tr>)}</tbody></table></div>
      </section>
      <section className="mt-12"><SectionHead title="Жылдам қосу" /><div className="flex flex-wrap gap-2.5">{(["questions", "lessons", "people", "events", "cases", "places"] as const).map((k) => <ButtonLink key={k} href={`/admin/${k}`} variant="outline"><Plus size={16} />{SPEC[k].one}</ButtonLink>)}</div></section>
      <Dialog open={ask} onOpenChange={setAsk} title="Бастапқы контентке қайтарасың ба?" text={`Осы құрылғыда енгізілген ${edits} өзгеріс өшеді. Қайтару мүмкін емес.`}><div className="flex flex-wrap justify-end gap-2.5"><Button variant="outline" onClick={() => setAsk(false)}>Қалдыру</Button><Button variant="danger" onClick={() => { resetContent(); setAsk(false); toast("Бастапқы контент қайтарылды"); }}>Өзгерістерді өшіру</Button></div></Dialog>
    </>
  );
}

/* ───────────── Тізім ───────────── */

const PAGE = 20;

function List({ k, c, admin }: { k: Collection; c: Content; admin: boolean }) {
  const s = SPEC[k];
  const [text, setText] = useState("");
  const [era, setEra] = useState("all");
  const [st, setSt] = useState("all");
  const [page, setPage] = useState(0);
  const [sel, setSel] = useState<string[]>([]);
  const [edit, setEdit] = useState<Record<string, unknown> | null>(null);
  const [del, setDel] = useState<Any | null>(null);
  const q = useDeferredValue(text.trim().toLocaleLowerCase("kk"));
  const all = c[k] as unknown as Any[];
  const hasEra = !["eras", "sources", "achievements", "modes"].includes(k);
  const eraOf = (x: Any) => x.era ?? c.chapters.find((y) => y.id === x.chapter)?.era;
  const name = (x: Any) => s.name(x as never) || `Атаусыз ${s.one}`;
  const rows = all.filter((x) => (st === "all" || (st === "unverified" ? !x.verified : x.status === st)) && (!hasEra || era === "all" || eraOf(x) === era) && (!q || JSON.stringify(x).toLocaleLowerCase("kk").includes(q)));
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const at = Math.min(page, pages - 1);
  const shown = rows.slice(at * PAGE, (at + 1) * PAGE);
  const bulk = (status: Status) => { all.filter((x) => sel.includes(x.id)).forEach((x) => putItem(k, { ...x, status } as unknown as ItemOf<typeof k>)); toast(`${sel.length} материал: ${STATUS[status].toLowerCase()}`); setSel([]); };
  const links = del ? dependents(k, del.id, c) : [];
  return (
    <>
      <Head title={s.title} text={s.text} aside={k !== "modes" && <Button onClick={() => setEdit(s.blank(c))}><Plus size={17} />Жаңа {s.one}</Button>} />
      <div className="mb-4 flex flex-wrap gap-3">
        <label className="relative min-w-[200px] flex-1"><span className="sr-only">Іздеу</span><Search size={17} strokeWidth={2.1} aria-hidden className="absolute top-1/2 left-3.5 z-10 -translate-y-1/2 text-muted" /><Input type="search" placeholder="Іздеу" value={text} onChange={(e) => { setText(e.target.value); setPage(0); }} className="pl-10" /></label>
        {hasEra && <Select aria-label="Дәуір" value={era} onChange={(e) => { setEra(e.target.value); setPage(0); }} className="w-[220px] max-sm:w-full"><option value="all">Барлық дәуір</option>{c.eras.map((e) => <option key={e.id} value={e.id}>{e.title}</option>)}</Select>}
        <Select aria-label="Күйі" value={st} onChange={(e) => { setSt(e.target.value); setPage(0); }} className="w-[210px] max-sm:w-full"><option value="all">Кез келген күй</option>{(Object.keys(STATUS) as Status[]).map((x) => <option key={x} value={x}>{STATUS[x]}</option>)}{hasEra && <option value="unverified">Тексерілмеген</option>}</Select>
      </div>
      {sel.length > 0 && <div className="settle mb-4 flex flex-wrap items-center gap-2.5 rounded-card bg-soft px-5 py-3.5"><p className="mr-auto text-[15.5px] font-medium">{sel.length} материал таңдалды</p>{admin && <Button size="sm" onClick={() => bulk("published")}>Жариялау</Button>}<Button size="sm" variant="outline" onClick={() => bulk("review")}>Тексеруге жіберу</Button>{admin && <Button size="sm" variant="outline" onClick={() => bulk("draft")}>Жариядан алу</Button>}<Button size="sm" variant="ghost" onClick={() => setSel([])}>Таңдауды алу</Button></div>}
      {shown.length === 0 ? <Empty title="Материал табылмады" text={all.length ? "Сүзгіні өзгертіп көр." : `Бірінші ${s.one} қос.`} action={k !== "modes" && <Button onClick={() => setEdit(s.blank(c))}>Жаңа {s.one}</Button>} /> : (
        <ul className="divide-y rounded-card bg-mist">
          {shown.map((x) => (
            <li key={x.id} className="flex items-center gap-3 px-4 py-3 sm:gap-4 sm:px-5">
              <input type="checkbox" aria-label={`Таңдау: ${name(x)}`} checked={sel.includes(x.id)} onChange={(e) => setSel((l) => (e.target.checked ? [...l, x.id] : l.filter((y) => y !== x.id)))} className="size-[18px] shrink-0 accent-brand" />
              <button type="button" onClick={() => setEdit(x as unknown as Record<string, unknown>)} className="flex-1 py-1 text-left"><span className="line-clamp-2 text-[15.5px] leading-snug font-medium hover:text-brand-dark">{name(x)}</span><span className="line-clamp-1 text-[15.5px] text-muted">{s.meta(x as never, c)}</span></button>
              {x.verified && <BadgeCheck size={18} strokeWidth={1.9} className="shrink-0 text-ok" aria-label="Мұғалім тексерген" />}
              <Badge tone={STATUS_TONE[x.status]} className="max-sm:hidden">{STATUS[x.status]}</Badge>
              <span className="flex shrink-0"><Button variant="ghost" size="icon" aria-label={`Өңдеу: ${name(x)}`} onClick={() => setEdit(x as unknown as Record<string, unknown>)}><Pencil size={17} strokeWidth={2.1} /></Button>{k !== "modes" && admin && <Button variant="ghost" size="icon" aria-label={`Өшіру: ${name(x)}`} onClick={() => setDel(x)}><Trash2 size={17} strokeWidth={2.1} /></Button>}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-4 flex items-center justify-between text-[15.5px] text-muted"><p className="tabular">{rows.length} материал</p>{pages > 1 && <div className="flex items-center gap-1"><Button variant="ghost" size="icon" aria-label="Алдыңғы бет" disabled={at === 0} onClick={() => setPage(at - 1)}><ChevronLeft size={18} /></Button><span className="tabular px-1">{at + 1} / {pages}</span><Button variant="ghost" size="icon" aria-label="Келесі бет" disabled={at + 1 >= pages} onClick={() => setPage(at + 1)}><ChevronRight size={18} /></Button></div>}</div>
      {edit && <Editor key={String(edit.id)} k={k} item={edit} c={c} canPublish={admin} onClose={() => setEdit(null)} />}
      <Dialog open={!!del} onOpenChange={(v) => !v && setDel(null)} title={links.length ? "Алдымен байланысын ажырат" : "Материалды өшіресің бе?"} text={del ? (links.length ? `«${name(del)}» материалына ${links.join(", ")} байланған. Оларды көшір не өшір, болмаса материалды жариядан ал.` : `«${name(del)}» өшеді. Оны уақытша жасыру үшін жариядан алу жеткілікті.`) : undefined}><div className="flex flex-wrap justify-end gap-2.5"><Button variant="outline" onClick={() => setDel(null)}>Жабу</Button>{!links.length && <Button variant="danger" onClick={() => { if (del) removeItem(k, del.id); setDel(null); toast("Материал өшірілді"); }}>Өшіру</Button>}</div></Dialog>
    </>
  );
}

/* ───────────── XP және ҰБТ ───────────── */

type Num = Exclude<keyof Settings, "id" | "ubtNote">;
const NUMS: [string, string, [Num, string, string][]][] = [
  ["XP жүйесі", "Бір тапсырманы қайталап XP жинау мүмкін емес: толық балл тек бірінші дұрыс жауапқа беріледі.", [["xpFirst", "Жаңа білім", "Бірінші дұрыс жауап"], ["xpReview", "Қайталау", "Мерзімінде дұрыс қайталау"], ["xpLesson", "Сабақты аяқтау", "Бір рет беріледі"], ["xpDaily", "Күн тапсырмасы", "Күніне бір рет"], ["xpFinal", "Boss Level", "Дәуір сынағынан өткені үшін"], ["finalPass", "Boss Level шегі, %", "Өту үшін керек үлес"]]],
  ["ҰБТ сынағы", "Формат өзгерсе, осы жерден жаңартуға болады.", [["ubtCount", "Сұрақ саны", "Сынақ емтихандағы барлық сұрақ"], ["ubtMinutes", "Уақыты, минут", "Таймер ұзақтығы"], ["ubtPass", "Өту шегі, дұрыс жауап", "Нәтиже экранында көрінеді"], ["ubtContext", "Контекстік сұрақ", "Жалпы санның ішінде"]]],
];

function Rules({ c }: { c: Content }) {
  const [f, setF] = useState(c.settings);
  const [bad, setBad] = useState<string[]>([]);
  const save = () => {
    const { id: _, ...x } = f;
    void _;
    const r = settingsSchema.safeParse(x);
    if (!r.success) { setBad(r.error.issues.map((i) => String(i.path[0]))); toast("Белгіленген мәндерді түзет", "bad"); return; }
    setBad([]); putSettings(r.data); toast("Баптау сақталды");
  };
  return (
    <form onSubmit={(e) => { e.preventDefault(); save(); }}>
      <Head title="XP және ҰБТ" aside={<Button type="submit" disabled={JSON.stringify(f) === JSON.stringify(c.settings)}>Сақтау</Button>} />
      {NUMS.map(([t, d, rows]) => <Card key={t} className="mb-5 p-6 sm:p-8"><h2 className="t-card">{t}</h2><p className="mt-1 mb-6 text-muted">{d}</p><div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{rows.map(([k, l, h]) => <Field key={k} label={l} hint={h} error={bad.includes(k) ? "Мән рұқсат етілген аралықтан тыс" : undefined}>{(id) => <Input id={id} type="number" value={Number.isNaN(f[k]) ? "" : f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value === "" ? NaN : Number(e.target.value) })} />}</Field>)}</div></Card>)}
      <Card className="p-6 sm:p-8"><Field label="Тегін диагностиканың астындағы ескертпе" hint="Расталмаған параметрді ресми деп көрсетпеу үшін бұл мәтін оқушыға әрдайым көрінеді." error={bad.includes("ubtNote") ? "10–400 таңба болуы керек" : undefined}>{(id) => <Textarea id={id} value={f.ubtNote} onChange={(e) => setF({ ...f, ubtNote: e.target.value })} />}</Field></Card>
    </form>
  );
}

/* ───────────── Пайдаланушылар ───────────── */

interface UserRow { id: string; nick: string; grade: string; role: Role; xp: number; sessions: number }

function UserList({ rows, onRole, me }: { rows: UserRow[]; onRole: (id: string, r: Role) => void; me: string }) {
  const admins = rows.filter((x) => x.role === "admin").length;
  return (
    <ul className="divide-y rounded-card bg-mist">{rows.map((x) => <li key={x.id} className="flex flex-wrap items-center gap-x-5 gap-y-3 px-5 py-4"><span className="grid size-11 place-items-center rounded-full bg-violet font-bold text-white">{x.nick.slice(0, 1).toUpperCase()}</span><span className="min-w-[140px] flex-1"><span className="block font-bold">{x.nick}{x.id === me && <span className="font-normal text-muted"> · сен</span>}</span><span className="text-[15.5px] text-muted">{x.grade}</span></span><span className="tabular text-[15.5px] text-muted">{fmtNum(x.xp)} XP · {x.sessions} ойын</span><Select aria-label={`${x.nick} рөлі`} value={x.role} disabled={x.role === "admin" && admins === 1} title={x.role === "admin" && admins === 1 ? "Соңғы әкімшінің рөлін өзгертуге болмайды" : undefined} onChange={(e) => onRole(x.id, e.target.value as Role)} className="w-[160px]">{(Object.keys(ROLE) as Role[]).map((r) => <option key={r} value={r}>{ROLE[r]}</option>)}</Select></li>)}</ul>
  );
}
const RoleNote = () => <p className="mt-5 max-w-[80ch] text-[15.5px] leading-relaxed text-muted">Оқушы тек оқу кеңістігін көреді. Мұғалім материалды өңдеп, тексеруге жібереді. Менеджер барлық тіркелген оқушы мен сертификаттарды көреді, видеосабақтар мен ойындарға рұқсат береді, қоңырау күйі мен түсініктемесін қояды, келісім берген оқушыға ғана қоңырау шала алады. Әкімші жариялайды, есептер мен рөлдерді басқарады.</p>;

function LocalUsers() {
  const s = useStore();
  const rows = Object.values(s.profiles).map((x) => ({ id: x.id, nick: x.nick, grade: x.grade, role: x.role, xp: x.xp, sessions: x.sessions.length }));
  return <><Head title="Пайдаланушылар" text="Осы құрылғыдағы профильдер мен олардың рөлдері" /><UserList rows={rows} me={s.current} onRole={(id, role) => { setState((y) => ({ ...y, profiles: { ...y.profiles, [id]: { ...y.profiles[id], role } } })); toast("Рөл өзгерді"); }} /><RoleNote /></>;
}

function RemoteUsers() {
  const me = useProfile();
  const [rows, setRows] = useState<UserRow[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { void api<{ users: UserRow[] }>("/admin/users").then((r) => (r.ok ? setRows(r.data.users) : setError(r.error))); }, []);
  const change = async (id: string, role: Role) => { const r = await api("/admin/users", { method: "PATCH", body: { id, role } }); if (r.ok) { setRows((l) => l?.map((x) => (x.id === id ? { ...x, role } : x)) ?? null); toast("Рөл өзгерді"); } else toast(r.error, "bad"); };
  return <><Head title="Пайдаланушылар" text="Аккаунттар мен рөлдер" />{error ? <Empty title="Тізім жүктелмеді" text={error} /> : !rows ? <PageSkeleton /> : <UserList rows={rows} me={me.id} onRole={(id, r) => void change(id, r)} />}<RoleNote /></>;
}

/* ───────────── Аналитика ───────────── */

interface Report { users: number; sessions: number; answers: number; accuracy: number; modes: { mode: string; n: number }[]; hard: { id: string; seen: number; rate: number }[] }

function localReport(list: Profile[], c: Content): Report {
  const idx = indexOf(c);
  const modes = new Map<string, number>();
  const items = new Map<string, { ok: number; seen: number }>();
  let sessions = 0;
  for (const p of list) {
    for (const s of p.sessions) { sessions++; modes.set(s.mode, (modes.get(s.mode) ?? 0) + 1); }
    for (const [id, x] of Object.entries(p.items)) if (idx.has(id)) { const a = items.get(id) ?? { ok: 0, seen: 0 }; a.ok += x.ok; a.seen += x.seen; items.set(id, a); }
  }
  const seen = [...items.values()].reduce((n, x) => n + x.seen, 0);
  const ok = [...items.values()].reduce((n, x) => n + x.ok, 0);
  return { users: list.length, sessions, answers: seen, accuracy: seen ? Math.round((ok / seen) * 100) : 0, modes: [...modes].map(([mode, n]) => ({ mode, n })).sort((a, b) => b.n - a.n), hard: [...items].map(([id, x]) => ({ id, seen: x.seen, rate: Math.round((x.ok / x.seen) * 100) })).filter((x) => x.rate < 70).sort((a, b) => a.rate - b.rate || b.seen - a.seen).slice(0, 10) };
}

function ReportView({ r, c, text }: { r: Report; c: Content; text: string }) {
  const idx = indexOf(c);
  return (
    <>
      <Head title="Ойын статистикасы" text={text} />
      <dl className="grid grid-cols-2 gap-4 xl:grid-cols-4">{([["Профиль", r.users], ["Аяқталған ойын", r.sessions], ["Берілген жауап", r.answers], ["Орташа дәлдік", r.answers ? `${r.accuracy}%` : "—"]] as const).map(([k, v]) => <Card key={k} className="p-5 sm:p-6"><dt className="text-[15.5px] text-muted">{k}</dt><dd className="face tabular mt-2.5 text-[36px] leading-none">{typeof v === "number" ? fmtNum(v) : v}</dd></Card>)}</dl>
      {r.sessions === 0 ? <Empty className="mt-5" title="Дерек әлі жиналмаған" text="Бірінші ойын аяқталғаннан кейін режимдердің танымалдығы мен қиын тапсырмалар осында шығады." /> : (
        <div className="mt-5 grid gap-5 lg:grid-cols-2">
          <Card className="p-6 sm:p-8"><h2 className="t-card mb-6">Режимдер бойынша ойындар</h2><Rows unit="ойын" data={r.modes.map((m) => ({ label: MODE_LABEL[m.mode] ?? m.mode, value: m.n }))} /></Card>
          <Card className="p-6 sm:p-8"><h2 className="t-card">Қиын тапсырмалар</h2><p className="mt-1 mb-3 text-[15.5px] text-muted">Дұрыс жауап үлесі 70%-дан төмен. Сұрақтың қойылуын тексеріп көрген жөн.</p>{r.hard.length ? <ul className="divide-y">{r.hard.map((x) => <li key={x.id} className="flex items-baseline justify-between gap-5 py-3"><span className="line-clamp-2 text-[15.5px]">{idx.get(x.id)?.title ?? x.id}</span><span className="tabular text-[15.5px] whitespace-nowrap text-muted">{x.rate}% · {x.seen}</span></li>)}</ul> : <p className="text-muted">Мұндай тапсырма жоқ.</p>}</Card>
        </div>
      )}
    </>
  );
}

function LocalAnalytics({ c }: { c: Content }) {
  const s = useStore();
  return <ReportView r={localReport(Object.values(s.profiles), c)} c={c} text="Осы құрылғыдағы барлық профильдің нәтижесі" />;
}

function RemoteAnalytics({ c }: { c: Content }) {
  const [r, setR] = useState<Report | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { void api<Report>("/admin/analytics").then((x) => (x.ok ? setR(x.data) : setError(x.error))); }, []);
  if (error) return <Empty title="Статистика жүктелмеді" text={error} />;
  return r ? <ReportView r={r} c={c} text="Барлық оқушының жинақталған нәтижесі" /> : <PageSkeleton />;
}
