"use client";
/** Басқару панелі → «Telegram хабарландыру»: ботқа жазған адамдарға хабар жіберу. Жіберуді сервер жүргізеді, бет барысын ғана көрсетеді. */
import { ImagePlus, Send, Trash2, Users } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, Field, Input, Select, Textarea } from "@/components/ui/form";
import { Badge, Card, Notice, Progress, Skeleton } from "@/components/ui/primitives";
import { toast } from "@/components/ui/toast";
import { SERVER } from "@/lib/env";
import { AUDIENCE, type Audience, BUTTON_TEXT, CAPTION_MAX, LABEL_MAX, MUTE_TEXT, PHOTO_MAX, type PostButton, type PostDraft, type PostRow, type PostsState, TEXT_MAX } from "@/lib/post";
import { api } from "@/lib/remote";
import { cn, fmtNum } from "@/lib/utils";
import { imageFit } from "@/lib/video-client";
import { Head, Local, stamp, useLoad } from "./kit";

const AUDIENCES = Object.keys(AUDIENCE) as Audience[];
const EMPTY: PostDraft = { text: "", photo: null, button: { kind: "none" }, audience: "all" };
const labelOf = (b: PostButton) => (b.kind === "none" ? null : b.kind === "link" ? b.label : BUTTON_TEXT[b.kind]);
const active = (p: PostRow) => p.status === "sending" || p.status === "stopping";

export function AdminPosts() {
  const { data, err, set, load } = useLoad<PostsState>("/admin/posts");
  const on = !!data?.posts.some(active);
  const idle = data?.posts.find((p) => active(p) && p.idle)?.id;
  // Жіберіліп жатқанда барысын жаңартып тұрады. Сервердегі функция үзіліп қалса, осы бет жалғастырады
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => { if (idle) void api("/admin/posts", { method: "POST", body: { t: "run", id: idle } }).then(load); else void load(); }, 2000);
    return () => clearInterval(t);
  }, [on, idle, load]);
  if (!SERVER) return <Local />;
  return (
    <>
      <Head title="Telegram хабарландыру" text="HiSi ботына жазған адамдарға жаңалық жіберу: жаңа сабақ, жеңілдік, курс туралы хабар. Әр хабардың астында бас тарту батырмасы тұрады." />
      {err && !data ? <Notice tone="bad">{err}</Notice> : !data ? <Skeleton className="h-[520px] rounded-card" /> : (
        <div className="grid gap-10">
          {data.ready ? <Compose data={data} onSent={set} /> : <Notice tone="bad">Telegram бот қосылмаған, сондықтан хабар жіберілмейді.</Notice>}
          {!!data.posts.length && <section><h2 className="t-card mb-4">Жіберілгендер</h2><ul className="grid gap-3">{data.posts.map((p) => <Sent key={p.id} p={p} onChange={set} />)}</ul></section>}
        </div>
      )}
    </>
  );
}

function Compose({ data, onSent }: { data: PostsState; onSent: (x: PostsState) => void }) {
  const [x, setX] = useState<PostDraft>(EMPTY);
  const [id, setId] = useState(() => crypto.randomUUID());
  const [busy, setBusy] = useState<"try" | "send" | null>(null);
  const [ask, setAsk] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const put = (p: Partial<PostDraft>) => { setErr(null); setX((o) => ({ ...o, ...p })); };
  const max = x.photo ? CAPTION_MAX : TEXT_MAX;
  const n = data.counts[x.audience];
  const b = x.button;
  const kinds: PostButton["kind"][] = data.sale || b.kind === "kurs" ? ["none", "kurs", "site", "link"] : ["none", "site", "link"];
  const pick = async (f?: File) => { if (f) try { put({ photo: await imageFit(f, 1280, PHOTO_MAX) }); } catch (e) { setErr((e as Error).message); } };
  const go = async (t: "try" | "send") => {
    setBusy(t); setErr(null);
    const r = await api<PostsState>("/admin/posts", { method: "POST", body: { t, id, data: x } });
    setBusy(null); setAsk(false);
    if (!r.ok) { setErr(r.error); return; }
    if (t === "try") { toast("Telegram-ыңа жіберілді"); return; }
    toast("Жіберіліп жатыр"); onSent(r.data); setX(EMPTY); setId(crypto.randomUUID());
  };
  const bad = !x.text.trim() || x.text.length > max || (b.kind === "link" && !(b.label.trim() && b.url.trim()));
  return (
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
      <Card className="grid gap-6 rounded-card p-5 sm:p-7">
        <fieldset>
          <legend className="mb-2 text-[15.5px] font-bold">Кімге</legend>
          <div className="grid gap-2.5 sm:grid-cols-3">{AUDIENCES.map((a) => (
            <label key={a} className={cn("cursor-pointer rounded-[22px] px-5 py-3.5 transition-colors has-focus-visible:outline-3 has-focus-visible:outline-violet", x.audience === a ? "bg-ink text-white" : "bg-white hover:bg-soft")}>
              <input type="radio" name="audience" className="sr-only" checked={x.audience === a} onChange={() => put({ audience: a })} />
              <span className="face tabular block text-[28px] leading-tight">{fmtNum(data.counts[a])}</span><span className="block text-[14.5px] leading-snug">{AUDIENCE[a]}</span>
            </label>
          ))}</div>
          <p className="mt-2.5 text-[14.5px] text-muted">Бас тартқандарға ({data.muted}) және ботты бұғаттағандарға ({data.blocked}) жіберілмейді.</p>
        </fieldset>
        <Field label="Мәтін" error={x.text.length > max ? `${max} таңбадан аспауы керек, қазір ${x.text.length}.` : undefined} hint={`${x.text.length} / ${max} таңба. Мәтіндегі сілтеме өзі басылады.`}>
          {(i) => <Textarea id={i} value={x.text} onChange={(e) => put({ text: e.target.value })} className="min-h-[190px]" />}
        </Field>
        <div className="flex flex-wrap items-center gap-3">
          <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" tabIndex={-1} aria-label="Сурет таңдау" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} />
          <Button variant="outline" onClick={() => file.current?.click()}><ImagePlus size={18} aria-hidden />{x.photo ? "Суретті ауыстыру" : "Сурет қосу"}</Button>
          {x.photo && <Button variant="ghost" onClick={() => put({ photo: null })}><Trash2 size={18} aria-hidden />Алып тастау</Button>}
        </div>
        <Field label="Хабардың астындағы батырма" hint={b.kind === "kurs" ? "Басқан адамға бот бірден тіркелу мен төлемді ұсынады." : !data.sale ? "«Курсты алу» батырмасы ботта сату қосылғанда шығады." : undefined}>
          {(i) => <Select id={i} value={b.kind} onChange={(e) => { const kind = e.target.value as PostButton["kind"]; put({ button: kind === "link" ? { kind, label: "", url: "https://" } : { kind } }); }}>{kinds.map((k) => <option key={k} value={k}>{k === "none" ? "Батырмасыз" : k === "link" ? "Өз сілтемем" : BUTTON_TEXT[k]}</option>)}</Select>}
        </Field>
        {b.kind === "link" && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Батырманың жазуы">{(i) => <Input id={i} value={b.label} maxLength={LABEL_MAX} onChange={(e) => put({ button: { ...b, label: e.target.value } })} />}</Field>
            <Field label="Сілтеме">{(i) => <Input id={i} type="url" inputMode="url" value={b.url} onChange={(e) => put({ button: { ...b, url: e.target.value } })} />}</Field>
          </div>
        )}
        {err && <Notice tone="bad">{err}</Notice>}
        <div>
          <div className="flex flex-wrap gap-3">
            <Button size="lg" disabled={bad || !n || !!busy} onClick={() => setAsk(true)}><Send size={19} aria-hidden />Жіберу</Button>
            <Button size="lg" variant="outline" disabled={bad || !data.linked || !!busy} onClick={() => void go("try")}>{busy === "try" ? "Кетіп жатыр…" : "Алдымен өзіме жіберу"}</Button>
          </div>
          {!data.linked && <p className="mt-3 text-[14.5px] text-muted">Өзіңе жіберіп көру үшін ботқа /manager деп жазып, нөміріңді жібер.</p>}
        </div>
      </Card>
      <Bubble x={x} />
      <Dialog open={ask} onOpenChange={setAsk} title={`${fmtNum(n)} адамға жіберейін бе?`} text={`Алушылар: ${AUDIENCE[x.audience].toLowerCase()}. Жіберілген хабарды кері қайтара алмайсың.`}>
        <div className="flex flex-wrap gap-3"><Button disabled={!!busy} onClick={() => void go("send")}>{busy === "send" ? "Жіберіліп жатыр…" : "Иә, жіберу"}</Button><Button variant="ghost" onClick={() => setAsk(false)}>Болдырмау</Button></div>
      </Dialog>
    </div>
  );
}

/** Хабардың Telegram-дағы көрінісі. */
function Bubble({ x }: { x: PostDraft }) {
  const own = labelOf(x.button);
  const key = "rounded-[12px] bg-[#6d8fa8]/75 px-3 py-2.5 text-center text-[14.5px] font-medium text-white";
  return (
    <section aria-label="Telegram-дағы көрінісі" className="rounded-card bg-[#b9d3e4] p-5 xl:sticky xl:top-8">
      <p className="mb-3 text-center text-[14px] font-medium text-[#2f4a5c]">Telegram-да осылай көрінеді</p>
      <div className="mx-auto grid max-w-[340px] gap-1.5">
        <div className="overflow-hidden rounded-[18px] rounded-bl-[6px] bg-white">
          {/* eslint-disable-next-line @next/next/no-img-element -- браузердегі data: сурет */}
          {x.photo && <img src={x.photo} alt="" className="max-h-[360px] w-full object-cover" />}
          <p className={cn("px-3.5 py-2.5 text-[15.5px] leading-snug break-words whitespace-pre-wrap", !x.text.trim() && "text-muted")}>{x.text.trim() || "Мәтін осында шығады"}</p>
        </div>
        {x.button.kind !== "none" && <div className={key}>{own?.trim() || "Батырманың жазуы"}</div>}
        <div className={key}>{MUTE_TEXT}</div>
      </div>
    </section>
  );
}

function Sent({ p, onChange }: { p: PostRow; onChange: (x: PostsState) => void }) {
  const [busy, setBusy] = useState(false);
  const on = active(p), gone = p.ok + p.gone + p.fail;
  const stop = async () => { setBusy(true); const r = await api<PostsState>("/admin/posts", { method: "POST", body: { t: "stop", id: p.id } }); setBusy(false); if (r.ok) onChange(r.data); else toast(r.error, "bad"); };
  const extra = [p.hasPhoto && "сурет", labelOf(p.button) && `«${labelOf(p.button)}» батырмасы`].filter(Boolean).join(", ");
  return (
    <li><Card className="rounded-card p-5 sm:p-6">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Badge tone={p.status === "done" ? "ok" : p.status === "stopped" ? "bad" : "soft"}>{p.status === "done" ? "Жіберілді" : p.status === "stopped" ? "Тоқтатылды" : p.status === "stopping" ? "Тоқтап жатыр" : "Жіберіліп жатыр"}</Badge>
        <span className="text-[14.5px] text-muted">{[stamp(p.at), p.by, extra].filter(Boolean).join(" · ")}</span>
        {p.status === "sending" && <Button size="sm" variant="danger" className="ml-auto" disabled={busy} onClick={() => void stop()}>Тоқтату</Button>}
      </div>
      <p className="mt-3 line-clamp-3 max-w-[80ch] break-words whitespace-pre-wrap">{p.text}</p>
      {on && <Progress value={(gone / Math.max(1, p.total)) * 100} label="Жіберілуі" className="mt-4" />}
      <p className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-[15px]"><span className="inline-flex items-center gap-1.5"><Users size={16} aria-hidden />{AUDIENCE[p.audience]}</span><b>{fmtNum(p.ok)} / {fmtNum(p.total)} адамға жетті</b>{!!p.gone && <span className="text-muted">Ботты бұғаттаған: {p.gone}</span>}{!!p.fail && <span className="text-bad">Жетпеді: {p.fail}</span>}</p>
    </Card></li>
  );
}
