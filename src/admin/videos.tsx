"use client";
/** Басқару панелі → Видеосабақтар: топтар (мұқаба, сипаттама, ЖИ белгісі) және олардың видеолары (YouTube не Kinescope сілтемесі не файл, мұқаба, тайм-кодтар). */
import { CircleCheck, Clapperboard, ExternalLink, Eye, FolderPlus, Gift, ImagePlus, Link2, ListChecks, Pencil, Sparkles, Trash2, Upload, Users, X } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { TONE } from "@/components/look";
import { Button } from "@/components/ui/button";
import { Check, Dialog, Field, Input, Select, Textarea } from "@/components/ui/form";
import { Badge, Card, Empty, Notice, Skeleton } from "@/components/ui/primitives";
import { toast } from "@/components/ui/toast";
import { KinescopePlayer } from "@/components/kinescope";
import { YouTubePlayer } from "@/components/youtube";
import { SERVER } from "@/lib/env";
import { type Task, lessonListSchema, maxScore } from "@/lib/olympiad";
import { api } from "@/lib/remote";
import { useContent } from "@/lib/store";
import { cn } from "@/lib/utils";
import { type Probe, fmtSize, imageCover, probeVideo, thumbCover, uploadVideo } from "@/lib/video-client";
import {
  type AdminCollection, type AdminVideo, MAX_LESSON_TASKS, PASS, QUIZ_XP, TONE_LABEL, VIDEO_STATUS, VIDEO_TONES, VIDEO_XP, type VideoStatus, type VideoTone, chaptersText, fmtLength, fmtTime,
  LINK_NAME, kinescopeWatch, parseChapters, parseClock, parseVideoLink, youtubeWatch,
} from "@/lib/videos";
import { BonusEditor } from "./bonus";
import { AddGame, blank } from "./game-fields";
import { Preview, TaskEditor, issueText } from "./olympiad";

/** off — Blob бар, бірақ видео файлдары оған жүктелмейді (HiSi AI кітаптарын қорғау); none — қойма жоқ. Екеуінде де YouTube не Kinescope сілтемесі ғана. */
type Storage = "blob" | "disk" | "none" | "off";
interface Data { storage: Storage; pdf: boolean; bonusMb: number; collections: AdminCollection[] }

const Head = ({ title, text, aside }: { title: string; text?: string; aside?: ReactNode }) => <div className="mb-7 flex flex-wrap items-end justify-between gap-4"><div><h1 className="t-section text-[clamp(30px,3.2vw,44px)]">{title}</h1>{text && <p className="mt-1.5 max-w-[72ch] text-muted">{text}</p>}</div>{aside}</div>;
const STATUS_TONE: Record<VideoStatus, "mist" | "soft" | "ok"> = { draft: "mist", review: "soft", published: "ok" };
const act = (body: unknown) => api<{ id?: string; storage?: "blob" | "disk"; path?: string | null }>("/admin/videos", { method: "POST", body });

interface Job { key: number; title: string; done: number; total: number; error: string | null; ok: boolean; ctrl: AbortController }

export function AdminVideos() {
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [v, setV] = useState(0);
  const [col, setCol] = useState<AdminCollection | "new" | null>(null);
  const [add, setAdd] = useState<{ col: AdminCollection; retry?: AdminVideo } | null>(null);
  const [yt, setYt] = useState<AdminCollection | null>(null);
  const [edit, setEdit] = useState<AdminVideo | null>(null);
  const [qz, setQz] = useState<AdminVideo | null>(null);
  const [bonus, setBonus] = useState<string | null>(null);
  const [del, setDel] = useState<{ kind: "c"; c: AdminCollection } | { kind: "v"; v: AdminVideo } | null>(null);
  const [jobs, setJobs] = useState<Job[]>([]);
  const reload = () => setV((x) => x + 1);
  useEffect(() => {
    if (!SERVER) return;
    let live = true;
    void api<Data>("/admin/videos").then((r) => { if (!live) return; if (r.ok) { setData(r.data); setErr(null); } else setErr(r.error); });
    return () => { live = false; };
  }, [v]);
  // Жүктеу жүріп жатқанда бетті жаппау туралы ескерту
  const working = jobs.some((j) => !j.ok && !j.error);
  useEffect(() => {
    if (!working) return;
    const stop = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", stop);
    return () => window.removeEventListener("beforeunload", stop);
  }, [working]);

  if (!SERVER) return <Empty mood="book" title="Бұл бөлім сайтта жұмыс істейді" text="Видеолар серверде сақталады. Демо нұсқада бұл бөлім жоқ." />;

  const patch = (key: number, x: Partial<Job>) => setJobs((l) => l.map((j) => (j.key === key ? { ...j, ...x } : j)));
  /** Видео файлын жүктеуге бола ма (әйтпесе тек YouTube не Kinescope сілтемесі). */
  const files = data?.storage === "blob" || data?.storage === "disk";
  /** Жаңа видео: жазба → файл → мұқаба. Қайта жүктегенде жазба бар, тек файлы жіберіледі. */
  const start = async (file: File, probe: Probe, meta: VideoMeta, colId: string, cover: string | null, retry?: AdminVideo) => {
    const key = Date.now();
    const ctrl = new AbortController();
    setJobs((l) => [...l, { key, title: meta.title, done: 0, total: file.size, error: null, ok: false, ctrl }]);
    setAdd(null);
    try {
      let id = retry?.id;
      let storage: "blob" | "disk" | undefined = retry?.storage === "blob" ? "blob" : retry?.storage === "disk" ? "disk" : undefined;
      if (!id) {
        const r = await act({ t: "video-create", data: { ...meta, collectionId: colId, duration: probe.duration, portrait: probe.portrait, mime: probe.mime, size: file.size } });
        if (!r.ok) throw new Error(r.error);
        id = r.data.id!;
        storage = r.data.storage;
        reload();
      }
      if (!storage) throw new Error("Видео қоймасы қосылмаған.");
      await uploadVideo(file, id, storage, probe.mime, (done, total) => patch(key, { done, total }), ctrl.signal);
      if (cover) { const c = await act({ t: "video-cover", id, cover }); if (!c.ok) toast(c.error, "bad"); }
      patch(key, { ok: true });
      toast(`«${meta.title}» жүктелді`);
      setTimeout(() => setJobs((l) => l.filter((j) => j.key !== key)), 4000);
    } catch (e) {
      patch(key, { error: e instanceof Error ? (e.name === "AbortError" ? "Жүктеу тоқтатылды." : e.message) : "Жүктеу сәтсіз аяқталды." });
    }
    reload();
  };
  const remove = async () => {
    const d = del;
    setDel(null);
    if (!d) return;
    const r = d.kind === "c" ? await act({ t: "collection-delete", id: d.c.id }) : await act({ t: "video-delete", id: d.v.id });
    if (r.ok) toast("Өшірілді"); else toast(r.error, "bad");
    reload();
  };

  return (
    <>
      <Head title="Видеосабақтар" text="Әр топ — бір курс. Сабақтар менеджер рұқсат берген оқушыға ғана ашық: алдыңғы видеоны соңына дейін көрсе, келесісі ашылады. Сабақтың реті — тізімдегі реті. Оқушыға тек «Жарияланған» топтағы «Жарияланған» сабақ көрінеді."
        aside={<Button onClick={() => setCol("new")} disabled={!data}><FolderPlus size={17} aria-hidden />Жаңа топ</Button>} />
      {data?.storage === "off" && <Notice className="mb-5"><b>Видео файлдарын жүктеу өшірулі.</b> Файлдар Vercel Blob-та HiSi AI кітаптарымен бірге тұрар еді: тегін тарифте 1 ГБ орын мен айына 10 ГБ трафик, асып кетсе Blob 30 күнге жабылады. Видеоларды YouTube не Kinescope сілтемесімен қос.</Notice>}
      {data?.storage === "none" && <Notice className="mb-5">Видео файлдарын сақтайтын қойма жоқ. Видеоларды YouTube не Kinescope сілтемесімен қос.</Notice>}
      {data?.storage === "disk" && <Notice className="mb-5">Видео файлдары осы компьютердің дискіне жазылады (жергілікті режим). YouTube мен Kinescope сілтемесі де жұмыс істейді.</Notice>}
      {err && <Notice tone="bad" className="mb-5">{err}</Notice>}

      {jobs.length > 0 && (
        <div className="mb-6 grid gap-2.5">
          {jobs.map((j) => {
            const pct = j.total ? Math.round((j.done / j.total) * 100) : 0;
            return (
              <Card key={j.key} className="flex flex-wrap items-center gap-4 p-4">
                <span className={cn("grid size-10 place-items-center rounded-full", j.error ? "bg-bad-soft text-bad" : j.ok ? "bg-ok-soft text-ok" : "bg-soft text-violet")}>{j.error ? <X size={19} /> : j.ok ? <CircleCheck size={19} /> : <Upload size={19} />}</span>
                <div className="min-w-[200px] flex-1">
                  <p className="font-bold">{j.title}</p>
                  <p className={cn("tabular text-[14.5px]", j.error ? "text-bad" : "text-muted")} role="status">{j.error ?? (j.ok ? "Дайын" : `Жүктелуде: ${fmtSize(j.done)} / ${fmtSize(j.total)} (${pct}%). Бетті жаппа.`)}</p>
                  {!j.error && !j.ok && <div className="mt-2 h-2 overflow-hidden rounded-full bg-white" aria-hidden><div className="h-full rounded-full bg-violet transition-[width] duration-300" style={{ width: `${pct}%` }} /></div>}
                </div>
                {!j.ok && !j.error ? <Button variant="outline" size="sm" onClick={() => j.ctrl.abort()}>Тоқтату</Button> : <Button variant="ghost" size="sm" onClick={() => setJobs((l) => l.filter((x) => x.key !== j.key))}>Жабу</Button>}
              </Card>
            );
          })}
        </div>
      )}

      {!data ? <Skeleton className="h-[320px] rounded-card" /> : !data.collections.length ? (
        <Empty mood="book" title="Әзірге топ жоқ" text="Алдымен топ жаса (мысалы, «Қазақстан тарихы видеосабақтары» не «Жасанды интеллект түсіндіретін сабақтар»), содан кейін оған видео қос (YouTube не Kinescope сілтемесімен)." action={<Button onClick={() => setCol("new")}><FolderPlus size={17} aria-hidden />Жаңа топ</Button>} />
      ) : (
        <div className="grid gap-6">
          {data.collections.map((c) => (
            <Card key={c.id} className="overflow-hidden p-0">
              <div className="flex flex-wrap items-center gap-x-5 gap-y-3 p-4 sm:p-5">
                <div className={cn("relative aspect-video w-[150px] shrink-0 overflow-hidden rounded-[14px]", TONE[c.tone])}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {c.cover ? <img src={c.cover} alt="" className="size-full object-cover" /> : <span className="grid size-full place-items-center"><Clapperboard size={26} aria-hidden /></span>}
                </div>
                <div className="min-w-[220px] flex-1">
                  <p className="flex flex-wrap items-center gap-2 text-[19px] leading-snug font-bold">{c.title}{c.ai && <Badge tone="soft"><Sparkles size={14} aria-hidden />ЖИ</Badge>}</p>
                  {c.description && <p className="mt-0.5 line-clamp-2 text-[14.5px] text-muted">{c.description}</p>}
                  <p className="tabular mt-0.5 flex flex-wrap items-center gap-x-2 text-[14px] text-muted">{c.videos.length} сабақ · {c.videos.reduce((n, v) => n + v.quiz.length, 0)} ойын · реті {c.n}<span className="inline-flex items-center gap-1"><Users size={14} aria-hidden />{c.enrolled} жазылған</span></p>
                </div>
                <Badge tone={STATUS_TONE[c.status]}>{VIDEO_STATUS[c.status]}</Badge>
                <div className="flex flex-wrap gap-1.5">
                  <Button size="sm" onClick={() => setYt(c)}><Link2 size={16} aria-hidden />Видео сілтемесі</Button>
                  {files && <Button variant="outline" size="sm" onClick={() => setAdd({ col: c })}><Upload size={16} aria-hidden />Файл жүктеу</Button>}
                  <Button variant="ghost" size="icon" aria-label={`«${c.title}» тобын өңдеу`} onClick={() => setCol(c)}><Pencil size={18} /></Button>
                  <Button variant="ghost" size="icon" aria-label={`«${c.title}» тобын өшіру`} className="hover:text-bad" onClick={() => setDel({ kind: "c", c })}><Trash2 size={18} /></Button>
                </div>
              </div>
              {c.videos.length > 0 && (
                <ul className="divide-y border-t bg-white">
                  {c.videos.map((x) => (
                    <li key={x.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 sm:px-5">
                      <div className={cn("shrink-0 overflow-hidden rounded-[10px] bg-mist", x.portrait ? "h-[60px] w-[48px]" : "h-[48px] w-[85px]")}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        {x.cover ? <img src={x.cover} alt="" loading="lazy" className="size-full object-cover" /> : <span className="grid size-full place-items-center text-muted"><Clapperboard size={18} aria-hidden /></span>}
                      </div>
                      <div className="min-w-[200px] flex-1">
                        <p className="font-bold leading-snug"><span className="tabular text-muted">{x.no}. </span>{x.title}</p>
                        <p className="tabular text-[14px] text-muted">{x.youtube ? "YouTube" : x.kinescope ? "Kinescope" : fmtSize(x.size)} · {fmtTime(x.duration)} · {x.portrait ? "тік" : "көлденең"}{x.chapters.length ? ` · ${x.chapters.length} тайм-код` : ""}</p>
                      </div>
                      {!x.hasFile && <Badge tone="bad">Файл жүктелмеген</Badge>}
                      <Badge tone={x.quiz.length ? "soft" : "line"}>{x.quiz.length ? `${x.quiz.length} ойын` : "Ойын жоқ"}</Badge>
                      {x.bonuses.length > 0 && <Badge tone="soft"><Gift size={14} aria-hidden />{x.bonuses.length} бонус</Badge>}
                      <Badge tone={STATUS_TONE[x.status]}>{VIDEO_STATUS[x.status]}</Badge>
                      <div className="flex flex-wrap gap-1">
                        <Button variant="soft" size="sm" onClick={() => setQz(x)}><ListChecks size={16} aria-hidden />Ойындар</Button>
                        <Button variant="soft" size="sm" onClick={() => setBonus(x.id)}><Gift size={16} aria-hidden />Бонус файл</Button>
                        {!x.hasFile && <Button variant="outline" size="sm" onClick={() => setAdd({ col: c, retry: x })} disabled={!files}>Қайта жүктеу</Button>}
                        {(x.youtube || x.kinescope) && <a href={x.youtube ? youtubeWatch(x.youtube) : kinescopeWatch(x.kinescope!)} target="_blank" rel="noopener noreferrer" aria-label={`«${x.title}» ${x.youtube ? "YouTube" : "Kinescope"}-та ашу`} className="grid size-11 place-items-center rounded-full text-muted transition-colors hover:bg-mist hover:text-ink"><ExternalLink size={18} /></a>}
                        <Button variant="ghost" size="icon" aria-label={`«${x.title}» өңдеу`} onClick={() => setEdit(x)}><Pencil size={18} /></Button>
                        <Button variant="ghost" size="icon" aria-label={`«${x.title}» өшіру`} className="hover:text-bad" onClick={() => setDel({ kind: "v", v: x })}><Trash2 size={18} /></Button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          ))}
        </div>
      )}

      <CollectionDialog value={col} onClose={() => setCol(null)} onSaved={() => { setCol(null); reload(); }} />
      <AddVideo target={add} onClose={() => setAdd(null)} onStart={start} />
      <AddLink col={yt} onClose={() => setYt(null)} onSaved={() => { setYt(null); reload(); }} />
      <EditVideo video={edit} collections={data?.collections ?? []} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload(); }} />
      <QuizEditor video={qz} onClose={() => setQz(null)} onSaved={reload} />
      <BonusEditor video={data?.collections.flatMap((c) => c.videos).find((v) => v.id === bonus) ?? null} ready={!!data?.pdf} maxMb={data?.bonusMb ?? 0} onClose={() => setBonus(null)} onSaved={reload} />
      <Dialog open={!!del} onOpenChange={(o) => !o && setDel(null)} title={del?.kind === "c" ? "Топты өшіру керек пе?" : "Видеоны өшіру керек пе?"}
        text={del?.kind === "c" ? (del.c.videos.length ? `«${del.c.title}» тобында ${del.c.videos.length} видео бар. Алдымен оларды өшір не басқа топқа ауыстыр.` : `«${del.c.title}» тобы өшіріледі. Бұл әрекетті қайтару мүмкін емес.`) : del ? `«${del.v.title}» ${del.v.youtube || del.v.kinescope ? `сайттан өшіріледі (${del.v.youtube ? "YouTube" : "Kinescope"}-тағы видеоның өзі өзгермейді)` : "файлымен бірге өшіріледі"}, сұрақтары, бонус файлдары мен оқушылардың осы сабақтағы барысы да өшеді (берілген XP қалады). Келесі сабақ алдыңғысына қарап ашылады. Бұл әрекетті қайтару мүмкін емес.` : ""}>
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={() => setDel(null)}>Бас тарту</Button>
          <Button variant="danger" disabled={del?.kind === "c" && del.c.videos.length > 0} onClick={() => void remove()}><Trash2 size={17} aria-hidden />Өшіру</Button>
        </div>
      </Dialog>
    </>
  );
}

/* ───────────── Топ ───────────── */

interface ColForm { title: string; description: string; info: string; tone: VideoTone; ai: boolean; certs: boolean; status: VideoStatus; n: number; cover: string | null | undefined; preview: string | null }
const EMPTY_COL: ColForm = { title: "", description: "", info: "", tone: "violet", ai: false, certs: true, status: "draft", n: 0, cover: undefined, preview: null };

function CollectionDialog({ value, onClose, onSaved }: { value: AdminCollection | "new" | null; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState<ColForm>(EMPTY_COL);
  const [seen, setSeen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const img = useRef<HTMLInputElement>(null);
  const key = value === "new" ? "new" : value?.id ?? null;
  if (key !== seen) {
    setSeen(key);
    setErr(null);
    if (value && value !== "new") setF({ title: value.title, description: value.description, info: value.info, tone: value.tone, ai: value.ai, certs: value.certs, status: value.status, n: value.n, cover: undefined, preview: value.cover });
    else setF(EMPTY_COL);
  }
  const save = async () => {
    if (f.title.trim().length < 2) { setErr("Топтың атауын жаз."); return; }
    setBusy(true);
    const data = { title: f.title.trim(), description: f.description, info: f.info, tone: f.tone, ai: f.ai, certs: f.certs, status: f.status, n: f.n, cover: f.cover };
    const r = await act({ t: "collection", id: value && value !== "new" ? value.id : null, data });
    setBusy(false);
    if (!r.ok) { setErr(r.error); return; }
    toast("Сақталды");
    onSaved();
  };
  return (
    <Dialog open={!!value} onOpenChange={(o) => !o && onClose()} title={value === "new" ? "Жаңа топ" : "Топты өңдеу"} text="Топ — курс. Оқушы алдымен топтың мұқабасын көреді, «Толығырақ» бетінде толық ақпарат, сабақтар тізімі және «Жазылу» батырмасы тұрады." wide>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Атауы" className="sm:col-span-2">{(id) => <Input id={id} value={f.title} maxLength={120} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="Мысалы: Қазақ хандығы: видеосабақтар" />}</Field>
        <Field label="Қысқа сипаттама" hint="Мұқабаның астында көрінеді. 400 таңбаға дейін." className="sm:col-span-2">{(id) => <Textarea id={id} value={f.description} maxLength={400} rows={2} onChange={(e) => setF({ ...f, description: e.target.value })} />}</Field>
        <Field label="Толық ақпарат («Толығырақ» беті)" hint="Не туралы, кімге арналған, не үйренеді. Бос жол — жаңа абзац. Қалай өтетіні (жазылу, ойындар, XP) бетте өзі көрсетіледі." className="sm:col-span-2">{(id) => <Textarea id={id} value={f.info} maxLength={6000} rows={6} onChange={(e) => setF({ ...f, info: e.target.value })} />}</Field>
        <Field label="Түсі">{(id) => <Select id={id} value={f.tone} onChange={(e) => setF({ ...f, tone: e.target.value as VideoTone })}>{VIDEO_TONES.map((t) => <option key={t} value={t}>{TONE_LABEL[t]}</option>)}</Select>}</Field>
        <Field label="Күйі">{(id) => <Select id={id} value={f.status} onChange={(e) => setF({ ...f, status: e.target.value as VideoStatus })}>{(Object.keys(VIDEO_STATUS) as VideoStatus[]).map((s) => <option key={s} value={s}>{VIDEO_STATUS[s]}</option>)}</Select>}</Field>
        <Field label="Реті (кіші сан жоғарыда)">{(id) => <Input id={id} inputMode="numeric" value={f.n} onChange={(e) => setF({ ...f, n: Math.min(999, Number(e.target.value.replace(/\D/g, "")) || 0) })} />}</Field>
        <div className="flex items-end pb-3"><Check checked={f.ai} onChange={(ai) => setF({ ...f, ai })}>Видеоларды жасанды интеллект түсіндіреді (оқушыға «ЖИ» белгісі мен ескерту көрсетіледі)</Check></div>
        <div className="rounded-[16px] bg-mist p-4 sm:col-span-2">
          <Check checked={f.certs} onChange={(certs) => setF({ ...f, certs })}>Барлық сабағын өткен оқушыға сертификат берілсін</Check>
          <p className="mt-1.5 text-[14px] leading-relaxed text-muted">Курсқа әлі сабақ қосатын болсаң, белгіні алып қой: әйтпесе оқушы қазіргі сабақтарды өткен бойда «курсты сәтті аяқтады» деген сертификат алады. Курс толғанда белгіні қайта қос, сонда барлық сабақты өткендер сертификатын аша алады.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
          <div className={cn("grid aspect-video w-[192px] place-items-center overflow-hidden rounded-[14px]", TONE[f.tone])}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {f.preview ? <img src={f.preview} alt="Мұқаба" className="size-full object-cover" /> : <Clapperboard size={26} aria-hidden />}
          </div>
          <Button variant="outline" size="sm" onClick={() => img.current?.click()}><ImagePlus size={16} aria-hidden />{f.preview ? "Мұқабаны ауыстыру" : "Мұқаба суреті"}</Button>
          {f.preview && <Button variant="ghost" size="sm" onClick={() => setF({ ...f, cover: null, preview: null })}>Алып тастау</Button>}
          <span className="max-w-[40ch] text-[14px] text-muted">Бір сурет, 16:9 (YouTube мұқабасының пішімі), толық көрсетіледі. Қойылмаса, 1-сабақтың мұқабасы алынады.</span>
          <input ref={img} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={async (e) => { const file = e.target.files?.[0]; e.target.value = ""; if (!file) return; try { const c = await imageCover(file, 1280, 720); setF((x) => ({ ...x, cover: c, preview: c })); } catch (x) { setErr(x instanceof Error ? x.message : "Сурет ашылмады."); } }} />
        </div>
      </div>
      {err && <Notice tone="bad" className="mt-5">{err}</Notice>}
      <div className="mt-6 flex flex-wrap justify-end gap-2">
        <Button variant="outline" onClick={onClose}>Бас тарту</Button>
        <Button onClick={() => void save()} disabled={busy}>{busy ? "Сақталуда…" : "Сақтау"}</Button>
      </div>
    </Dialog>
  );
}

/* ───────────── Видео ───────────── */

interface VideoMeta { title: string; description: string; goal: string; teacher: string; era: string | null; chapters: { t: number; title: string }[]; status: VideoStatus }
const EMPTY_META: VideoMeta = { title: "", description: "", goal: "", teacher: "", era: null, chapters: [], status: "draft" };
const coverSize = (portrait: boolean): [number, number] => (portrait ? [480, 600] : [640, 360]);

function MetaFields({ m, set, chapters, setChapters, duration, extra }: { m: VideoMeta; set: (m: VideoMeta) => void; chapters: string; setChapters: (s: string) => void; duration: number; extra?: ReactNode }) {
  const eras = useContent().eras;
  const bad = parseChapters(chapters, duration).bad;
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Атауы" className="sm:col-span-2">{(id) => <Input id={id} value={m.title} maxLength={160} onChange={(e) => set({ ...m, title: e.target.value })} />}</Field>
      <Field label="Сабақ мақсаты" hint="Бір сөйлем: оқушы не түсінеді. Мұқабаның жанында көрінеді." className="sm:col-span-2">{(id) => <Input id={id} value={m.goal} maxLength={300} placeholder="Мысалы: Керей мен Жәнібектің Моғолстанға неге көшкенін түсінесің" onChange={(e) => set({ ...m, goal: e.target.value })} />}</Field>
      <Field label="Сипаттама" className="sm:col-span-2">{(id) => <Textarea id={id} value={m.description} maxLength={2000} rows={3} onChange={(e) => set({ ...m, description: e.target.value })} />}</Field>
      <Field label="Мұғалімі" hint="Бос қалса, оқушыға көрсетілмейді.">{(id) => <Input id={id} value={m.teacher} maxLength={80} onChange={(e) => set({ ...m, teacher: e.target.value })} />}</Field>
      <Field label="Дәуір">{(id) => <Select id={id} value={m.era ?? ""} onChange={(e) => set({ ...m, era: e.target.value || null })}><option value="">Көрсетілмеген</option>{eras.map((e) => <option key={e.id} value={e.id}>{e.title}</option>)}</Select>}</Field>
      <Field label="Күйі">{(id) => <Select id={id} value={m.status} onChange={(e) => set({ ...m, status: e.target.value as VideoStatus })}>{(Object.keys(VIDEO_STATUS) as VideoStatus[]).map((s) => <option key={s} value={s}>{VIDEO_STATUS[s]}</option>)}</Select>}</Field>
      {extra}
      <Field label="Тайм-кодтар (міндетті емес)" hint="Әр жолға бір тарау: «0:00 Кіріспе», «1:05 Шайқас». Оқушы басып, сол жерге өтеді." error={bad.length ? `Түсінілмеген жолдар: ${bad.join(", ")}` : undefined} className="sm:col-span-2">
        {(id) => <Textarea id={id} value={chapters} rows={4} onChange={(e) => setChapters(e.target.value)} placeholder={"0:00 Кіріспе\n0:40 Себептері\n1:30 Нәтижесі"} />}
      </Field>
    </div>
  );
}

function AddVideo({ target, onClose, onStart }: { target: { col: AdminCollection; retry?: AdminVideo } | null; onClose: () => void; onStart: (f: File, p: Probe, m: VideoMeta, colId: string, cover: string | null, retry?: AdminVideo) => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [probe, setProbe] = useState<Probe | null>(null);
  const [frames, setFrames] = useState<string[]>([]);
  const [pick, setPick] = useState<number>(0);
  const [own, setOwn] = useState<string | null>(null);
  const [m, setM] = useState<VideoMeta>(EMPTY_META);
  const [chapters, setChapters] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const img = useRef<HTMLInputElement>(null);
  const retry = target?.retry;
  const reset = () => { setFile(null); setProbe(null); setFrames([]); setPick(0); setOwn(null); setM(EMPTY_META); setChapters(""); setErr(null); };
  const choose = async (f?: File) => {
    if (!f) return;
    setErr(null); setBusy(true);
    try {
      if (retry && f.size !== retry.size) throw new Error(`Бұл басқа файл: көлемі ${fmtSize(f.size)}, ал күтілгені ${fmtSize(retry.size)}. Сол видеоны таңда не бұл жазбаны өшіріп, жаңадан қос.`);
      const r = await probeVideo(f);
      setFile(f); setProbe(r.probe); setFrames(r.frames); setPick(0);
      if (!m.title && !retry) setM((x) => ({ ...x, title: f.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim().slice(0, 160) }));
    } catch (e) { setErr(e instanceof Error ? e.message : "Видео ашылмады."); }
    setBusy(false);
  };
  const go = () => {
    if (!target || !file || !probe) { setErr("Видео файлын таңда."); return; }
    if (retry) { onStart(file, probe, { ...m, title: retry.title }, target.col.id, retry.cover ? null : own ?? frames[pick] ?? null, retry); reset(); return; }
    if (m.title.trim().length < 2) { setErr("Видеоның атауын жаз."); return; }
    const p = parseChapters(chapters, probe.duration);
    if (p.bad.length) { setErr(`Тайм-кодтардағы ${p.bad.join(", ")}-жолдар түсінілмеді.`); return; }
    onStart(file, probe, { ...m, title: m.title.trim(), chapters: p.chapters }, target.col.id, own ?? frames[pick] ?? null);
    reset();
  };
  const W = probe?.portrait === false ? "w-[150px] aspect-video" : "w-[96px] aspect-[4/5]";
  return (
    <Dialog open={!!target} onOpenChange={(o) => { if (!o) { onClose(); reset(); } }} title={retry ? `Файлды қайта жүктеу: «${retry.title}»` : `Видео қосу: «${target?.col.title ?? ""}»`} text="MP4 (H.264) не WebM, 500 МБ-қа дейін. Мұқаба видеоның кадрынан алынады, қаласаң өз суретіңді қой." wide>
      <div className="space-y-5">
        <button type="button" onClick={() => input.current?.click()} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void choose(e.dataTransfer.files[0]); }} disabled={busy}
          className={cn("flex w-full flex-col items-center justify-center gap-2 rounded-card border-2 border-dashed p-7 text-center transition-colors", file ? "border-violet bg-soft" : "border-[#d5cfec] hover:bg-mist")}>
          {file ? <CircleCheck size={26} className="text-violet" /> : <Upload size={26} className="text-violet" />}
          <span className="font-bold">{busy ? "Видео тексерілуде…" : file ? file.name : "Видео файлын таңда не осында сүйреп әкел"}</span>
          <span className="tabular text-[14px] text-muted">{file && probe ? `${fmtSize(file.size)} · ${fmtTime(probe.duration)} · ${probe.width}×${probe.height}` : "500 МБ-қа дейін"}</span>
        </button>
        <input ref={input} type="file" accept="video/mp4,video/webm,.mp4,.m4v,.webm" hidden onChange={(e) => { void choose(e.target.files?.[0]); e.target.value = ""; }} />
        {frames.length > 0 && !(retry?.cover) && (
          <div>
            <p className="mb-2 font-bold">Мұқаба</p>
            <div className="flex flex-wrap items-end gap-2.5" role="radiogroup" aria-label="Мұқаба кадры">
              {frames.map((src, i) => (
                <button key={i} type="button" role="radio" aria-checked={!own && pick === i} aria-label={`${i + 1}-кадр`} onClick={() => { setOwn(null); setPick(i); }}
                  className={cn("overflow-hidden rounded-[12px] ring-offset-2 transition", W, !own && pick === i ? "ring-[3px] ring-violet" : "opacity-80 hover:opacity-100")}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={src} alt="" className="size-full object-cover" />
                </button>
              ))}
              {own && (
                <span className={cn("overflow-hidden rounded-[12px] ring-[3px] ring-violet ring-offset-2", W)}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={own} alt="Өз мұқабам" className="size-full object-cover" />
                </span>
              )}
              <Button variant="outline" size="sm" onClick={() => img.current?.click()}><ImagePlus size={16} aria-hidden />Өз суретім</Button>
              <input ref={img} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (!f || !probe) return; try { setOwn(await imageCover(f, probe.portrait ? 480 : 640, probe.portrait ? 600 : 360)); } catch (x) { setErr(x instanceof Error ? x.message : "Сурет ашылмады."); } }} />
            </div>
          </div>
        )}
        {!retry && <MetaFields m={m} set={setM} chapters={chapters} setChapters={setChapters} duration={probe?.duration ?? 36_000} />}
        {err && <Notice tone="bad">{err}</Notice>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={() => { onClose(); reset(); }}>Бас тарту</Button>
          <Button onClick={go} disabled={busy || !file}><Upload size={17} aria-hidden />Жүктеуді бастау</Button>
        </div>
      </div>
    </Dialog>
  );
}

interface LinkInfo { id: string; title: string; author: string; portrait: boolean; thumb: string | null; duration?: number; kind: "youtube" | "kinescope" }

/**
 * YouTube не Kinescope видеосын топқа қосу: сілтеме → сервер видеоны тексереді (бар ма, сайтқа қоюға бола ма), атауы мен суретін береді →
 * ойнатқыштан ұзақтығы алынады → атауы, дәуірі, тайм-кодтары, мұқабасы → сақтау. Файл жүктелмейді.
 */
function AddLink({ col, onClose, onSaved }: { col: AdminCollection | null; onClose: () => void; onSaved: () => void }) {
  const [url, setUrl] = useState("");
  const [info, setInfo] = useState<LinkInfo | null>(null);
  const [portrait, setPortrait] = useState(false);
  const [dur, setDur] = useState("");
  const [cover, setCover] = useState<string | null>(null);
  const [own, setOwn] = useState(false);
  const [m, setM] = useState<VideoMeta>(EMPTY_META);
  const [chapters, setChapters] = useState("");
  const [busy, setBusy] = useState<"check" | "save" | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const img = useRef<HTMLInputElement>(null);
  const reset = () => { setUrl(""); setInfo(null); setPortrait(false); setDur(""); setCover(null); setOwn(false); setM(EMPTY_META); setChapters(""); setErr(null); setBusy(null); };
  const close = () => { onClose(); reset(); };
  const crop = async (thumb: string | null, tall: boolean) => {
    if (!thumb) { setCover(null); return; }
    try { setCover(await thumbCover(thumb, ...coverSize(tall))); } catch { setCover(null); }
  };
  const check = async () => {
    setErr(null);
    const link = parseVideoLink(url);
    if (!link) { setErr("Сілтеме танылмады. YouTube (youtube.com/watch?v=…, youtu.be/…) не Kinescope (kinescope.io/…) видеосының сілтемесін көшіріп қой."); return; }
    setBusy("check");
    const r = await api<Omit<LinkInfo, "kind">>("/admin/videos", { method: "POST", body: { t: link.kind === "kinescope" ? "ks-info" : "yt-info", url } });
    setBusy(null);
    if (!r.ok) { setInfo(null); setErr(r.error); return; }
    setInfo({ ...r.data, kind: link.kind }); setPortrait(r.data.portrait); setDur(r.data.duration ? fmtTime(r.data.duration) : ""); setOwn(false);
    setM((x) => ({ ...x, title: x.title || r.data.title }));
    await crop(r.data.thumb, r.data.portrait);
  };
  const seconds = parseClock(dur);
  const save = async () => {
    if (!col || !info) return;
    if (m.title.trim().length < 2) { setErr("Видеоның атауын жаз."); return; }
    if (!seconds) { setErr("Видеоның ұзақтығын жаз, мысалы 12:30."); return; }
    const p = parseChapters(chapters, seconds);
    if (p.bad.length) { setErr(`Тайм-кодтардағы ${p.bad.join(", ")}-жолдар түсінілмеді (не видеоның ұзақтығынан асып тұр).`); return; }
    setBusy("save"); setErr(null);
    const r = await act({ t: info.kind === "kinescope" ? "video-kinescope" : "video-youtube", data: { ...m, title: m.title.trim(), chapters: p.chapters, collectionId: col.id, url, duration: seconds, portrait } });
    if (!r.ok) { setBusy(null); setErr(r.error); return; }
    if (cover) { const c = await act({ t: "video-cover", id: r.data.id, cover }); if (!c.ok) toast(c.error, "bad"); }
    toast(`«${m.title.trim()}» қосылды`);
    reset();
    onSaved();
  };
  return (
    <Dialog open={!!col} onOpenChange={(o) => !o && close()} title={`Видео сілтемесі: «${col?.title ?? ""}»`} wide
      text="YouTube не Kinescope-тағы видеоның сілтемесін қой. Видео сайтта сол сервистің ойнатқышымен ашылады, файл жүктелмейді. YouTube-та видео «Public» не «Unlisted» (сілтеме арқылы) болуы керек; Kinescope-та сайтқа ендіруге рұқсат болуы керек.">
      <div className="space-y-5">
        <form className="flex flex-wrap items-end gap-2.5" onSubmit={(e) => { e.preventDefault(); void check(); }}>
          <Field label="Видео сілтемесі (YouTube не Kinescope)" className="min-w-[240px] flex-1">
            {(id) => <Input id={id} value={url} inputMode="url" autoComplete="off" placeholder="https://kinescope.io/… не https://youtu.be/…" onChange={(e) => {
              const next = e.target.value;
              setUrl(next);
              if (info && parseVideoLink(next)?.id !== info.id) { setInfo(null); setCover(null); setDur(""); }
            }} />}
          </Field>
          <Button type="submit" variant={info ? "outline" : undefined} disabled={busy !== null || url.trim().length < 5}>{busy === "check" ? "Тексерілуде…" : info ? "Қайта тексеру" : "Тексеру"}</Button>
        </form>
        {info && (
          <>
            <div className="grid items-start gap-5 sm:grid-cols-2">
              <div className={cn("overflow-hidden rounded-[16px] bg-ink", portrait ? "mx-auto aspect-[9/16] w-full max-w-[220px]" : "aspect-video w-full")}>
                {info.kind === "kinescope"
                  ? <KinescopePlayer link id={info.id} title={info.title || "Kinescope видеосы"} onReady={(d) => { if (d > 0) setDur((x) => x || fmtTime(d)); }} />
                  : <YouTubePlayer id={info.id} title={info.title || "YouTube видеосы"} onReady={(d) => { if (d > 0) setDur((x) => x || fmtTime(d)); }} />}
              </div>
              <div className="space-y-3.5">
                <div>
                  <p className="font-bold leading-snug">{info.title || "Атауы жоқ видео"}</p>
                  {info.author && <p className="text-[14.5px] text-muted">{info.author}</p>}
                </div>
                <Field label="Ұзақтығы" hint={`Өзі алынады. Алынбаса, ${LINK_NAME[info.kind]}-тағы ұзақтығын жаз: 12:30 не 1:02:05.`} error={dur && !seconds ? "Уақыт түсінілмеді: 12:30 не 1:02:05 деп жаз." : undefined}>
                  {(id) => <Input id={id} value={dur} inputMode="numeric" placeholder="12:30" onChange={(e) => setDur(e.target.value)} />}
                </Field>
                <Check checked={portrait} onChange={(v) => { setPortrait(v); if (!own) void crop(info.thumb, v); }}>{info.kind === "youtube" ? "Тік видео (Shorts)" : "Тік видео"}</Check>
              </div>
            </div>
            <div>
              <p className="mb-2 font-bold">Мұқаба</p>
              <div className="flex flex-wrap items-end gap-3">
                <div className={cn("grid shrink-0 place-items-center overflow-hidden rounded-[12px] bg-mist", portrait ? "aspect-[4/5] w-[96px]" : "aspect-video w-[150px]")}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {cover ? <img src={cover} alt="Мұқаба" className="size-full object-cover" /> : <Clapperboard size={22} className="text-muted" aria-hidden />}
                </div>
                <Button variant="outline" size="sm" onClick={() => img.current?.click()}><ImagePlus size={16} aria-hidden />Өз суретім</Button>
                {own && info.thumb && <Button variant="ghost" size="sm" onClick={() => { setOwn(false); void crop(info.thumb, portrait); }}>{LINK_NAME[info.kind]} суретіне қайту</Button>}
                <span className="max-w-[38ch] text-[14px] text-muted">{own ? "Өз суретің қойылды." : info.thumb ? `${LINK_NAME[info.kind]}-тағы суреті алынды.` : `${LINK_NAME[info.kind]} суреті алынбады: өз суретіңді қой не мұқабасыз қалдыр.`}</span>
                <input ref={img} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={async (e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (!f) return;
                  try { setCover(await imageCover(f, ...coverSize(portrait))); setOwn(true); } catch (x) { setErr(x instanceof Error ? x.message : "Сурет ашылмады."); }
                }} />
              </div>
            </div>
            <MetaFields m={m} set={setM} chapters={chapters} setChapters={setChapters} duration={seconds ?? 36_000} />
          </>
        )}
        {err && <Notice tone="bad">{err}</Notice>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={close}>Бас тарту</Button>
          <Button onClick={() => void save()} disabled={!info || busy !== null}><Link2 size={17} aria-hidden />{busy === "save" ? "Сақталуда…" : "Видеоны қосу"}</Button>
        </div>
      </div>
    </Dialog>
  );
}

function EditVideo({ video, collections, onClose, onSaved }: { video: AdminVideo | null; collections: AdminCollection[]; onClose: () => void; onSaved: () => void }) {
  const [m, setM] = useState<VideoMeta>(EMPTY_META);
  const [chapters, setChapters] = useState("");
  const [colId, setColId] = useState("");
  const [n, setN] = useState(0);
  const [cover, setCover] = useState<string | null | undefined>(undefined);
  const [dur, setDur] = useState("");
  const [seen, setSeen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const img = useRef<HTMLInputElement>(null);
  if (video && video.id !== seen) {
    setSeen(video.id); setErr(null); setCover(undefined); setDur(fmtTime(video.duration));
    setM({ title: video.title, description: video.description, goal: video.goal, teacher: video.teacher, era: video.era, chapters: video.chapters, status: video.status });
    setChapters(chaptersText(video.chapters)); setColId(video.collectionId); setN(video.n);
  }
  // YouTube не Kinescope видеосының ұзақтығын әкімші түзей алады; файлдың ұзақтығы файлдан
  const link = video?.youtube ? "YouTube" : video?.kinescope ? "Kinescope" : null;
  const seconds = link ? parseClock(dur) : video?.duration ?? null;
  const save = async () => {
    if (!video) return;
    if (m.title.trim().length < 2) { setErr("Видеоның атауын жаз."); return; }
    if (!seconds) { setErr("Видеоның ұзақтығын жаз, мысалы 12:30."); return; }
    const p = parseChapters(chapters, seconds);
    if (p.bad.length) { setErr(`Тайм-кодтардағы ${p.bad.join(", ")}-жолдар түсінілмеді.`); return; }
    if (m.status === "published" && !video.hasFile) { setErr("Файлы жүктелмеген видеоны жариялау мүмкін емес: алдымен файлды қайта жүкте."); return; }
    setBusy(true);
    const r = await act({ t: "video-edit", id: video.id, data: { ...m, title: m.title.trim(), chapters: p.chapters, n, ...(link ? { duration: seconds } : {}), ...(colId !== video.collectionId ? { collectionId: colId } : {}) } });
    if (r.ok && cover !== undefined) { const c = await act({ t: "video-cover", id: video.id, cover }); if (!c.ok) { setBusy(false); setErr(c.error); return; } }
    setBusy(false);
    if (!r.ok) { setErr(r.error); return; }
    toast("Сақталды");
    onSaved();
  };
  const shown = cover === undefined ? video?.cover ?? null : cover;
  return (
    <Dialog open={!!video} onOpenChange={(o) => { if (!o) { onClose(); setSeen(null); } }} title="Видеоны өңдеу" text={video ? `${link ?? fmtSize(video.size)} · ${fmtTime(video.duration)} · ${fmtLength(video.duration)}` : undefined} wide>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-3">
          <div className={cn("grid shrink-0 place-items-center overflow-hidden rounded-[12px] bg-mist", video?.portrait === false ? "h-[72px] w-[128px]" : "h-[100px] w-[80px]")}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {shown ? <img src={shown} alt="Мұқаба" className="size-full object-cover" /> : <Clapperboard size={22} className="text-muted" aria-hidden />}
          </div>
          <Button variant="outline" size="sm" onClick={() => img.current?.click()}><ImagePlus size={16} aria-hidden />Мұқабаны ауыстыру</Button>
          {shown && <Button variant="ghost" size="sm" onClick={() => setCover(null)}>Алып тастау</Button>}
          <input ref={img} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (!f || !video) return; try { setCover(await imageCover(f, ...coverSize(video.portrait))); } catch (x) { setErr(x instanceof Error ? x.message : "Сурет ашылмады."); } }} />
          {video && link && <a href={video.youtube ? youtubeWatch(video.youtube) : kinescopeWatch(video.kinescope!)} target="_blank" rel="noopener noreferrer" className="ml-auto inline-flex items-center gap-1.5 text-[14.5px] font-bold text-violet hover:underline">{link}-та ашу<ExternalLink size={15} aria-hidden /></a>}
        </div>
        <MetaFields m={m} set={setM} chapters={chapters} setChapters={setChapters} duration={seconds ?? 36_000} extra={<>
          {link && (
            <Field label="Ұзақтығы" hint={`${link}-тағы ұзақтығы: 12:30 не 1:02:05.`} error={!seconds ? "Уақыт түсінілмеді." : undefined} className="sm:col-span-2">
              {(id) => <Input id={id} value={dur} inputMode="numeric" onChange={(e) => setDur(e.target.value)} />}
            </Field>
          )}
          <Field label="Тобы">{(id) => <Select id={id} value={colId} onChange={(e) => setColId(e.target.value)}>{collections.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</Select>}</Field>
          <Field label="Реті (кіші сан жоғарыда)">{(id) => <Input id={id} inputMode="numeric" value={n} onChange={(e) => setN(Math.min(9999, Number(e.target.value.replace(/\D/g, "")) || 0))} />}</Field>
        </>} />
        {err && <Notice tone="bad">{err}</Notice>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={() => { onClose(); setSeen(null); }}>Бас тарту</Button>
          <Button onClick={() => void save()} disabled={busy}>{busy ? "Сақталуда…" : "Сақтау"}</Button>
        </div>
      </div>
    </Dialog>
  );
}

/* ───────────── Сабақтың сұрақтары ───────────── */

/**
 * Видеодан кейінгі сұрақтар: олимпиаданың тапсырма түрлері (тест, хронология, сәйкестендіру, карта, дереккөз).
 * Оқушы видеоның 90%-ын көрген соң ашылады; өту шегі PASS%. Сұрақ жоқ сабақ видеоны көргенде аяқталады.
 */
function QuizEditor({ video, onClose, onSaved }: { video: AdminVideo | null; onClose: () => void; onSaved: () => void }) {
  const [items, setItems] = useState<{ key: number; t: Task }[]>([]);
  const [seen, setSeen] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [preview, setPreview] = useState(false);
  if (video && video.id !== seen) {
    setSeen(video.id); setItems(video.quiz.map((t, i) => ({ key: i, t }))); setDirty(false); setErr(null); setPreview(false);
  }
  const tasks = items.map((x) => x.t);
  const change = (next: typeof items) => { setItems(next); setDirty(true); };
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= items.length) return;
    const next = [...items];
    [next[i], next[j]] = [next[j], next[i]];
    change(next);
  };
  const valid = () => {
    if (tasks.length > MAX_LESSON_TASKS) { setErr(`Бір сабақта ең көбі ${MAX_LESSON_TASKS} ойын.`); return false; }
    const x = lessonListSchema.safeParse(tasks);
    if (!x.success) { setErr(issueText(x.error)); return false; }
    setErr(null);
    return true;
  };
  const save = async () => {
    if (!video || !valid()) return;
    setBusy(true);
    const r = await act({ t: "video-tasks", id: video.id, tasks });
    setBusy(false);
    if (!r.ok) { setErr(r.error); return; }
    toast("Ойындар сақталды");
    setDirty(false);
    onSaved();
  };
  const close = () => {
    if (dirty && !window.confirm("Сақталмаған өзгеріс бар. Сонда да жабу керек пе?")) return;
    onClose();
    setSeen(null);
  };
  return (
    <Dialog open={!!video} onOpenChange={(o) => !o && close()} wide title={`Ойындар: «${video?.title ?? ""}»`}
      text={`Оқушы видеоның 90%-ын көрген соң осы ойындарды ойнайды. Өту шегі ${PASS}%, қайта тапсыруға болады. XP: видео үшін ${VIDEO_XP}, ойындар үшін ${QUIZ_XP}-ға дейін (бірінші тапсыруға қарай). Бір сабаққа ${MAX_LESSON_TASKS} ойынға дейін.`}>
      {video && video.quiz.length > 0 && <Notice className="mb-4">Ойындарды өзгертсең, оқушылардың бітпеген тапсыруы басынан басталады. Өткен сабақтары мен алған XP сақталады.</Notice>}
      <div className="grid gap-4">
        {items.map((x, i) => <TaskEditor key={x.key} t={x.t} i={i} total={items.length} editable lesson onChange={(t) => change(items.map((y) => (y.key === x.key ? { ...y, t } : y)))} onMove={(d) => move(i, d)} onRemove={() => change(items.filter((y) => y.key !== x.key))} />)}
        {!tasks.length && <Notice>Ойын әлі жоқ. Төменнен түрін таңда. Ойынсыз сабақ видеоны көргенде аяқталады ({VIDEO_XP} XP).</Notice>}
      </div>
      {tasks.length < MAX_LESSON_TASKS && <AddGame onAdd={(k) => change([...items, { key: Math.max(-1, ...items.map((x) => x.key)) + 1, t: blank(k) }])} />}
      {err && <Notice tone="bad" className="mt-5">{err}</Notice>}
      <div className="mt-6 flex flex-wrap items-center justify-end gap-2">
        <span className="tabular mr-auto text-[14.5px] text-muted">{tasks.length} ойын · {maxScore(tasks)} ұпай{dirty ? " · сақталмаған өзгеріс бар" : ""}</span>
        {tasks.length > 0 && <Button variant="outline" onClick={() => { if (valid()) setPreview(true); }}><Eye size={16} aria-hidden />Оқушы көзімен</Button>}
        <Button variant="outline" onClick={close}>Жабу</Button>
        <Button onClick={() => void save()} disabled={busy || !dirty}>{busy ? "Сақталуда…" : "Сақтау"}</Button>
      </div>
      {preview && <Preview lesson tasks={tasks} onClose={() => setPreview(false)} />}
    </Dialog>
  );
}