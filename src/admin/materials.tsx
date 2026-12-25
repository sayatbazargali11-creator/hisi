"use client";
/** Басқару панелі → «Материалдар»: Қазақстан тарихы пәнінен оқушыларға берілетін файлдар. Файл жабық қоймаға жүктеледі, түрін сервер тексереді. */
import { ArrowDown, ArrowUp, ExternalLink, FileText, FileType2, Presentation, Trash2, Upload } from "lucide-react";
import { type DragEvent, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, Switch } from "@/components/ui/form";
import { Empty, Notice, Progress, Skeleton } from "@/components/ui/primitives";
import { toast } from "@/components/ui/toast";
import { SERVER } from "@/lib/env";
import { type AdminMaterial, MATERIAL_MIME, MAX_MATERIALS, type MaterialKind } from "@/lib/materials";
import { api } from "@/lib/remote";
import { cn } from "@/lib/utils";
import { fmtSize, uploadMaterial } from "@/lib/video-client";
import { Head, Local, useLoad } from "./kit";

interface Data { ready: boolean; maxMb: number; list: AdminMaterial[] }
const ICON: Record<MaterialKind, { icon: typeof FileText; tone: string }> = { pdf: { icon: FileText, tone: "bg-bad" }, pptx: { icon: Presentation, tone: "bg-orange" }, docx: { icon: FileType2, tone: "bg-blue" } };
const TOPICS = "material-topics";

export function AdminMaterials() {
  const { data, err, set } = useLoad<Data>("/admin/materials");
  const [busy, setBusy] = useState(false);
  const queue = useRef<Promise<boolean>>(Promise.resolve(true));
  if (!SERVER) return <Local />;
  const refresh = async () => { const r = await api<Data>("/admin/materials"); if (r.ok) set(r.data); };
  // Әрекеттер кезекпен кетеді: атауын жазып тұрып, бірден қосқышты басса, екі сақтау бірін-бірі баспайды
  const act = (body: unknown, done?: string) => {
    const run = queue.current.then(async () => {
      setBusy(true);
      const r = await api<Data>("/admin/materials", { method: "POST", body });
      setBusy(false);
      if (!r.ok) { toast(r.error, "bad"); await refresh(); return false; }
      set(r.data);
      if (done) toast(done);
      return true;
    });
    queue.current = run;
    return run;
  };
  const move = (i: number, by: number) => {
    const list = [...data!.list];
    [list[i], list[i + by]] = [list[i + by], list[i]];
    set({ ...data!, list });
    void act({ t: "order", ids: list.map((x) => x.id) });
  };
  return (
    <>
      <Head title="Материалдар" text="Қазақстан тарихы пәнінен оқушыларға беретін файлдар: конспект, кесте, карта, презентация. Атауын тіркелген оқушының бәрі көреді, файлдың өзі менеджер рұқсат берген оқушыға ғана ашылады." />
      {err ? <Notice tone="bad">{err}</Notice> : !data ? <Skeleton className="h-[420px] rounded-card" /> : (
        <div className="grid gap-6">
          <AddFiles data={data} onDone={refresh} />
          <datalist id={TOPICS}>{[...new Set(data.list.map((x) => x.topic).filter(Boolean))].map((x) => <option key={x} value={x} />)}</datalist>
          {data.list.length ? <ul className="grid gap-3">{data.list.map((m, i) => (
            <Row key={m.id} m={m} busy={busy} act={act} up={i > 0 ? () => move(i, -1) : undefined} down={i < data.list.length - 1 ? () => move(i, 1) : undefined} />
          ))}</ul> : <Empty mood="book" title="Материал әлі жоқ" text="Жоғарыдағы жерден бірінші файлды қос: оқушылардың «Материалдар» бетінде бірден шығады." />}
        </div>
      )}
    </>
  );
}

function AddFiles({ data, onDone }: { data: Data; onDone: () => Promise<void> }) {
  const input = useRef<HTMLInputElement>(null);
  const [topic, setTopic] = useState("");
  const [up, setUp] = useState<{ name: string; part: number; n: string } | null>(null);
  const [over, setOver] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const full = data.list.length >= MAX_MATERIALS;
  const off = !data.ready || full || !!up;
  const add = async (files: File[]) => {
    if (off || !files.length) return;
    setErr(null);
    let ok = 0;
    const bad: string[] = [];
    for (const [i, f] of files.entries()) {
      const n = files.length > 1 ? `${i + 1} / ${files.length} · ` : "";
      setUp({ name: f.name, part: 0, n });
      const title = f.name.replace(/\.(pdf|pptx|docx)$/i, "").replace(/_+/g, " ").trim().slice(0, 120);
      try { await uploadMaterial(f, { title: title.length < 2 ? "Материал" : title, topic }, data.maxMb, (part) => setUp({ name: f.name, part, n })); ok++; }
      catch (e) { bad.push(`${f.name}: ${e instanceof Error ? e.message : "жүктелмеді"}`); }
    }
    setUp(null);
    if (bad.length) setErr(bad.join("\n"));
    if (ok) toast(ok === 1 ? "Материал қосылды" : `${ok} материал қосылды`);
    await onDone();
  };
  const drop = (e: DragEvent) => { e.preventDefault(); setOver(false); void add([...e.dataTransfer.files]); };
  return (
    <section aria-label="Файл қосу" className="rounded-card bg-mist p-5 sm:p-7">
      {!data.ready && <Notice tone="bad" className="mb-5">Файл қоймасы қосылмаған, файл жүктеуге болмайды.</Notice>}
      <Field label="Тақырыбы" hint="Міндетті емес. Оқушы бетінде бір тақырыптың файлдары бірге тұрады. Мысалы: Қазақ хандығы." className="mb-5 max-w-[560px]">{(id) => <Input id={id} list={TOPICS} value={topic} maxLength={80} disabled={!!up} onChange={(e) => setTopic(e.target.value)} />}</Field>
      <input ref={input} type="file" accept={`.pdf,.pptx,.docx,${Object.values(MATERIAL_MIME).join(",")}`} multiple hidden onChange={(e) => { const l = [...(e.target.files ?? [])]; e.target.value = ""; void add(l); }} />
      {up ? <div role="status" className="rounded-[26px] bg-white p-6"><p className="font-bold [overflow-wrap:anywhere]">Жүктеліп жатыр: {up.n}{up.name}</p><Progress value={up.part * 100} label="Файлдың жүктелуі" className="mt-3" /></div>
        : full ? <Notice>Ең көбі {MAX_MATERIALS} материал. Жаңасын қосу үшін ескісін өшір.</Notice> : (
          <button type="button" disabled={off} onClick={() => input.current?.click()} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={drop}
            className={cn("flex w-full flex-col items-center gap-2 rounded-[26px] border-[3px] border-dashed bg-white px-6 py-9 text-center transition-colors disabled:opacity-50", over ? "border-violet" : "border-line hover:border-violet")}>
            <span className="grid size-14 place-items-center rounded-full bg-violet text-white"><Upload size={24} strokeWidth={2.4} aria-hidden /></span>
            <b className="text-[18px]">Файл таңда не осында сүйреп әкел</b>
            <span className="tabular text-[15px] text-muted">PDF, PowerPoint (PPTX), Word (DOCX) · бір файл {data.maxMb} МБ-қа дейін, бірнешеуін қатар таңдауға болады</span>
          </button>
        )}
      {err && <Notice tone="bad" className="mt-4 whitespace-pre-line">{err}</Notice>}
    </section>
  );
}

function Row({ m, busy, act, up, down }: { m: AdminMaterial; busy: boolean; act: (body: unknown, done?: string) => Promise<boolean>; up?: () => void; down?: () => void }) {
  const [title, setTitle] = useState(m.title);
  const [topic, setTopic] = useState(m.topic);
  const [sure, setSure] = useState(false);
  const { icon: Icon, tone } = ICON[m.kind];
  const now = () => ({ title: title.trim().length < 2 ? m.title : title.trim(), topic: topic.trim().replace(/\s+/g, " ") });
  const edit = async (x: { hidden?: boolean }, done: string) => { if (!(await act({ t: "edit", id: m.id, data: { title: now().title, topic: now().topic, hidden: m.hidden, ...x } }, done))) { setTitle(m.title); setTopic(m.topic); } };
  const leave = () => {
    const x = now();
    setTitle(x.title); setTopic(x.topic);
    if (x.title !== m.title || x.topic !== m.topic) void edit({}, "Сақталды");
  };
  return (
    <li className="rounded-[26px] bg-mist p-4 sm:p-5">
      <div className="grid gap-3 lg:grid-cols-[auto_minmax(0,1.5fr)_minmax(0,1fr)] lg:items-center">
        <span title={m.kind.toUpperCase()} className={cn("grid size-12 place-items-center rounded-full text-white max-lg:hidden", tone)}><Icon size={22} strokeWidth={2.3} aria-label={m.kind.toUpperCase()} /></span>
        <Input aria-label="Материалдың атауы" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} onBlur={leave} />
        <Input aria-label="Тақырыбы" placeholder="Тақырыбы" list={TOPICS} value={topic} maxLength={80} onChange={(e) => setTopic(e.target.value)} onBlur={leave} />
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 lg:pl-[60px]">
        <span className="flex items-center gap-3 text-[15.5px]"><Switch checked={!m.hidden} label={`«${m.title}» оқушыға көрінеді`} onChange={(v) => void edit({ hidden: !v }, v ? "Оқушыларға көрінеді" : "Оқушылардан жасырылды")} />{m.hidden ? "Жасырулы" : "Оқушыға көрінеді"}</span>
        <a href={m.url!} target="_blank" rel="noopener" className="tabular inline-flex min-h-11 items-center gap-1.5 text-[15.5px] font-bold text-violet hover:underline"><ExternalLink size={16} strokeWidth={2.4} aria-hidden />{m.kind.toUpperCase()} · {fmtSize(m.size)}</a>
        <span className="ml-auto flex items-center gap-1">
          <Button variant="ghost" size="icon" aria-label={`«${m.title}» жоғары жылжыту`} disabled={!up} onClick={up}><ArrowUp size={19} /></Button>
          <Button variant="ghost" size="icon" aria-label={`«${m.title}» төмен жылжыту`} disabled={!down} onClick={down}><ArrowDown size={19} /></Button>
          <Button variant="ghost" size="icon" aria-label={`«${m.title}» өшіру`} className="hover:text-bad" onClick={() => setSure(true)}><Trash2 size={18} /></Button>
        </span>
      </div>
      {sure && <div className="mt-3 flex flex-wrap items-center gap-2 rounded-[20px] bg-white p-3 pl-5"><span className="mr-auto text-[15.5px] font-bold">Файл біржола өшіріледі. Өшіреміз бе?</span><Button size="sm" variant="danger" disabled={busy} onClick={() => void act({ t: "delete", id: m.id }, "Материал өшірілді")}>Иә, өшір</Button><Button size="sm" variant="outline" onClick={() => setSure(false)}>Жоқ</Button></div>}
    </li>
  );
}
