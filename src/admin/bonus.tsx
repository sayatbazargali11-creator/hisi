"use client";
/** Басқару → Видеосабақтар → «Бонус файл»: видеоның астына шығатын PDF пен PPTX. Файл жабық қоймаға жүктеледі, түрін сервер тексереді. */
import { FileText, Presentation, Trash2, Upload } from "lucide-react";
import { type DragEvent, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, Input, Switch } from "@/components/ui/form";
import { Notice, Progress } from "@/components/ui/primitives";
import { toast } from "@/components/ui/toast";
import { api } from "@/lib/remote";
import { cn } from "@/lib/utils";
import { fmtSize, uploadBonus } from "@/lib/video-client";
import { type AdminBonus, type AdminVideo, BONUS_MIME, MAX_BONUSES } from "@/lib/videos";

const act = (body: unknown) => api("/admin/videos", { method: "POST", body });

function Row({ b, onSaved }: { b: AdminBonus; onSaved: () => void }) {
  const [title, setTitle] = useState(b.title);
  const [reward, setReward] = useState(b.reward);
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState(false);
  const save = async (x: { title: string; reward: boolean }) => {
    setBusy(true);
    const r = await act({ t: "bonus-edit", id: b.id, data: x });
    setBusy(false);
    if (!r.ok) { toast(r.error, "bad"); setTitle(b.title); setReward(b.reward); return; }
    onSaved();
  };
  const remove = async () => {
    setBusy(true);
    const r = await act({ t: "bonus-delete", id: b.id });
    setBusy(false);
    if (!r.ok) { toast(r.error, "bad"); return; }
    toast("Файл өшірілді.");
    onSaved();
  };
  return (
    <li className="rounded-[22px] bg-mist p-3 sm:p-4">
      <div className="flex items-center gap-3">
        <span title={b.kind.toUpperCase()} className={cn("grid size-11 shrink-0 place-items-center rounded-full text-white", b.kind === "pptx" ? "bg-orange" : "bg-bad")}>{b.kind === "pptx" ? <Presentation size={20} strokeWidth={2.4} aria-label="PPTX" /> : <FileText size={20} strokeWidth={2.3} aria-label="PDF" />}</span>
        <Input aria-label="Файлдың атауы" value={title} maxLength={120} disabled={busy} onChange={(e) => setTitle(e.target.value)} onBlur={() => { const t = title.trim(); if (t.length < 2) { setTitle(b.title); return; } if (t !== b.title) void save({ title: t, reward }); }} className="min-w-0 flex-1 bg-white" />
        <a href={`/api/videos/bonus/${b.id}`} target="_blank" rel="noopener" className="tabular hidden shrink-0 text-[14px] font-bold text-violet hover:underline sm:block">{b.kind.toUpperCase()} · {fmtSize(b.size)} · {b.kind === "pptx" ? "жүктеу" : "ашу"}</a>
        <Button variant="ghost" size="icon" aria-label={`«${b.title}» өшіру`} className="hover:text-bad" disabled={busy} onClick={() => setSure(true)}><Trash2 size={18} /></Button>
      </div>
      {sure ? (
        <div className="mt-3 flex flex-wrap items-center gap-2 pl-14"><span className="mr-auto text-[15px] font-bold">Файл біржола өшіріледі. Өшіреміз бе?</span><Button size="sm" variant="danger" disabled={busy} onClick={() => void remove()}>Иә, өшір</Button><Button size="sm" variant="outline" onClick={() => setSure(false)}>Жоқ</Button></div>
      ) : (
        <div className="mt-3 flex items-center gap-3 pl-14 text-[15px]"><Switch checked={reward} disabled={busy} label="Сабақты аяқтаған соң ашылсын" onChange={(v) => { setReward(v); void save({ title: title.trim() || b.title, reward: v }); }} /><span>{reward ? "Сабақты аяқтаған соң ғана ашылады" : "Сабақ ашылған бойда қолжетімді"}</span></div>
      )}
    </li>
  );
}

/** maxMb — бір файлдың шегі, «Курс және бөлімдер» баптауынан келеді. */
export function BonusEditor({ video, ready, maxMb, onClose, onSaved }: { video: AdminVideo | null; ready: boolean; maxMb: number; onClose: () => void; onSaved: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [up, setUp] = useState<{ name: string; part: number } | null>(null);
  const [over, setOver] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const n = video?.bonuses.length ?? 0;
  const full = n >= MAX_BONUSES;

  const add = async (files: File[]) => {
    if (!video || up) return;
    setErr(null);
    for (const f of files.slice(0, MAX_BONUSES - n)) {
      setUp({ name: f.name, part: 0 });
      const title = f.name.replace(/\.(pdf|pptx)$/i, "").replace(/[_]+/g, " ").trim().slice(0, 120);
      try { await uploadBonus(f, { videoId: video.id, title: title.length < 2 ? "Бонус материал" : title, reward: false }, maxMb, (part) => setUp({ name: f.name, part })); }
      catch (e) { setErr(`${f.name}: ${e instanceof Error ? e.message : "жүктелмеді"}`); break; }
    }
    setUp(null);
    onSaved();
  };
  const drop = (e: DragEvent) => { e.preventDefault(); setOver(false); if (!full && ready) void add([...e.dataTransfer.files]); };

  return (
    <Dialog wide open={!!video} onOpenChange={(o) => { if (!o && !up) { setErr(null); onClose(); } }} title="Бонус файлдар" text={video ? `«${video.title}» видеосының астында тұрады, белсенді курсы бар оқушыға ғана ашылады: конспект, кесте, карта, презентация. PDF сайттың ішінде де ашылады, PPTX-ті оқушы жүктеп алады.` : undefined}>
      {!ready && <Notice tone="bad" className="mb-4">Файл қоймасы қосылмаған, файл жүктеуге болмайды.</Notice>}
      {n > 0 && <ul className="mb-4 flex flex-col gap-2.5">{video!.bonuses.map((b) => <Row key={`${b.id}:${b.title}:${b.reward}`} b={b} onSaved={onSaved} />)}</ul>}
      <input ref={input} type="file" accept={`.pdf,.pptx,${Object.values(BONUS_MIME).join(",")}`} multiple hidden onChange={(e) => { const l = [...(e.target.files ?? [])]; e.target.value = ""; if (l.length) void add(l); }} />
      {up ? (
        <div role="status" className="rounded-[26px] bg-soft p-6"><p className="font-bold">Жүктеліп жатыр: {up.name}</p><Progress value={up.part * 100} label="Файлдың жүктелуі" className="mt-3" /></div>
      ) : full ? <Notice>Бір сабаққа ең көбі {MAX_BONUSES} файл. Жаңасын қосу үшін біреуін өшір.</Notice> : (
        <button type="button" disabled={!ready} onClick={() => input.current?.click()} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={drop}
          className={cn("flex w-full flex-col items-center gap-2 rounded-[26px] border-[3px] border-dashed px-6 py-9 text-center transition-colors disabled:opacity-50", over ? "border-violet bg-soft" : "border-line hover:border-violet hover:bg-mist")}>
          <span className="grid size-14 place-items-center rounded-full bg-violet text-white"><Upload size={24} strokeWidth={2.4} aria-hidden /></span>
          <b className="text-[18px]">{n ? "Тағы файл қосу" : "PDF не PPTX таңда, не осында сүйреп әкел"}</b>
          <span className="tabular text-[14.5px] text-muted">PDF, PPTX · бір файл {maxMb} МБ-қа дейін, бір сабаққа {MAX_BONUSES} файл</span>
        </button>
      )}
      {err && <Notice tone="bad" className="mt-4">{err}</Notice>}
      <p className="mt-4 text-[14.5px] text-muted">Файлдар HiSi AI кітаптары тұрған қоймада сақталады (тегін тарифте барлығына 1 ГБ), сондықтан файлды жеңіл етіп сақтаған дұрыс.</p>
    </Dialog>
  );
}
