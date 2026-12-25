"use client";
/** Бүйір мәзірдің бөлімдері: кітапхана, сақталғандар, менің тесттерім, конспектілер; баптаулар терезесі. */
import { BookOpen, Check, Copy, Eye, FileQuestion, Moon, NotebookPen, Pencil, Plus, Quote, Sun, SunMoon, Trash2 } from "lucide-react";
import { motion } from "motion/react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { clearLocalPdfs, createNote, deleteNote, getQuiz, listNotes, listQuizzes, patchNote, plainText, setPrefs, usePrefs, wipeAi } from "@/lib/ai/client";
import { DOC_STATUS_LABEL, type DocItem, LEVEL_LABEL, type Note, type QuizItem, type QuizView, type Source, STYLES, STYLE_LABEL } from "@/lib/ai/types";
import { Link } from "@/lib/nav";
import { cn } from "@/lib/utils";
import { Btn, Icon, Modal, Seg, Spinner, inputCls, when } from "./kit";
import { Markdown } from "./markdown";
import { Cite, SourceList } from "./message";
import { QuizCard } from "./quiz";

type OpenBook = (s: Extract<Source, { kind: "book" }>) => void;

export function PanelHead({ title, text, aside }: { title: string; text?: string; aside?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div><h1 className="font-display text-[clamp(26px,3.4vw,34px)] leading-tight font-black tracking-[-0.03em]">{title}</h1>{text && <p className="mt-1 max-w-[620px] text-[15.5px] text-ai-muted">{text}</p>}</div>
      {aside}
    </div>
  );
}

const Wrap = ({ children }: { children: ReactNode }) => <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }} className="@container mx-auto w-full max-w-[1040px] px-4 py-6 sm:px-8 sm:py-8">{children}</motion.div>;
// Бағандар экранға емес, панельдің өз еніне қарай: PDF қатар ашық тұрғанда да тар бағанға сыйады
const Empty = ({ icon, title, text, action }: { icon: ReactNode; title: string; text: string; action?: ReactNode }) => (
  <div className="grid place-items-center rounded-[24px] border border-dashed border-ai-line px-6 py-14 text-center">
    <span className="grid size-12 place-items-center rounded-[16px] bg-ai-accent-soft text-ai-accent-ink">{icon}</span>
    <p className="mt-4 text-[18px] font-bold">{title}</p>
    <p className="mt-1 max-w-[420px] text-[15px] text-ai-muted">{text}</p>
    {action && <div className="mt-5">{action}</div>}
  </div>
);
const Skeleton = () => <div className="grid gap-3 @xl:grid-cols-2 @3xl:grid-cols-3">{[0, 1, 2].map((i) => <div key={i} className="h-[150px] animate-pulse rounded-[20px] bg-ai-raise" />)}</div>;

/** Тек сенімді растау: өшіру алдында сұрайды. */
export function Confirm({ open, onClose, title, text, yes, onYes, theme }: { open: boolean; onClose: () => void; title: string; text: string; yes: string; onYes: () => Promise<void> | void; theme: "light" | "dark" }) {
  const [busy, setBusy] = useState(false);
  return (
    <Modal open={open} onClose={busy ? () => undefined : onClose} title={title} text={text} theme={theme}>
      <div className="flex flex-wrap justify-end gap-2">
        <Btn tone="line" onClick={onClose} disabled={busy}>Бас тарту</Btn>
        <Btn tone="bad" disabled={busy} onClick={async () => { setBusy(true); await onYes(); setBusy(false); onClose(); }}>{busy ? <Spinner /> : <Trash2 size={17} />}{yes}</Btn>
      </div>
    </Modal>
  );
}

/* ───────────── Кітапхана ───────────── */

function Cover({ d }: { d: DocItem }) {
  const [bad, setBad] = useState(false);
  return (
    <div className="relative aspect-[3/4] w-[84px] shrink-0 overflow-hidden rounded-[12px] bg-gradient-to-br from-ai-accent-soft to-ai-raise shadow-[0_8px_20px_-12px_rgb(10_8_30/0.6)]">
      {d.hasCover && !bad
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={`/api/ai/docs/${d.id}?cover`} alt="" loading="lazy" onError={() => setBad(true)} className="size-full object-cover" />
        : <span className="grid size-full place-items-center p-2 text-center font-display text-[13px] leading-tight font-black text-ai-accent-ink">{d.title.slice(0, 40)}</span>}
    </div>
  );
}

function DocCard({ d, onOpen, onAsk }: { d: DocItem; onOpen: () => void; onAsk: () => void }) {
  const ready = d.status === "ready";
  return (
    <li className="flex gap-4 rounded-[20px] border border-ai-line bg-ai-panel p-3.5 transition-[border-color,box-shadow] hover:border-ai-accent/40 hover:shadow-[0_14px_30px_-22px_rgb(10_8_30/0.55)]">
      <Cover d={d} />
      <div className="flex min-w-0 flex-1 flex-col">
        <p className="line-clamp-2 leading-snug font-bold">{d.title}</p>
        <p className="mt-0.5 text-[13.5px] text-ai-muted">{[d.grade, d.subject, d.author].filter(Boolean).join(" · ") || "Оқулық"}</p>
        <p className="mt-0.5 text-[13px] text-ai-muted tabular-nums">{d.pages} бет{d.ocrPages ? ` · ${d.ocrPages} бет OCR` : ""}{d.year ? ` · ${d.year}` : ""}</p>
        {!ready && <span className={cn("mt-1.5 inline-flex w-fit items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[12.5px] font-bold", d.status === "error" ? "bg-ai-bad-soft text-ai-bad" : "bg-ai-warn-soft text-ai-warn")}>{d.status !== "error" && <Spinner className="size-3" />}{DOC_STATUS_LABEL[d.status]}</span>}
        {d.status === "error" && d.error && <p className="mt-1 text-[12.5px] text-ai-bad">{d.error}</p>}
        <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-2.5">
          <Btn size="sm" tone="soft" onClick={onOpen} disabled={!ready}><BookOpen size={15} />Ашу</Btn>
          <Btn size="sm" tone="line" onClick={onAsk} disabled={!ready}>Осыдан сұрау</Btn>
        </div>
      </div>
    </li>
  );
}

export function LibraryPanel({ docs: lib, loading, admin, onOpen, onAsk }: { docs: DocItem[]; loading: boolean; admin: boolean; onOpen: (d: DocItem) => void; onAsk: (d: DocItem) => void }) {
  return (
    <Wrap>
      <PanelHead title="Кітапхана" text="HiSi AI жауапты осы оқулықтардан іздейді. Әр жауапта кітаптың беті көрсетіледі, басып ашуға болады." aside={admin && <Link href="/admin/hisi-ai" className="inline-flex h-11 items-center gap-2 rounded-full border border-ai-line bg-ai-panel px-4 text-[15px] font-bold hover:bg-ai-raise"><Pencil size={16} />Кітапхананы басқару</Link>} />
      {loading ? <Skeleton /> : lib.length ? (
        <ul className="grid gap-3 @xl:grid-cols-2 @3xl:grid-cols-3">{lib.map((d) => <DocCard key={d.id} d={d} onOpen={() => onOpen(d)} onAsk={() => onAsk(d)} />)}</ul>
      ) : <Empty icon={<BookOpen size={22} />} title="Кітапхана әзірге бос" text={admin ? "Оқулықтарды Басқару панелінің HiSi AI бөлімінен жүкте: PDF мәтіні танылып, іздеуге дайындалады." : "Әкімші оқулықтарды қосқан соң осында шығады."} />}
    </Wrap>
  );
}

/* ───────────── Сақталғандар ───────────── */

function NoteBody({ n, openBook, full }: { n: Note; openBook: OpenBook; full: boolean }) {
  const byN = new Map(n.sources.map((s) => [s.n, s]));
  if (!full) return <p className="line-clamp-4 text-[15px] leading-relaxed text-ai-muted">{plainText(n.body)}</p>;
  return (
    <div className="text-[15.5px] leading-[1.7]">
      <Markdown text={n.body} cite={(k, key) => <Cite key={key} n={k} src={byN.get(k)} act={{ openBook }} />} />
      {n.sources.length > 0 && <SourceList sources={n.sources} act={{ openBook }} />}
    </div>
  );
}

export function SavedPanel({ openBook, openPage, theme }: { openBook: OpenBook; openPage: (docId: string, page: number, quote: string) => void; theme: "light" | "dark" }) {
  const [items, setItems] = useState<Note[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [del, setDel] = useState<Note | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  useEffect(() => { let live = true; void listNotes().then((r) => { if (!live) return; if (r.ok) setItems(r.data.items.filter((x) => x.kind !== "note")); else setErr(r.error); }); return () => { live = false; }; }, []);
  const copy = async (n: Note) => { try { await navigator.clipboard.writeText(plainText(n.body)); setCopied(n.id); setTimeout(() => setCopied(null), 1500); } catch { /* рұқсат жоқ */ } };
  return (
    <Wrap>
      <PanelHead title="Сақталғандар" text="Сақтаған жауаптарың мен кітаптан белгілеген үзінділер." />
      {err && <p role="alert" className="mb-4 rounded-[14px] bg-ai-bad-soft px-3.5 py-2.5 text-ai-bad">{err}</p>}
      {!items ? <Skeleton /> : !items.length ? <Empty icon={<BookOpen size={22} />} title="Әзірге ештеңе сақталмаған" text="Жауаптың астындағы «Сақтау» белгісін бас не кітаптағы мәтінді белгілеп, «Сақтау» таңда." /> : (
        <ul className="space-y-3">
          {items.map((n) => (
            <li key={n.id} className="rounded-[20px] border border-ai-line bg-ai-panel p-4">
              <div className="mb-2 flex items-start gap-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-[12px] bg-ai-accent-soft text-ai-accent-ink">{n.kind === "quote" ? <Quote size={17} /> : <BookOpen size={17} />}</span>
                <div className="min-w-0 flex-1"><p className="leading-snug font-bold">{n.title}</p><p className="text-[13px] text-ai-muted">{n.kind === "quote" ? "Кітаптан үзінді" : "Жауап"} · {when(n.at)}</p></div>
                <div className="flex shrink-0 items-center">
                  <Icon size="sm" label={copied === n.id ? "Көшірілді" : "Көшіру"} onClick={() => copy(n)}>{copied === n.id ? <Check size={16} /> : <Copy size={16} />}</Icon>
                  <Icon size="sm" label="Өшіру" onClick={() => setDel(n)} className="hover:text-ai-bad"><Trash2 size={16} /></Icon>
                </div>
              </div>
              <NoteBody n={n} openBook={openBook} full={open === n.id} />
              <div className="mt-2 flex flex-wrap gap-2">
                {n.kind === "answer" && <button type="button" onClick={() => setOpen(open === n.id ? null : n.id)} className="text-[14px] font-bold text-ai-accent-ink hover:underline">{open === n.id ? "Жасыру" : "Толық оқу"}</button>}
                {n.kind === "quote" && n.docId && n.page && <button type="button" onClick={() => openPage(n.docId!, n.page!, n.body)} className="text-[14px] font-bold text-ai-accent-ink hover:underline">Кітапта ашу ↗</button>}
              </div>
            </li>
          ))}
        </ul>
      )}
      <Confirm open={!!del} onClose={() => setDel(null)} theme={theme} title="Өшіру керек пе?" text="Сақталған жазба біржола өшіріледі." yes="Өшіру" onYes={async () => { if (!del) return; const r = await deleteNote(del.id); if (r.ok) setItems((l) => l?.filter((x) => x.id !== del.id) ?? null); }} />
    </Wrap>
  );
}

/* ───────────── Менің тесттерім ───────────── */

export function QuizzesPanel({ theme, openPage, onNew, quizLeft }: { theme: "light" | "dark"; openPage: (docId: string, page: number) => void; onNew: () => void; quizLeft: number }) {
  const [items, setItems] = useState<QuizItem[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [open, setOpen] = useState<QuizView | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [v, setV] = useState(0);
  const load = () => setV((x) => x + 1);
  useEffect(() => { let live = true; void listQuizzes().then((r) => { if (!live) return; if (r.ok) setItems(r.data.items); else setErr(r.error); }); return () => { live = false; }; }, [v]);
  const show = async (id: string) => { setBusy(id); const r = await getQuiz(id); setBusy(null); if (r.ok) setOpen(r.data.quiz); else setErr(r.error); };
  return (
    <Wrap>
      <PanelHead title="Менің тесттерім" text="HiSi AI құрастырған ҰБТ форматындағы тесттер. Әр сұрақтың жауабы кітап бетімен не сілтемемен тексеріледі." aside={<Btn onClick={onNew} disabled={quizLeft <= 0}><Plus size={18} />Жаңа тест</Btn>} />
      {err && <p role="alert" className="mb-4 rounded-[14px] bg-ai-bad-soft px-3.5 py-2.5 text-ai-bad">{err}</p>}
      {!items ? <Skeleton /> : !items.length ? <Empty icon={<FileQuestion size={22} />} title="Әзірге тест жоқ" text="Кез келген тақырыпқа 5–40 сұрақтық тест құрастыр: дұрыс жауап пен түсіндірме тапсырған соң көрсетіледі." action={<Btn onClick={onNew} disabled={quizLeft <= 0}><Plus size={18} />Тест құрастыру</Btn>} /> : (
        <ul className="divide-y divide-ai-line overflow-hidden rounded-[20px] border border-ai-line bg-ai-panel">
          {items.map((q) => {
            const pct = q.score === null ? null : Math.round((q.score / q.total) * 100);
            return (
              <li key={q.id}>
                <button type="button" onClick={() => show(q.id)} className="flex w-full items-center gap-4 px-4 py-3.5 text-left transition-colors hover:bg-ai-raise">
                  <span className={cn("grid size-12 shrink-0 place-items-center rounded-[14px] text-[15px] font-black tabular-nums", pct === null ? "bg-ai-raise text-ai-muted" : pct >= 70 ? "bg-ai-ok-soft text-ai-ok" : pct >= 40 ? "bg-ai-warn-soft text-ai-warn" : "bg-ai-bad-soft text-ai-bad")}>{pct === null ? "—" : `${pct}%`}</span>
                  <span className="min-w-0 flex-1"><span className="block truncate font-bold">{q.topic}</span><span className="block text-[13.5px] text-ai-muted">{q.total} сұрақ · {LEVEL_LABEL[q.level]} · {q.score === null ? "тапсырылмаған" : `${q.score}/${q.total}`} · {when(q.at)}</span></span>
                  {busy === q.id ? <Spinner className="text-ai-accent" /> : <Eye size={18} className="text-ai-muted" aria-hidden />}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <Modal open={!!open} onClose={() => { setOpen(null); load(); }} title={open?.topic ?? ""} theme={theme} wide>
        {open && <QuizCard quiz={open} onChange={setOpen} openBook={(d, p) => { setOpen(null); openPage(d, p); }} />}
      </Modal>
    </Wrap>
  );
}

/* ───────────── Конспектілер ───────────── */

export function NotesPanel({ openBook, theme }: { openBook: OpenBook; theme: "light" | "dark" }) {
  const [items, setItems] = useState<Note[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [cur, setCur] = useState<string | null>(null);
  const [view, setView] = useState(false);
  const [saved, setSaved] = useState<"idle" | "saving" | "saved">("idle");
  const [del, setDel] = useState<Note | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => { let live = true; void listNotes("note").then((r) => { if (!live) return; if (r.ok) { setItems(r.data.items); setCur((c) => c ?? r.data.items[0]?.id ?? null); } else setErr(r.error); }); return () => { live = false; }; }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  const n = items?.find((x) => x.id === cur) ?? null;
  const edit = (x: { title?: string; body?: string }) => {
    if (!n) return;
    setItems((l) => l?.map((y) => (y.id === n.id ? { ...y, ...x, updated: Date.now() } : y)) ?? null);
    setSaved("saving");
    clearTimeout(timer.current);
    const id = n.id;
    timer.current = setTimeout(async () => { const r = await patchNote(id, { ...x, title: x.title === undefined ? undefined : x.title.trim() || "Атаусыз" }); setSaved(r.ok ? "saved" : "idle"); if (!r.ok) setErr(r.error); }, 700);
  };
  const add = async () => { const r = await createNote({ kind: "note", title: "Жаңа конспект", body: "" }); if (r.ok) { setItems((l) => [r.data.note, ...(l ?? [])]); setCur(r.data.note.id); setView(false); } else setErr(r.error); };
  return (
    <Wrap>
      <PanelHead title="Конспектілер" text="Жауаптардан жинаған жазбаларың. Өзің толықтырып, ҰБТ-ға дейін қайталап отыр." aside={<Btn onClick={add}><Plus size={18} />Жаңа конспект</Btn>} />
      {err && <p role="alert" className="mb-4 rounded-[14px] bg-ai-bad-soft px-3.5 py-2.5 text-ai-bad">{err}</p>}
      {!items ? <Skeleton /> : !items.length ? <Empty icon={<NotebookPen size={22} />} title="Әзірге конспект жоқ" text="Жауаптың астындағы «Конспектіге қосу» белгісін бас не жаңа конспектіні өзің жаз." action={<Btn onClick={add}><Plus size={18} />Жаңа конспект</Btn>} /> : (
        <div className="grid gap-4 @3xl:grid-cols-[280px_1fr]">
          <ul className="space-y-1 @3xl:max-h-[calc(100dvh-220px)] @3xl:overflow-y-auto">
            {items.map((x) => (
              <li key={x.id}><button type="button" onClick={() => { setCur(x.id); setView(false); }} aria-current={x.id === cur ? "true" : undefined} className={cn("w-full rounded-[14px] px-3.5 py-2.5 text-left transition-colors", x.id === cur ? "bg-ai-accent-soft" : "hover:bg-ai-raise")}><span className={cn("block truncate font-bold", x.id === cur && "text-ai-accent-ink")}>{x.title}</span><span className="block text-[12.5px] text-ai-muted">{when(x.updated)}</span></button></li>
            ))}
          </ul>
          {n && (
            <div className="min-w-0 rounded-[22px] border border-ai-line bg-ai-panel p-4 sm:p-5">
              <div className="mb-3 flex items-center gap-2">
                <label className="sr-only" htmlFor="note-title">Конспект атауы</label>
                <input id="note-title" value={n.title} maxLength={160} onChange={(e) => edit({ title: e.target.value })} className="min-w-0 flex-1 bg-transparent text-[20px] font-black tracking-[-0.02em] outline-none" />
                <span className="text-[12.5px] whitespace-nowrap text-ai-muted" role="status">{saved === "saving" ? "Сақталуда…" : saved === "saved" ? "Сақталды" : ""}</span>
                <Icon size="sm" label={view ? "Өңдеу" : "Қарау"} on={view} onClick={() => setView((v) => !v)}>{view ? <Pencil size={16} /> : <Eye size={16} />}</Icon>
                <Icon size="sm" label="Өшіру" onClick={() => setDel(n)} className="hover:text-ai-bad"><Trash2 size={16} /></Icon>
              </div>
              {view
                ? <NoteBody n={n} openBook={openBook} full />
                : <>
                    <label className="sr-only" htmlFor="note-body">Конспект мәтіні</label>
                    <textarea id="note-body" value={n.body} onChange={(e) => edit({ body: e.target.value.slice(0, 40_000) })} placeholder="Жаз: тақырып, даталар, тұлғалар… Markdown болады: **қалың**, - тізім, # тақырып." className={cn(inputCls, "h-auto min-h-[360px] resize-y py-3 leading-relaxed")} />
                    {n.sources.length > 0 && <SourceList sources={n.sources} act={{ openBook }} />}
                  </>}
            </div>
          )}
        </div>
      )}
      <Confirm open={!!del} onClose={() => setDel(null)} theme={theme} title="Конспектіні өшіру керек пе?" text="Конспект біржола өшіріледі." yes="Өшіру" onYes={async () => { if (!del) return; const r = await deleteNote(del.id); if (r.ok) { setItems((l) => l?.filter((x) => x.id !== del.id) ?? null); setCur(null); } }} />
    </Wrap>
  );
}

/* ───────────── Баптаулар ───────────── */

export function SettingsDialog({ open, onClose, theme, onWiped }: { open: boolean; onClose: () => void; theme: "light" | "dark"; onWiped: () => void }) {
  const p = usePrefs();
  const [ask, setAsk] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <>
      <Modal open={open && !ask} onClose={onClose} title="Баптаулар" theme={theme}>
        <div className="space-y-5">
          <div>
            <p className="mb-1.5 text-[14px] font-bold">Тақырып</p>
            <div className="flex gap-2">
              {([["light", "Жарық", Sun], ["dark", "Қараңғы", Moon], ["system", "Жүйе", SunMoon]] as const).map(([v, label, I]) => <button key={v} type="button" aria-pressed={p.theme === v} onClick={() => setPrefs({ theme: v })} className={cn("flex h-[72px] flex-1 flex-col items-center justify-center gap-1.5 rounded-[16px] border text-[14px] font-bold transition-colors", p.theme === v ? "border-ai-accent bg-ai-accent-soft text-ai-accent-ink" : "border-ai-line hover:bg-ai-raise")}><I size={20} />{label}</button>)}
            </div>
          </div>
          <div><p className="mb-1.5 text-[14px] font-bold">Жауап түрі (әдепкі)</p><Seg label="Жауап түрі" value={p.style} onChange={(v) => setPrefs({ style: v })} items={STYLES.map((v) => ({ v, label: STYLE_LABEL[v] }))} /></div>
          <div><p className="mb-1.5 text-[14px] font-bold">Дауыспен сұрау тілі</p><Seg label="Дауыс тілі" value={p.voice} onChange={(v) => setPrefs({ voice: v })} items={[{ v: "kk-KZ" as const, label: "Қазақша" }, { v: "ru-RU" as const, label: "Орысша" }]} /></div>
          <div className="rounded-[16px] bg-ai-raise p-3.5 text-[13.5px] leading-relaxed text-ai-muted">
            <p className="mb-1 font-bold text-ai-ink">Деректерің туралы</p>
            Сұрағың жауап құрастыру үшін Anthropic (Claude) сервисіне жіберіледі: атың мен телефонің жіберілмейді. Чаттар, сақталғандар мен конспектілер сенің аккаунтыңда сақталады. HiSi AI-ға файл жүктелмейді. Бұрын қосқан файлың болса, ол өшірілген жоқ: ескі жауаптың дереккөзін басып аша аласың.
          </div>
          <div className="border-t border-ai-line pt-4">
            <Btn tone="bad" onClick={() => setAsk(true)}><Trash2 size={17} />HiSi AI деректерімді өшіру</Btn>
            {err && <p role="alert" className="mt-2 text-[14px] text-ai-bad">{err}</p>}
          </div>
        </div>
      </Modal>
      <Confirm open={open && ask} onClose={() => setAsk(false)} theme={theme} title="Барлық HiSi AI деректерін өшіру керек пе?" text="Барлық чат, сақталған жауап, конспект және тест біржола өшіріледі. Платформадағы XP, ойындар мен рейтинг өзгермейді. Бұл әрекетті қайтару мүмкін емес." yes="Бәрін өшіру"
        onYes={async () => { setErr(null); const r = await wipeAi(); if (!r.ok) { setErr(r.error); return; } await clearLocalPdfs(); onWiped(); onClose(); }} />
    </>
  );
}
