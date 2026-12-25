"use client";
/**
 * HiSi AI: тарих бойынша көмекші. Бүйір мәзір (чаттар, кітапхана, сақталғандар, тесттер, конспектілер),
 * чат (жауап ағынмен келеді, сілтемелерімен), қатар ашылатын кітап терезесі, ҰБТ тесттері.
 */
import { Menu, PanelLeftOpen, SquarePen } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { type KeyboardEvent, type PointerEvent, useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { type Attached, Composer } from "@/ai/composer";
import { Home } from "@/ai/home";
import { Dots, Icon, Layer } from "@/ai/kit";
import { type Actions, MessageView } from "@/ai/message";
import { Confirm, LibraryPanel, NotesPanel, QuizzesPanel, SavedPanel, SettingsDialog } from "@/ai/panels";
import { QuizBuilder, QuizCard } from "@/ai/quiz";
import { Sidebar, type Tab } from "@/ai/sidebar";
import { type SelAction, type Target, Viewer } from "@/ai/viewer";
import { OfferCard } from "@/components/course";
import { toast } from "@/components/ui/toast";
import { takeAsk } from "@/lib/ai/handoff";
import { markAiSeen } from "@/lib/ai/news";
import { type ChatInput, aiStatus, createNote, deleteConv, listConvs, listDocs, loadConv, patchConv, setPrefs, stopChat, streamChat, usePrefs, useSystemDark, useWide, vote } from "@/lib/ai/client";
import { type AiStatus, type Attach, type ConvItem, type DocItem, MODES, type Mode, type Msg, type QuizView, type Source, type Stage, needsAi, weekNote, weekOver } from "@/lib/ai/types";
import { SERVER } from "@/lib/env";
import { Link } from "@/lib/nav";
import { pullProfile } from "@/lib/remote";
import { useNow, useProfile } from "@/lib/store";
import { useCourse } from "@/lib/use-course";
import { cn } from "@/lib/utils";

const isId = (s: string | null | undefined): s is string => !!s && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
type Live = { msg: Msg; stage: Stage | null };
type Quote = NonNullable<Attached["quote"]>;

export function AiScreen() {
  const p = useProfile();
  const prefs = usePrefs();
  const sysDark = useSystemDark();
  const wide = useWide(1024);
  const now = useNow();
  const theme: "light" | "dark" = prefs.theme === "system" ? (sysDark ? "dark" : "light") : prefs.theme;
  const admin = p.role === "admin";
  const course = useCourse();

  const [status, setStatus] = useState<AiStatus | null>(null);
  const [statusErr, setStatusErr] = useState<string | null>(null);
  const [docs, setDocs] = useState<DocItem[]>([]);
  const [docsLoading, setDocsLoading] = useState(true);
  const [convs, setConvs] = useState<ConvItem[]>([]);
  const [query, setQuery] = useState("");
  // Мекенжайдағы ?c=… чат бет ашылғанда бірден жүктеледі
  const [first] = useState(() => { const c = typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("c"); return isId(c) ? c : null; });
  const [cur, setCur] = useState<string | null>(first);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [quizzes, setQuizzes] = useState<QuizView[]>([]);
  const [live, setLive] = useState<Live | null>(null);
  const [opening, setOpening] = useState(!!first && SERVER);
  const [tab, setTab] = useState<Tab>("chats");
  const [scope, setScope] = useState<string[]>([]);
  const [attached, setAttached] = useState<Attached>({});
  const [draft, setDraft] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [target, setTarget] = useState<Target | null>(null);
  const [ratio, setRatio] = useState(prefs.split);
  const [collapsed, setCollapsed] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [settings, setSettings] = useState(false);
  const [builder, setBuilder] = useState<{ topic: string; scope: string[] } | null>(null);
  const [delConv, setDelConv] = useState<ConvItem | null>(null);

  const abort = useRef<AbortController | null>(null);
  /** Қазір жазылып жатқан жауаптың сұрау белгісі («Тоқтат» үшін) және жетпей қалған сұрақ: қайта жіберсе, сол белгі қолданылады. */
  const reqId = useRef<string | null>(null);
  const failed = useRef<{ key: string; id: string } | null>(null);
  const liveRef = useRef<Live | null>(null);
  const raf = useRef(0);
  const thread = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const splitBox = useRef<HTMLDivElement>(null);
  const ratioRef = useRef(ratio);

  // ИИ жауабы қазір қолжетімді ме (кілт қойылған, шек бітпеген). Болмаса — тек тегін іздеу.
  const aiOn = !!status?.ready && status.left > 0;
  const quizOn = !!status?.ready && status.quizLeft > 0;
  const booksOn = !!status?.books;
  const webAllowed = !!status?.web && aiOn;
  /** Курсқа қосылмаған оқушының апталық хабарламасы бітті: өрістің орнында курсқа шақыру тұрады. */
  const spent = !!status?.week && status.week.left <= 0;
  const modes: Mode[] = !status || spent ? [] : MODES.filter((m) => (m === "find" ? booksOn : !aiOn ? false : m === "books" ? booksOn : m === "web" ? webAllowed : webAllowed && booksOn));
  const mode: Mode = modes.includes(prefs.mode) ? prefs.mode : !aiOn ? "find" : booksOn ? (webAllowed ? "auto" : "books") : "web";
  /** Тегін іздеуден ИИ-ге ауысқанда қолданылатын режим. */
  const aiMode: Mode = needsAi(mode) ? mode : booksOn ? "books" : "web";
  const busy = !!live;
  const title = convs.find((c) => c.id === cur)?.title ?? (msgs.length ? "Чат" : "Жаңа чат");

  /* ───────────── Жүктеу ───────────── */

  const loadStatus = useCallback(async () => { const r = await aiStatus(); if (r.ok) { setStatus(r.data); setStatusErr(null); } else setStatusErr(r.error); }, []);
  const loadDocs = useCallback(async () => { const r = await listDocs(); if (r.ok) setDocs(r.data.items.filter((x) => !x.mine)); setDocsLoading(false); }, []);
  const loadConvs = useCallback(async (q = "") => { const r = await listConvs(q); if (r.ok) setConvs(r.data.items); }, []);

  const want = useRef<string | null>(first);
  const apply = useCallback((id: string, r: Awaited<ReturnType<typeof loadConv>>) => {
    if (want.current !== id) return; // оқушы бұл арада басқа чатқа ауысты
    setOpening(false);
    if (!r.ok) { setNotice(r.error); setCur(null); want.current = null; return; }
    stick.current = true;
    setMsgs(r.data.messages); setQuizzes(r.data.quizzes); setScope(r.data.conv.scope ?? []);
  }, []);

  // Бет жаңарғанда не басқа чатқа ауысқанда жауап серверде жазыла береді: соңғысы сұрақ болса, жауабы сақталғанша күтіледі
  const last = msgs.at(-1);
  const pending = !live && !!cur && last?.role === "user" && now - last.at < 5 * 60_000 ? cur : null;
  useEffect(() => {
    if (!pending || !SERVER) return;
    const t = setInterval(() => void loadConv(pending).then((r) => { if (r.ok && r.data.messages.at(-1)?.role === "assistant") apply(pending, r); }), 4000);
    return () => clearInterval(t);
  }, [pending, apply]);

  const open = (id: string) => {
    abort.current?.abort();
    want.current = id;
    setTab("chats"); setDrawer(false); setCur(id); setOpening(true); setNotice(null); setMsgs([]); setQuizzes([]);
    void loadConv(id).then((r) => apply(id, r));
  };

  useEffect(() => {
    if (!SERVER) return;
    let on = true;
    void Promise.all([aiStatus(), listDocs()]).then(([s, d]) => {
      if (!on) return;
      if (s.ok) setStatus(s.data); else setStatusErr(s.error);
      if (d.ok) setDocs(d.data.items.filter((x) => !x.mine));
      setDocsLoading(false);
    });
    if (first) void loadConv(first).then((r) => { if (on) apply(first, r); });
    return () => { on = false; };
  }, [apply, first]);
  useEffect(() => () => { abort.current?.abort(); cancelAnimationFrame(raf.current); }, []);
  // Курс осы бет ашық тұрғанда қосылса не мерзімі бітсе, шек бірден жаңарады
  useEffect(() => { if (!SERVER || !course.ready) return; let on = true; void aiStatus().then((r) => { if (on && r.ok) setStatus(r.data); }); return () => { on = false; }; }, [course.ready]);

  // Чаттар тізімі: іздеу сөзі өзгергенде сәл күтіп барып сұралады
  useEffect(() => {
    if (!SERVER) return;
    const t = setTimeout(() => void loadConvs(query.trim()), query ? 260 : 0);
    return () => clearTimeout(t);
  }, [query, loadConvs]);

  // Ашық чат мекенжайда тұрады (?c=…): бетті жаңартса не сілтемемен бөліссе, сол чат ашылады
  useEffect(() => {
    const url = cur ? `/hisi-ai?c=${cur}` : "/hisi-ai";
    if (window.location.pathname + window.location.search !== url) window.history.replaceState(window.history.state, "", url);
  }, [cur]);

  // Жаңа хабар келгенде төменге жылжиды (оқушы жоғарыны оқып отырмаса)
  useEffect(() => { const el = thread.current; if (!el) return; if (!msgs.length && !quizzes.length && !live) el.scrollTop = 0; else if (stick.current) el.scrollTop = el.scrollHeight; }, [msgs, live, quizzes]);

  /* ───────────── Чат ───────────── */

  const newChat = () => {
    abort.current?.abort();
    want.current = null;
    setCur(null); setMsgs([]); setQuizzes([]); setScope([]); setAttached({}); setDraft(""); setNotice(null); setTab("chats"); setDrawer(false);
    setTimeout(() => document.getElementById("ai-input")?.focus(), 60);
  };

  const flush = () => { raf.current = 0; const l = liveRef.current; setLive(l && { stage: l.stage, msg: { ...l.msg, sources: [...l.msg.sources] } }); };
  const schedule = () => { raf.current ||= requestAnimationFrame(flush); };

  async function send(text: string, o: { mode?: Mode; quote?: Quote } = {}) {
    if (busy || !status || !text.trim()) return;
    const m = o.mode ?? mode;
    if (!modes.includes(m)) return;
    const q = o.quote ?? attached.quote;
    const attach: Attach[] = [];
    if (q) attach.push({ kind: "quote", name: q.title, docId: q.docId, page: q.page });
    const t0 = Date.now();
    const user: Msg = { id: `u${t0}`, role: "user", text: text.trim(), mode: m, style: prefs.style, status: "done", sources: [], attach, at: t0, ms: null, vote: null };
    const ctrl = new AbortController();
    abort.current = ctrl;
    liveRef.current = { stage: "analyze", msg: { id: `a${t0}`, role: "assistant", text: "", mode: m, style: prefs.style, status: "done", sources: [], attach: [], at: t0 + 1, ms: null, vote: null } };
    stick.current = true;
    setNotice(null);
    setMsgs((l) => [...l, user]);
    setLive(liveRef.current);
    if (!o.quote) { setDraft(""); setAttached({}); }
    let started = false;
    let convId = cur;
    const body = { conversationId: cur, text: user.text, mode: m, style: prefs.style, scope: scope.length && m !== "web" ? scope : undefined, quote: q ? { docId: q.docId, page: q.page, text: q.text.slice(0, 2000) } : undefined };
    const key = JSON.stringify(body);
    const input: ChatInput = { ...body, id: failed.current?.key === key ? failed.current.id : crypto.randomUUID() };
    failed.current = { key, id: input.id };
    reqId.current = input.id;
    try {
      await streamChat(input, (e) => {
        const L = liveRef.current;
        if (!L) return;
        switch (e.t) {
          case "start":
            started = true;
            if (!convId) { convId = e.conversationId; setCur(e.conversationId); setConvs((l) => [{ id: e.conversationId, title: e.title, pinned: false, at: Date.now(), scope }, ...l.filter((c) => c.id !== e.conversationId)]); }
            break;
          case "stage": L.stage = e.s; break;
          case "text": L.msg.text += e.v; if (L.stage !== "write") L.stage = "write"; break;
          case "source": L.msg.sources.push(e.src); break;
          case "nobook": L.msg.status = "nobook"; break;
          case "done": failed.current = null; L.msg.id = e.messageId; L.msg.status = e.status; L.msg.ms = e.ms; break;
          case "error": L.msg.status = "error"; setNotice(e.error); break;
        }
        schedule();
      }, ctrl.signal, () => {
        // Байланыс қайта орнады: сервер сақталған жауапты басынан береді
        const L = liveRef.current;
        if (L) { L.msg.text = ""; L.msg.sources = []; L.msg.status = "done"; schedule(); }
      });
    } catch (e) {
      const err = e instanceof Error ? e.message : "HiSi AI жауап бермеді.";
      if (!started) {
        // Сұрақ серверге жетпеді не шектеу: хабар алынып, мәтін өріске қайтарылады
        cancelAnimationFrame(raf.current); raf.current = 0;
        liveRef.current = null;
        setLive(null);
        setMsgs((l) => l.filter((x) => x.id !== user.id));
        if (!o.quote) setDraft(text);
        setNotice(err);
        abort.current = null;
        void loadStatus();
        return;
      }
      if (liveRef.current) liveRef.current.msg.status = "error";
      setNotice(err);
    }
    cancelAnimationFrame(raf.current); raf.current = 0;
    const fin = liveRef.current;
    liveRef.current = null;
    if (fin) {
      if (ctrl.signal.aborted && !isId(fin.msg.id)) fin.msg.status = "stopped";
      setMsgs((l) => [...l, { ...fin.msg, sources: [...fin.msg.sources] }]);
    }
    setLive(null);
    abort.current = null;
    void loadStatus();
    void loadConvs(query.trim());
  }

  // Басқа беттен келген сұрақ (басты беттегі өріс, ойындағы «Неге қате?»): статус жүктелген соң бір рет жіберіледі.
  // ИИ шегі бітсе — тегін іздеумен, ештеңе қолжетімсіз болса — өріске жазылып қалады.
  useEffect(() => markAiSeen(), []);
  const handed = useRef(false);
  const takeHanded = useEffectEvent(() => {
    const a = takeAsk();
    if (!a || first) return;
    const m: Mode | null = a.mode === "ai" && aiOn ? aiMode : modes.includes("find") ? "find" : null;
    if (m && modes.includes(m)) void send(a.text, { mode: m });
    else { setDraft(a.text); setTimeout(() => document.getElementById("ai-input")?.focus(), 60); }
  });
  useEffect(() => {
    if (handed.current || !status) return;
    handed.current = true;
    takeHanded();
  }, [status]);

  const stop = () => { const c = abort.current, id = reqId.current; if (!c) return; if (id) void stopChat(id).finally(() => c.abort()); else c.abort(); };
  const questionBefore = (m: Msg) => { const i = msgs.findIndex((x) => x.id === m.id); for (let j = i - 1; j >= 0; j--) if (msgs[j].role === "user") return msgs[j]; return null; };

  const openPage = (docId: string, page: number, quote: string | null = null, resume = false) => setTarget({ docId, page, quote, nonce: Date.now(), resume });
  const openBook = (s: Extract<Source, { kind: "book" }>) => openPage(s.docId, s.page, s.quote || null);

  const act: Actions = {
    openBook,
    webOn: webAllowed,
    aiOn,
    // Тегін іздеу нәтижесінен кейін: сол сұраққа HiSi AI жауап жазсын
    ask: (m) => { const q = questionBefore(m); if (q) void send(q.text, { mode: aiMode }); },
    saveQuote: async (s) => {
      const r = await createNote({ kind: "quote", title: `${s.title}, ${s.label ?? s.page}-бет`.slice(0, 160), body: s.quote.slice(0, 40_000), docId: s.docId, page: s.page });
      toast(r.ok ? "Үзінді сақталды" : r.error, r.ok ? "ink" : "bad");
    },
    vote: async (m, v) => {
      if (!isId(m.id)) return;
      const next = m.vote === v ? 0 : v;
      setMsgs((l) => l.map((x) => (x.id === m.id ? { ...x, vote: next || null } : x)));
      const r = await vote(m.id, next as 1 | -1 | 0);
      if (!r.ok) toast(r.error, "bad");
    },
    save: async (m, kind) => {
      const q = questionBefore(m);
      const r = await createNote({ kind, title: (q?.text ?? m.text.split("\n")[0]).replace(/\s+/g, " ").slice(0, 150) || "Жауап", body: m.text, sources: m.sources, messageId: isId(m.id) ? m.id : null });
      toast(r.ok ? (kind === "answer" ? "Сақталғандарға қосылды" : "Конспектіге қосылды") : r.error, r.ok ? "ink" : "bad");
    },
    regenerate: (m) => { const q = questionBefore(m); if (q) void send(q.text, { mode: q.mode }); },
    web: (m) => { const q = questionBefore(m); if (q) void send(q.text, { mode: "web" }); },
    suggest: (t) => void send(t, { mode: aiMode }),
    quiz: () => { const q = [...msgs].reverse().find((x) => x.role === "user"); setBuilder({ topic: q?.text.slice(0, 200) ?? "", scope }); },
  };

  const onSel = async (a: SelAction, x: { docId: string; page: number; label: string | null; text: string; title: string }) => {
    const quote: Quote = { docId: x.docId, page: x.page, label: x.label, text: x.text, title: x.title };
    if (a === "explain") { setTab("chats"); void send("Осы үзіндіні түсіндірші.", { quote, mode: aiMode }); }
    else if (a === "summary") { setTab("chats"); void send("Осы үзіндінің қысқаша мазмұнын жаз.", { quote, mode: aiMode }); }
    else if (a === "quiz") setBuilder({ topic: x.text.replace(/\s+/g, " ").slice(0, 160), scope: [x.docId] });
    else if (a === "ask") { setTab("chats"); setAttached((s) => ({ ...s, quote })); if (!wide) setTarget(null); setTimeout(() => document.getElementById("ai-input")?.focus(), 60); }
    else {
      const r = await createNote({ kind: "quote", title: `${x.title}, ${x.label ?? x.page}-бет`.slice(0, 160), body: x.text.slice(0, 40_000), docId: x.docId, page: x.page });
      toast(r.ok ? "Үзінді сақталды" : r.error, r.ok ? "ink" : "bad");
    }
  };

  /* ───────────── Бөлгіш (чат | кітап) ───────────── */

  const setSplit = (v: number) => { const x = clamp(v, 0.3, 0.72); ratioRef.current = x; setRatio(x); };
  const drag = (e: PointerEvent<HTMLDivElement>) => {
    const box = splitBox.current?.getBoundingClientRect();
    if (!box) return;
    e.preventDefault();
    document.body.style.userSelect = "none";
    const move = (ev: globalThis.PointerEvent) => setSplit((ev.clientX - box.left) / box.width);
    const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); document.body.style.userSelect = ""; setPrefs({ split: ratioRef.current }); };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };
  const dragKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    setSplit(ratioRef.current + (e.key === "ArrowLeft" ? -0.03 : 0.03));
    setPrefs({ split: ratioRef.current });
  };

  /* ───────────── Көрініс ───────────── */

  const items = useMemo(() => [...msgs.map((m) => ({ k: "m" as const, at: m.at, m })), ...quizzes.map((q) => ({ k: "q" as const, at: q.at, q }))].sort((a, b) => a.at - b.at), [msgs, quizzes]);
  const lastAnswer = [...msgs].reverse().find((m) => m.role === "assistant")?.id;
  const empty = !items.length && !live && !opening;
  const disabled = !SERVER ? "HiSi AI сайттың серверлік нұсқасында ғана жұмыс істейді" : statusErr ? statusErr : !status ? "Жүктелуде…" : !modes.length ? (status.ready && status.left <= 0 ? "Бүгінге сұрақ шегі бітті. Ертең жалғастыра аласың" : "HiSi AI уақытша өшірулі") : null;
  const split = !!target && wide;
  /** Енгізу өрісінің астындағы ескерту: тегін іздеуде жауапты ИИ жазбайды. */
  const hint = status?.week ? weekNote(status.week) : mode !== "find" ? (status?.web ? "HiSi AI қателесуі мүмкін: маңызды деректерді дереккөздегі бетпен салыстыр." : "HiSi AI тек оқулықтан жауап береді, бірақ қателесуі мүмкін: жауапты кітаптың бетімен салыстыр.")
    : !status?.ready ? "Тегін іздеу: кітаптан беттер мен үзінділер табылады. ИИ жауаптары әзірге қосылмаған."
      : !aiOn ? "Бүгінге ИИ сұрақ шегі бітті. Тегін іздеу жұмыс істей береді: кітаптан беттер мен үзінділер табылады."
        : "Тегін іздеу: кітаптан беттер мен үзінділер табылады, жауапты ИИ жазбайды.";

  const composer = spent ? (
    <div className="space-y-3">
      <p role="status" className="rounded-[22px] bg-ai-raise px-5 py-4 text-center text-[16px] leading-snug"><b className="block">{weekOver(status!.week!.max).title}</b>{weekOver(status!.week!.max).text}</p>
      <OfferCard from="ai" refId={cur ?? undefined} className="rounded-[22px] p-5 sm:p-6" />
    </div>
  ) : (
    <Composer disabled={disabled} busy={busy} onSend={(t) => void send(t)} onStop={stop} mode={mode} modes={modes} setMode={(m) => setPrefs({ mode: m })} style={prefs.style} setStyle={(s) => setPrefs({ style: s })}
      webAllowed={webAllowed} docs={docs} scope={scope} setScope={setScope} attached={attached} setAttached={setAttached} voice={prefs.voice} draft={draft} setDraft={setDraft} autoFocus={empty && wide} />
  );
  /** Кітап терезесіндегі белгілеу мәзірі: ИИ қосылмаса, тек «Сақтау». */
  const selAllow: SelAction[] = ["save", ...(aiOn ? (["explain", "summary", "ask"] as const) : []), ...(quizOn ? (["quiz"] as const) : [])];
  /** Тегін іздеу нәтижесінде сөздерді белгілеу үшін: жауаптың алдындағы сұрақ. */
  const askOf = (m: Msg, isLive = false) => (m.mode !== "find" ? undefined : isLive ? [...msgs].reverse().find((x) => x.role === "user")?.text : questionBefore(m)?.text);

  const sidebar = (
    <Sidebar tab={tab} setTab={(t) => { setTab(t); setDrawer(false); }} convs={convs} current={cur} onNew={newChat} onOpen={open} now={now}
      onRename={async (id, t) => { setConvs((l) => l.map((c) => (c.id === id ? { ...c, title: t } : c))); const r = await patchConv(id, { title: t }); if (!r.ok) toast(r.error, "bad"); }}
      onPin={async (c) => { const r = await patchConv(c.id, { pinned: !c.pinned }); if (r.ok) void loadConvs(query.trim()); else toast(r.error, "bad"); }}
      onDelete={(c) => setDelConv(c)} query={query} setQuery={setQuery} onSettings={() => { setSettings(true); setDrawer(false); }}
      onCollapse={() => (wide ? setCollapsed(true) : setDrawer(false))} nick={p.nick} />
  );

  let body;
  if (tab === "library") body = <LibraryPanel docs={docs} loading={docsLoading} admin={admin} onOpen={(d) => openPage(d.id, 1, null, true)} onAsk={(d) => { setScope([d.id]); setTab("chats"); setTimeout(() => document.getElementById("ai-input")?.focus(), 60); }} />;
  else if (tab === "saved") body = <SavedPanel openBook={openBook} openPage={(d, pg, q) => openPage(d, pg, q)} theme={theme} />;
  else if (tab === "quizzes") body = <QuizzesPanel theme={theme} openPage={(d, pg) => openPage(d, pg)} onNew={() => setBuilder({ topic: "", scope })} quizLeft={quizOn ? (status?.quizLeft ?? 0) : 0} />;
  else if (tab === "notes") body = <NotesPanel openBook={openBook} theme={theme} />;
  else if (empty) body = <Home nick={p.nick} status={status} admin={admin} composer={composer} hint={hint} find={mode === "find"} quizOn={quizOn} canAsk={modes.length > 0} onExample={(q) => (/тест/i.test(q) ? setBuilder({ topic: "", scope }) : void send(q))} />;
  else body = (
    <div className="mx-auto w-full max-w-[800px] space-y-8 px-4 pt-6 pb-4 sm:px-6">
      {opening && <div className="space-y-4" aria-label="Чат ашылуда">{[0, 1, 2].map((i) => <div key={i} className={cn("h-16 animate-pulse rounded-[18px] bg-ai-raise", i % 2 ? "w-3/4" : "ml-auto w-1/2")} />)}</div>}
      {items.map((it) => it.k === "m"
        ? <MessageView key={it.m.id} m={it.m} act={act} last={!live && it.m.id === lastAnswer} ask={askOf(it.m)} />
        : <QuizCard key={it.q.id} quiz={it.q} openBook={(d, pg) => openPage(d, pg)} onRetry={(q) => setBuilder({ topic: q.topic, scope })} onChange={(q) => { setQuizzes((l) => l.map((x) => (x.id === q.id ? q : x))); if (q.result?.xp) void pullProfile(); }} />)}
      {live && <MessageView m={live.msg} live stage={live.stage} act={act} ask={askOf(live.msg, true)} />}
      {pending && !opening && <p role="status" className="flex items-center gap-2 text-[15px] text-ai-muted"><Dots className="text-ai-accent" />Жауап жазылып жатыр…</p>}
    </div>
  );

  return (
    <div className="ai-root flex h-full overflow-hidden text-ai-ink" data-theme={theme}>
      {!collapsed && <aside className="hidden h-full w-[288px] shrink-0 border-r border-ai-line lg:block">{sidebar}</aside>}
      <Layer theme={theme}>
        <AnimatePresence>
          {drawer && !wide && (
            <div className="fixed inset-0 z-[70]">
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} className="absolute inset-0 bg-[rgb(10_8_30/0.5)]" onClick={() => setDrawer(false)} />
              <motion.div initial={{ x: "-100%" }} animate={{ x: 0 }} exit={{ x: "-100%" }} transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }} className="absolute inset-y-0 left-0 w-[86vw] max-w-[320px] text-ai-ink shadow-2xl">{sidebar}</motion.div>
            </div>
          )}
        </AnimatePresence>
        {target && !wide && <div className="text-ai-ink"><Viewer target={target} phone allow={selAllow} onClose={() => setTarget(null)} onAction={(a, x) => void onSel(a, x)} /></div>}
      </Layer>

      <div ref={splitBox} className="flex min-w-0 flex-1">
        <section className={cn("flex min-w-0 flex-col bg-ai-bg", !split && "flex-1")} style={split ? { width: `${ratio * 100}%` } : undefined}>
          <header className="flex h-14 shrink-0 items-center gap-1 px-2 sm:px-3">
            <Icon label="Мәзір" onClick={() => setDrawer(true)} className="lg:hidden"><Menu size={20} /></Icon>
            {collapsed && <Icon label="Мәзірді ашу" onClick={() => setCollapsed(false)} className="max-lg:hidden"><PanelLeftOpen size={20} /></Icon>}
            <p className="min-w-0 flex-1 truncate px-2 text-[15.5px] font-bold">{tab === "chats" ? title : "HiSi AI"}</p>
            {status && status.ready && status.limit > 0 && tab === "chats" && !empty && <span className="hidden rounded-full bg-ai-raise px-2.5 py-1 text-[12.5px] font-bold text-ai-muted tabular-nums sm:inline" title={status.week ? weekNote(status.week) : "Бүгін қалған ИИ сұраулары (сұрақ пен тест бірге)"}>{status.week ? `${status.week.left}/${status.week.max}` : `${status.left}/${status.limit}`}</span>}
            <Icon label="Жаңа чат" onClick={newChat}><SquarePen size={19} /></Icon>
            <Link href="/profile" aria-label={`Профиль: ${p.nick}`} className="ml-1 grid size-11 shrink-0 place-items-center rounded-full bg-ink text-[17px] font-bold text-white lg:hidden">{p.nick.slice(0, 1).toUpperCase()}</Link>
          </header>
          <div ref={thread} onScroll={(e) => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 160; }} className="min-h-0 flex-1 overflow-y-auto">{body}</div>
          {tab === "chats" && !empty && (
            <div className="shrink-0 px-3 pt-1 pb-3 sm:px-6">
              <div className="mx-auto w-full max-w-[800px]">
                {notice && <p role="alert" className="mb-2 flex items-start gap-2 rounded-[14px] bg-ai-bad-soft px-3.5 py-2.5 text-[14px] text-ai-bad"><span className="flex-1">{notice}</span><button type="button" onClick={() => setNotice(null)} className="font-bold underline">Жабу</button></p>}
                {composer}
                {!spent && <p className={cn("mt-1.5 text-center", status?.week ? "tabular text-[14px] font-bold" : "text-[12px] text-ai-muted")}>{hint}</p>}
              </div>
            </div>
          )}
          {tab === "chats" && empty && notice && <p role="alert" className="mx-auto mb-4 w-full max-w-[780px] rounded-[14px] bg-ai-bad-soft px-3.5 py-2.5 text-[14px] text-ai-bad">{notice}</p>}
        </section>
        {split && (
          <>
            <div role="separator" aria-orientation="vertical" aria-label="Чат пен кітаптың енін өзгерту" aria-valuemin={30} aria-valuemax={72} aria-valuenow={Math.round(ratio * 100)} tabIndex={0} onPointerDown={drag} onKeyDown={dragKey}
              className="group relative z-10 w-2 shrink-0 cursor-col-resize bg-ai-bg outline-none">
              <span className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-ai-line transition-colors group-hover:bg-ai-accent group-focus-visible:bg-ai-accent" />
              <span className="absolute top-1/2 left-1/2 h-10 w-1.5 -translate-1/2 rounded-full bg-ai-line transition-colors group-hover:bg-ai-accent group-focus-visible:bg-ai-accent" />
            </div>
            <motion.section initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }} className="min-w-0 border-l border-ai-line bg-ai-panel" style={{ width: `${(1 - ratio) * 100}%` }}>
              <Viewer target={target} allow={selAllow} onClose={() => setTarget(null)} onAction={(a, x) => void onSel(a, x)} />
            </motion.section>
          </>
        )}
      </div>

      <SettingsDialog open={settings} onClose={() => setSettings(false)} theme={theme} onWiped={() => { newChat(); setConvs([]); void loadDocs(); toast("HiSi AI деректері өшірілді"); }} />
      <QuizBuilder open={!!builder} onClose={() => setBuilder(null)} theme={theme} topic={builder?.topic ?? ""} conversationId={cur} scope={builder?.scope ?? []} webAllowed={!!status?.web} left={quizOn ? (status?.quizLeft ?? 0) : 0} week={status?.week ?? null}
        onDone={(q) => { setBuilder(null); setTab("chats"); stick.current = true; setQuizzes((l) => [...l, q]); void loadStatus(); }} />
      <Confirm open={!!delConv} onClose={() => setDelConv(null)} theme={theme} title="Чатты өшіру керек пе?" text={delConv ? `«${delConv.title}» барлық хабарымен бірге біржола өшіріледі.` : ""} yes="Өшіру"
        onYes={async () => { const c = delConv; if (!c) return; const r = await deleteConv(c.id); if (!r.ok) { toast(r.error, "bad"); return; } setConvs((l) => l.filter((x) => x.id !== c.id)); if (c.id === cur) newChat(); }} />
    </div>
  );
}
