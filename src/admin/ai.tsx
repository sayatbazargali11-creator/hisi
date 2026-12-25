"use client";
/** Басқару панелі → HiSi AI: кітапхана (жүктеу, мәтінді тану, индекс), баптаулар мен шектер, жиынтық аналитика. */
import { BookOpen, CircleCheck, CircleDashed, Pencil, Plus, RefreshCw, Trash2, Upload, X } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Bars } from "@/components/charts";
import { Button } from "@/components/ui/button";
import { Dialog, Field, Input, Segmented, Select, Switch, Textarea } from "@/components/ui/form";
import { Badge, Card, Empty, Notice, Skeleton } from "@/components/ui/primitives";
import { toast } from "@/components/ui/toast";
import { deleteDoc, docAct, listDocs, reindexDoc } from "@/lib/ai/client";
import type { Meta, Step } from "@/lib/ai/pdf";
import { type AiSettings, DOC_STATUS_LABEL, type DocItem, type DocStatus } from "@/lib/ai/types";
import { SERVER } from "@/lib/env";
import { api } from "@/lib/remote";
import { cn, fmtNum } from "@/lib/utils";

interface Services { claude: boolean; model: string; storage: "blob" | "disk" | "none"; embeddings: boolean; vector: boolean; web: boolean }
interface Analytics {
  days: { day: string; requests: number; users: number; cost: number; ms: number }[];
  totals: { requests: number; users: number; quizzes: number; finds: number; cost: number; avgMs: number; errors: number; searches: number; up: number; down: number };
  books: { id: string; title: string; hits: number }[];
  topics: { word: string; n: number }[];
  unanswered: { text: string; at: number }[];
  today: { cost: number; requests: number };
}
interface Info { settings: AiSettings; services: Services; library: { status: DocStatus; n: number }[]; analytics: Analytics }

const Head = ({ title, text, aside }: { title: string; text?: string; aside?: ReactNode }) => <div className="mb-7 flex flex-wrap items-end justify-between gap-4"><div><h1 className="t-section text-[clamp(30px,3.2vw,44px)]">{title}</h1>{text && <p className="mt-1.5 max-w-[72ch] text-muted">{text}</p>}</div>{aside}</div>;
const usd = (micro: number) => `$${(micro / 1_000_000).toFixed(micro >= 10_000_000 ? 0 : 2)}`;
const TONE: Record<DocStatus, "mist" | "soft" | "ok" | "bad" | "line"> = { uploading: "soft", ocr: "soft", indexing: "soft", ready: "ok", error: "bad" };
const GRADES = ["", "5-сынып", "6-сынып", "7-сынып", "8-сынып", "9-сынып", "10-сынып", "11-сынып", "ҰБТ жинағы", "ЖОО"];
const SUBJECTS = ["Қазақстан тарихы", "Дүниежүзі тарихы", "Ежелгі дүние тарихы", "Құқық негіздері"];
const EMPTY_META: Meta = { title: "", author: "", publisher: "", year: null, grade: "", subject: "Қазақстан тарихы", lang: "kk" };

export function AdminAi() {
  const [tab, setTab] = useState<"books" | "settings" | "stats">("books");
  const [days, setDays] = useState<"7" | "30" | "90">("30");
  const [info, setInfo] = useState<Info | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!SERVER) return;
    let live = true;
    void api<Info>(`/admin/ai?days=${days}`).then((r) => { if (!live) return; if (r.ok) { setInfo(r.data); setErr(null); } else setErr(r.error); });
    return () => { live = false; };
  }, [days, tick]);
  if (!SERVER) return <Empty mood="book" title="Бұл бөлім сайтта жұмыс істейді" text="HiSi AI кітапханасы мен баптаулары серверде сақталады. Демо нұсқада бұл бөлім жоқ." />;
  return (
    <>
      <Head title="HiSi AI" text="Оқулықтарды жүкте: мәтіні танылып, іздеуге дайындалады. HiSi AI жауапты осы кітаптардан береді және әр фактіге бетін көрсетеді." />
      <Segmented label="HiSi AI бөлімі" value={tab} onChange={setTab} items={[{ id: "books", label: "Кітаптар" }, { id: "settings", label: "Баптаулар" }, { id: "stats", label: "Аналитика" }]} className="mb-7 w-fit" />
      {err && <Notice tone="bad" className="mb-5">{err}</Notice>}
      {info && !info.services.claude && <Notice tone="soft" className="mb-5"><b>Claude кілті қойылмаған.</b> Оқушылар әзірге ИИ-ге сұрақ қоя алмайды, тек кітаптан тегін іздей алады. Vercel → Settings → Environment Variables бөліміне ANTHROPIC_API_KEY қосып, сайтты қайта жариялау керек. Кітапхананы қазір де толтыруға болады.</Notice>}
      {tab === "books" && <Books services={info?.services ?? null} onChanged={() => setTick((t) => t + 1)} />}
      {tab === "settings" && (info ? <Settings key={tick} info={info} onSaved={() => setTick((t) => t + 1)} /> : <Skeleton className="h-[420px] rounded-card" />)}
      {tab === "stats" && (
        <>
          <Segmented label="Кезең" value={days} onChange={setDays} items={[{ id: "7", label: "7 күн" }, { id: "30", label: "30 күн" }, { id: "90", label: "90 күн" }]} className="mb-6 w-fit" />
          {info ? <Stats a={info.analytics} /> : <Skeleton className="h-[420px] rounded-card" />}
        </>
      )}
    </>
  );
}

/* ───────────── Кітаптар ───────────── */

interface Job { key: number; name: string; step: Step | null; error: string | null; done: boolean; ctrl: AbortController }

function Books({ services, onChanged }: { services: Services | null; onChanged: () => void }) {
  const [docs, setDocs] = useState<DocItem[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [v, setV] = useState(0);
  const [adding, setAdding] = useState(false);
  const [edit, setEdit] = useState<DocItem | null>(null);
  const [del, setDel] = useState<DocItem | null>(null);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [busy, setBusy] = useState<Record<string, string>>({});
  const reload = () => setV((x) => x + 1);
  useEffect(() => {
    let live = true;
    void listDocs(true).then((r) => { if (!live) return; if (r.ok) setDocs(r.data.items.filter((d) => !d.mine)); else setErr(r.error); });
    return () => { live = false; };
  }, [v]);
  // Индекстелу не мәтін тану жүріп жатса, тізім өздігінен жаңарып тұрады
  const working = !!docs?.some((d) => d.status !== "ready" && d.status !== "error");
  useEffect(() => { if (!working) return; const t = setInterval(reload, 8000); return () => clearInterval(t); }, [working]);

  const patchJob = (key: number, x: Partial<Job>) => setJobs((l) => l.map((j) => (j.key === key ? { ...j, ...x } : j)));
  const start = async (file: File, meta: Meta, cover: string | null) => {
    const key = Date.now();
    const ctrl = new AbortController();
    setJobs((l) => [...l, { key, name: meta.title, step: null, error: null, done: false, ctrl }]);
    setAdding(false);
    try {
      const { ingest } = await import("@/lib/ai/pdf");
      const r = await ingest(file, { meta, signal: ctrl.signal, onStep: (step) => patchJob(key, { step }), onCreated: reload });
      if (cover) await docAct(r.id, { t: "cover", cover });
      patchJob(key, { done: true });
      toast(`«${meta.title}» дайын`);
      setTimeout(() => setJobs((l) => l.filter((j) => j.key !== key)), 4000);
    } catch (e) {
      patchJob(key, { error: e instanceof Error ? e.message : "Жүктеу сәтсіз аяқталды." });
    }
    reload(); onChanged();
  };
  const run = async (d: DocItem, label: string, f: () => Promise<{ ok: boolean; error?: string }>) => {
    setBusy((b) => ({ ...b, [d.id]: label }));
    const r = await f();
    setBusy((b) => { const n = { ...b }; delete n[d.id]; return n; });
    if (!r.ok) toast(r.error ?? "Қате", "bad");
    reload(); onChanged();
  };

  return (
    <>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <Button onClick={() => setAdding(true)}><Plus size={17} aria-hidden />Кітап қосу</Button>
        <p className="text-[14.5px] text-muted">PDF 300 МБ-қа дейін. Мәтіні жоқ (сканерленген) беттер браузерде OCR арқылы танылады: бұл бірнеше минут алуы мүмкін, бетті жаппа.</p>
      </div>
      {services && services.storage === "none" && <Notice tone="soft" className="mb-5">Файл қоймасы қосылмаған: PDF түпнұсқасы сақталмайды, кітап оқушыға мәтін түрінде ашылады. Түпнұсқа беттерді көрсету үшін Vercel Blob қосу керек (BLOB_READ_WRITE_TOKEN).</Notice>}
      {services && !services.embeddings && <p className="mb-5 text-[14.5px] text-muted">Іздеу: толық мәтінді іздеу қосулы. Мағыналық іздеу (VOYAGE_API_KEY және Neon-дағы pgvector) қосылмаған, ол міндетті емес.</p>}

      {jobs.length > 0 && (
        <div className="mb-6 grid gap-2.5">
          {jobs.map((j) => {
            const pct = j.step && j.step.total ? Math.round((j.step.done / j.step.total) * 100) : 0;
            return (
              <Card key={j.key} className="flex flex-wrap items-center gap-4 bg-mist p-4">
                <span className={cn("grid size-10 place-items-center rounded-full", j.error ? "bg-bad-soft text-bad" : j.done ? "bg-[#e5f8ec] text-[#0d7a3c]" : "bg-soft text-violet")}>{j.error ? <X size={19} /> : j.done ? <CircleCheck size={19} /> : <Upload size={19} />}</span>
                <div className="min-w-[200px] flex-1">
                  <p className="font-bold">{j.name}</p>
                  <p className={cn("text-[14.5px]", j.error ? "text-bad" : "text-muted")} role="status">{j.error ?? (j.done ? (j.step?.stage === "ready" && j.step.text ? j.step.text : "Дайын") : (j.step?.text ?? "Басталуда…"))}</p>
                  {!j.error && !j.done && <div className="mt-2 h-2 overflow-hidden rounded-full bg-white" aria-hidden><div className="h-full rounded-full bg-violet transition-[width] duration-300" style={{ width: `${pct}%` }} /></div>}
                </div>
                {!j.done && !j.error && <Button variant="outline" size="sm" onClick={() => j.ctrl.abort()}>Тоқтату</Button>}
                {(j.error || j.done) && <Button variant="ghost" size="sm" onClick={() => setJobs((l) => l.filter((x) => x.key !== j.key))}>Жабу</Button>}
              </Card>
            );
          })}
        </div>
      )}

      {err ? <Notice tone="bad">{err}</Notice> : !docs ? <Skeleton className="h-[300px] rounded-card" /> : !docs.length ? <Empty mood="book" title="Кітапхана бос" text="«Кітап қосу» батырмасын басып, алғашқы оқулықты жүкте." /> : (
        <div className="grid gap-2.5">
          {docs.map((d) => (
            <Card key={d.id} className={cn("flex flex-wrap items-center gap-x-5 gap-y-3 bg-mist p-4", !d.enabled && "opacity-70")}>
              <div className="h-[72px] w-[54px] shrink-0 overflow-hidden rounded-[10px] bg-soft">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {d.hasCover ? <img src={`/api/ai/docs/${d.id}?cover`} alt="" loading="lazy" className="size-full object-cover" /> : <span className="grid size-full place-items-center text-violet"><BookOpen size={20} /></span>}
              </div>
              <div className="min-w-[220px] flex-1">
                <p className="text-[17px] leading-snug font-bold">{d.title}</p>
                <p className="text-[14.5px] text-muted">{[d.grade, d.subject, d.author, d.publisher, d.year].filter(Boolean).join(" · ")}</p>
                <p className="tabular text-[14px] text-muted">{fmtNum(d.pages)} бет · {fmtNum(d.ocrPages)} бет OCR · {fmtNum(d.chunks)} үзінді{d.hasFile ? " · PDF сақталған" : " · тек мәтін"}</p>
                {d.status === "error" && d.error && <p className="mt-1 text-[14px] text-bad">{d.error}</p>}
                {d.sameText && <p className="mt-1 text-[14px] text-bad">Кітаптың өз мәтіні оқылмаған: беттерде тек қайталанатын жазу (су белгісі) бар, сондықтан HiSi AI бұл кітаптан ештеңе таба алмайды. Кітапты өшіріп, PDF-ті қайта жүкте: беттер OCR арқылы оқылады.</p>}
              </div>
              <Badge tone={TONE[d.status]}>{busy[d.id] ?? DOC_STATUS_LABEL[d.status]}</Badge>
              <label className="flex items-center gap-2 text-[14.5px] font-bold"><Switch checked={d.enabled} onChange={(on) => void run(d, on ? "Қосылуда…" : "Өшірілуде…", () => docAct(d.id, { t: "patch", enabled: on }))} label={`«${d.title}» оқушыларға көрінеді`} disabled={!!busy[d.id]} />{d.enabled ? "Қосулы" : "Өшірулі"}</label>
              <div className="flex gap-1">
                <Button variant="ghost" size="icon" aria-label={`«${d.title}» деректерін өзгерту`} onClick={() => setEdit(d)} disabled={!!busy[d.id]}><Pencil size={18} /></Button>
                <Button variant="ghost" size="icon" aria-label={`«${d.title}» қайта индекстеу`} title="Қайта индекстеу" disabled={!!busy[d.id] || d.status === "uploading" || d.status === "ocr"} onClick={() => void run(d, "Индекстелуде…", () => reindexDoc(d.id, (left, all) => setBusy((b) => ({ ...b, [d.id]: `Векторлар: ${all - left}/${all}` }))))}><RefreshCw size={18} /></Button>
                <Button variant="ghost" size="icon" aria-label={`«${d.title}» өшіру`} onClick={() => setDel(d)} disabled={!!busy[d.id]} className="hover:text-bad"><Trash2 size={18} /></Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <AddBook open={adding} onClose={() => setAdding(false)} onStart={(f, m, c) => void start(f, m, c)} />
      <EditBook doc={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload(); }} />
      <Dialog open={!!del} onOpenChange={(o) => !o && setDel(null)} title="Кітапты өшіру керек пе?" text={del ? `«${del.title}» барлық беттерімен, іздеу индексімен және PDF файлымен бірге өшіріледі. Ескі жауаптардағы сілтемелер ашылмай қалады. Бұл әрекетті қайтару мүмкін емес.` : ""}>
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={() => setDel(null)}>Бас тарту</Button>
          <Button variant="danger" onClick={() => { const d = del; setDel(null); if (d) void run(d, "Өшірілуде…", () => deleteDoc(d.id)); }}><Trash2 size={17} aria-hidden />Өшіру</Button>
        </div>
      </Dialog>
    </>
  );
}

/** Мұқаба суретін 360 пиксельге кішірейтеді (≤150 КБ JPEG). */
async function coverFrom(file: File): Promise<string> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 360 / bmp.width);
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * k);
  c.height = Math.round(bmp.height * k);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  let q = 0.8;
  let url = c.toDataURL("image/jpeg", q);
  while (url.length > 150_000 && q > 0.4) { q -= 0.1; url = c.toDataURL("image/jpeg", q); }
  if (url.length > 150_000) throw new Error("Мұқаба суреті тым үлкен.");
  return url;
}

function MetaFields({ m, set }: { m: Meta; set: (m: Meta) => void }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Атауы" className="sm:col-span-2">{(id) => <Input id={id} value={m.title} maxLength={200} onChange={(e) => set({ ...m, title: e.target.value })} placeholder="Мысалы: Қазақстан тарихы" />}</Field>
      <Field label="Авторы">{(id) => <Input id={id} value={m.author} maxLength={200} onChange={(e) => set({ ...m, author: e.target.value })} />}</Field>
      <Field label="Баспасы">{(id) => <Input id={id} value={m.publisher} maxLength={200} onChange={(e) => set({ ...m, publisher: e.target.value })} />}</Field>
      <Field label="Жылы">{(id) => <Input id={id} inputMode="numeric" value={m.year ?? ""} onChange={(e) => { const y = Number(e.target.value.replace(/\D/g, "").slice(0, 4)); set({ ...m, year: y || null }); }} placeholder="2023" />}</Field>
      <Field label="Сыныбы">{(id) => <Select id={id} value={m.grade} onChange={(e) => set({ ...m, grade: e.target.value })}>{GRADES.map((g) => <option key={g} value={g}>{g || "Көрсетілмеген"}</option>)}</Select>}</Field>
      <Field label="Пәні">{(id) => <><Input id={id} list="ai-subjects" value={m.subject} maxLength={80} onChange={(e) => set({ ...m, subject: e.target.value })} /><datalist id="ai-subjects">{SUBJECTS.map((s) => <option key={s} value={s} />)}</datalist></>}</Field>
      <Field label="Тілі">{(id) => <Select id={id} value={m.lang} onChange={(e) => set({ ...m, lang: e.target.value as Meta["lang"] })}><option value="kk">Қазақша</option><option value="ru">Орысша</option><option value="en">Ағылшынша</option></Select>}</Field>
    </div>
  );
}

function AddBook({ open, onClose, onStart }: { open: boolean; onClose: () => void; onStart: (f: File, m: Meta, cover: string | null) => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [m, setM] = useState<Meta>(EMPTY_META);
  const [cover, setCover] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const pdf = useRef<HTMLInputElement>(null);
  const img = useRef<HTMLInputElement>(null);
  const reset = () => { setFile(null); setM(EMPTY_META); setCover(null); setErr(null); };
  const pick = (f?: File) => {
    if (!f) return;
    if (f.type !== "application/pdf" && !/\.pdf$/i.test(f.name)) { setErr("Тек PDF файл."); return; }
    if (f.size > 300 * 1024 * 1024) { setErr("Файл тым үлкен (300 МБ-тан аспасын)."); return; }
    setErr(null); setFile(f);
    if (!m.title) setM({ ...m, title: f.name.replace(/\.pdf$/i, "").replace(/[_]+/g, " ").slice(0, 200) });
  };
  const go = () => {
    if (!file) { setErr("PDF файлын таңда."); return; }
    if (m.title.trim().length < 2) { setErr("Кітаптың атауын жаз."); return; }
    onStart(file, { ...m, title: m.title.trim() }, cover);
    reset();
  };
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) { onClose(); reset(); } }} title="Кітап қосу" text="Мәтіні браузерде оқылады (мәтіні жоқ беттер OCR арқылы танылады), содан кейін сервер индекстейді." wide>
      <div className="space-y-5">
        <button type="button" onClick={() => pdf.current?.click()} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); pick(e.dataTransfer.files[0]); }}
          className={cn("flex w-full flex-col items-center justify-center gap-2 rounded-card border-2 border-dashed p-7 text-center transition-colors", file ? "border-violet bg-soft" : "border-[#d5cfec] hover:bg-mist")}>
          {file ? <CircleCheck size={26} className="text-violet" /> : <Upload size={26} className="text-violet" />}
          <span className="font-bold">{file ? file.name : "PDF файлын таңда не осында сүйреп әкел"}</span>
          <span className="text-[14px] text-muted">{file ? (file.size < 1024 * 1024 ? `${Math.max(1, Math.round(file.size / 1024))} КБ` : `${(file.size / 1024 / 1024).toFixed(1).replace(".", ",")} МБ`) : "300 МБ-қа дейін"}</span>
        </button>
        <input ref={pdf} type="file" accept="application/pdf" hidden onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
        <MetaFields m={m} set={setM} />
        <div className="flex flex-wrap items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {cover && <img src={cover} alt="Мұқаба" className="h-16 rounded-[8px]" />}
          <Button variant="outline" size="sm" onClick={() => img.current?.click()}>{cover ? "Мұқабаны ауыстыру" : "Мұқаба суреті (міндетті емес)"}</Button>
          {cover && <Button variant="ghost" size="sm" onClick={() => setCover(null)}>Алып тастау</Button>}
          <span className="text-[14px] text-muted">Қойылмаса, бірінші бет мұқаба болады.</span>
          <input ref={img} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (!f) return; try { setCover(await coverFrom(f)); } catch (x) { setErr(x instanceof Error ? x.message : "Сурет ашылмады."); } }} />
        </div>
        {err && <Notice tone="bad">{err}</Notice>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={() => { onClose(); reset(); }}>Бас тарту</Button>
          <Button onClick={go}><Upload size={17} aria-hidden />Жүктеуді бастау</Button>
        </div>
      </div>
    </Dialog>
  );
}

function EditBook({ doc, onClose, onSaved }: { doc: DocItem | null; onClose: () => void; onSaved: () => void }) {
  const [m, setM] = useState<Meta>(EMPTY_META);
  const [seen, setSeen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (doc && doc.id !== seen) { setSeen(doc.id); setErr(null); setM({ title: doc.title, author: doc.author, publisher: doc.publisher, year: doc.year, grade: doc.grade, subject: doc.subject, lang: (doc.lang as Meta["lang"]) || "kk" }); }
  const save = async () => {
    if (!doc) return;
    if (m.title.trim().length < 2) { setErr("Кітаптың атауын жаз."); return; }
    setBusy(true);
    const r = await docAct(doc.id, { t: "patch", meta: { ...m, title: m.title.trim() } });
    setBusy(false);
    if (!r.ok) { setErr(r.error); return; }
    toast("Сақталды");
    onSaved();
  };
  return (
    <Dialog open={!!doc} onOpenChange={(o) => { if (!o) { onClose(); setSeen(null); } }} title="Кітап деректері" wide>
      <div className="space-y-5">
        <MetaFields m={m} set={setM} />
        {err && <Notice tone="bad">{err}</Notice>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={() => { onClose(); setSeen(null); }}>Бас тарту</Button>
          <Button onClick={save} disabled={busy}>Сақтау</Button>
        </div>
      </div>
    </Dialog>
  );
}

/* ───────────── Баптаулар ───────────── */

function Service({ on, title, text }: { on: boolean; title: string; text: string }) {
  return (
    <li className="flex gap-3">
      {on ? <CircleCheck size={20} className="mt-0.5 shrink-0 text-[#0d7a3c]" aria-label="қосулы" /> : <CircleDashed size={20} className="mt-0.5 shrink-0 text-muted" aria-label="қосылмаған" />}
      <div><p className="font-bold">{title}</p><p className="text-[14.5px] text-muted">{text}</p></div>
    </li>
  );
}

function Settings({ info, onSaved }: { info: Info; onSaved: () => void }) {
  const [s, setS] = useState<AiSettings>(info.settings);
  const [trusted, setTrusted] = useState(info.settings.trusted.join("\n"));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const sv = info.services;
  const num = (v: string, max: number) => Math.min(max, Math.max(0, Number(v.replace(",", ".")) || 0));
  const save = async () => {
    setBusy(true); setErr(null);
    const list = trusted.split(/[\s,]+/).map((x) => x.trim().toLowerCase()).filter(Boolean);
    const r = await api<{ settings: AiSettings }>("/admin/ai", { method: "POST", body: { ...s, daily: Math.round(s.daily), quizDaily: Math.round(s.quizDaily), trusted: list } });
    setBusy(false);
    if (!r.ok) { setErr(r.error); return; }
    toast("Баптаулар сақталды");
    onSaved();
  };
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
      <Card className="space-y-6 bg-mist p-5 sm:p-6">
        <div className="space-y-4">
          <label className="flex items-center justify-between gap-4"><span><b className="block">Кітаптан іздеу</b><span className="text-[14.5px] text-muted">Жауап жүктелген оқулықтардан ізделеді.</span></span><Switch checked={s.books} onChange={(v) => setS({ ...s, books: v })} label="Кітаптан іздеу" /></label>
          {sv.web ? (
            <>
              <label className="flex items-center justify-between gap-4"><span><b className="block">Интернеттен іздеу</b><span className="text-[14.5px] text-muted">«Интернеттен» және «Автоматты» режимдері. Әр іздеу ақылы (шамамен $0,01).</span></span><Switch checked={s.web} onChange={(v) => setS({ ...s, web: v })} label="Интернеттен іздеу" /></label>
              <label className="flex items-center justify-between gap-4"><span><b className="block">Тек сенімді сайттар</b><span className="text-[14.5px] text-muted">Қосулы болса, интернеттен тек төмендегі тізімдегі сайттардан ізделеді.</span></span><Switch checked={s.onlyTrusted} onChange={(v) => setS({ ...s, onlyTrusted: v })} label="Тек сенімді сайттар" disabled={!s.web} /></label>
            </>
          ) : (
            <Notice tone="soft">HiSi AI тек кітаптан жауап береді: интернеттен іздеу серверде өшірулі. 18+ және тарихқа қатысы жоқ сұрақтарға жауап берілмейді.</Notice>
          )}
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Күндік техникалық шек" hint="Бір оқушының бір күндегі шегі. Апталық шегі «Курс және бөлімдер» бетінде">{(id) => <Input id={id} inputMode="numeric" value={s.daily} onChange={(e) => setS({ ...s, daily: num(e.target.value, 500) })} />}</Field>
          <Field label="Оның ішінде тест" hint="Бір оқушыға күніне ең көбі">{(id) => <Input id={id} inputMode="numeric" value={s.quizDaily} onChange={(e) => setS({ ...s, quizDaily: num(e.target.value, 100) })} />}</Field>
          <Field label="Күндік шығын шегі, $" hint="Барлық оқушыға ортақ. Асса, ертеңге дейін тоқтайды">{(id) => <Input id={id} inputMode="decimal" value={s.budget} onChange={(e) => setS({ ...s, budget: num(e.target.value, 10_000) })} />}</Field>
        </div>
        {sv.web && <Field label="Сенімді сайттар" hint="Әр жолға бір домен (мысалы e-history.kz). Бұл сайттардың дереккөздері «сенімді» деп белгіленеді.">{(id) => <Textarea id={id} value={trusted} onChange={(e) => setTrusted(e.target.value)} rows={8} className="font-mono text-[15px]" />}</Field>}
        {err && <Notice tone="bad">{err}</Notice>}
        <Button onClick={save} disabled={busy}>Сақтау</Button>
      </Card>
      <Card className="h-fit bg-mist p-5 sm:p-6">
        <p className="mb-4 text-[18px] font-bold">Қосылған қызметтер</p>
        <ul className="space-y-4">
          <Service on={sv.claude} title="Claude (жауап беру)" text={sv.claude ? `Модель: ${sv.model}. Сервер жағындағы қосалқы модельге ауысу (fallback) қосулы.` : "ANTHROPIC_API_KEY қойылмаған. Онсыз оқушы сұрақ қоя алмайды."} />
          <Service on={sv.storage !== "none"} title="PDF қоймасы" text={sv.storage === "blob" ? "Vercel Blob: түпнұсқа беттер көрсетіледі." : sv.storage === "disk" ? "Сервердің дискі (тек жергілікті іске қосуда)." : "Қосылмаған: кітаптар мәтін түрінде ашылады. BLOB_READ_WRITE_TOKEN керек."} />
          <Service on={sv.embeddings && sv.vector} title="Мағыналық іздеу (міндетті емес)" text={sv.embeddings && sv.vector ? "Voyage векторлары мен pgvector қосулы." : !sv.embeddings ? "VOYAGE_API_KEY қойылмаған. Толық мәтінді іздеу жұмыс істеп тұр." : "Neon-да pgvector кестесі жоқ."} />
        </ul>
        <p className="mt-5 text-[14px] text-muted">Кілттер тек серверде (Vercel → Settings → Environment Variables) сақталады, браузерге берілмейді.</p>
      </Card>
    </div>
  );
}

/* ───────────── Аналитика ───────────── */

function Tile({ label, value, note }: { label: string; value: string; note?: string }) {
  return <Card className="bg-mist p-4"><p className="text-[14px] text-muted">{label}</p><p className="tabular mt-1 text-[26px] leading-tight font-black">{value}</p>{note && <p className="text-[13px] text-muted">{note}</p>}</Card>;
}

function Stats({ a }: { a: Analytics }) {
  const t = a.totals;
  if (!t.requests && !t.quizzes && !t.finds) return <Empty mood="book" title="Әзірге дерек жоқ" text="Оқушылар HiSi AI-ға сұрақ қоя бастаған соң мұнда сандар шығады." />;
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile label="ИИ сұрақтары" value={fmtNum(t.requests)} note={`бүгін ${fmtNum(a.today.requests)} · қате ${fmtNum(t.errors)}`} />
        <Tile label="Тегін іздеу" value={fmtNum(t.finds)} note="ИИ-сіз, шығыны 0" />
        <Tile label="Оқушылар" value={fmtNum(t.users)} />
        <Tile label="Тесттер" value={fmtNum(t.quizzes)} />
        <Tile label="Шығын" value={usd(t.cost)} note={`бүгін ${usd(a.today.cost)}`} />
        <Tile label="Жауап уақыты" value={`${(t.avgMs / 1000).toFixed(1).replace(".", ",")} с`} note="ИИ жауабы, орташа" />
        <Tile label="Интернеттен іздеу" value={fmtNum(t.searches)} />
        <Tile label="Баға" value={`${fmtNum(t.up)} / ${fmtNum(t.down)}`} note="пайдалы / пайдасыз" />
      </div>
      {a.days.length > 1 && <Card className="bg-mist p-5"><p className="mb-3 font-bold">Күн сайынғы сұрақтар</p><Bars data={a.days.map((d) => ({ x: d.day.slice(5).replace("-", "."), y: d.requests, full: d.day }))} unit="сұрақ" head={["Күн", "Сұрақ"]} /></Card>}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="bg-mist p-5">
          <p className="mb-3 font-bold">Жиі сілтеме берілген кітаптар</p>
          {a.books.length ? <ol className="space-y-2">{a.books.map((b, i) => <li key={b.id} className="flex gap-3"><span className="tabular w-6 text-muted">{i + 1}.</span><span className="flex-1">{b.title}</span><span className="tabular font-bold">{fmtNum(b.hits)}</span></li>)}</ol> : <p className="text-muted">Әзірге жоқ.</p>}
        </Card>
        <Card className="bg-mist p-5">
          <p className="mb-3 font-bold">Жиі сұралатын сөздер</p>
          {a.topics.length ? <div className="flex flex-wrap gap-2">{a.topics.map((x) => <span key={x.word} className="rounded-full bg-white px-3 py-1 text-[14.5px]">{x.word} <b className="tabular text-violet">{x.n}</b></span>)}</div> : <p className="text-muted">Әзірге жоқ.</p>}
        </Card>
      </div>
      <Card className="bg-mist p-5">
        <p className="font-bold">Жауапсыз қалған сұрақтар</p>
        <p className="mb-3 text-[14.5px] text-muted">Кітаптан табылмаған не қатемен аяқталған сұрақтар (оқушының аты көрсетілмейді). Кітапханаға қандай оқулық қосу керегін осыдан көруге болады.</p>
        {a.unanswered.length ? <ul className="divide-y divide-line">{a.unanswered.map((u, i) => <li key={i} className="py-2 text-[15px]">{u.text}</li>)}</ul> : <p className="text-muted">Жоқ.</p>}
      </Card>
    </div>
  );
}
