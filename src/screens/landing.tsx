"use client";
/**
 * Ашық бет, «Алты түс» көрінісі: күлгін сахна, жыртылған қағаз жиектер, түсті жолақтар мен тақталар.
 * Сабақ тізімі серверден келеді (жарияланған сабақтар ғана), жалған сабақ пен үлгі статистика көрсетілмейді.
 */
import { ArrowRight, Award, BookOpenCheck, CalendarClock, FileText, Menu, ShieldCheck, Target } from "lucide-react";
import { motion } from "motion/react";
import { type CSSProperties, Fragment, type ReactNode, useEffect, useState } from "react";
import { AiDemo } from "@/components/ai-landing";
import { AiMark } from "@/components/ai-mark";
import { BuyTicket } from "@/components/buy-ticket";
import { Eagle, type Mood } from "@/components/eagle";
import { ModeIcon, Orb, TONE, type Tone, modeLook } from "@/components/look";
import { Logo } from "@/components/logo";
import { Online } from "@/components/online";
import { Button, ButtonLink } from "@/components/ui/button";
import { Accordion, Dialog } from "@/components/ui/form";
import { Poster, posterTone } from "@/lessons/cards";
import type { Buy } from "@/lib/course";
import { SERVER } from "@/lib/env";
import { Link } from "@/lib/nav";
import { loginHref, signUpHref } from "@/lib/next";
import { api, useRemoteStatus } from "@/lib/remote";
import { PRACTICE } from "@/lib/games";
import { useContent } from "@/lib/store";
import { cn } from "@/lib/utils";
import { lessonHref, numbered, type PublicLesson, type PublicTopic } from "@/lib/videos";

const ALL_LINKS = [["lessons", "Сабақтар"], ["games", "Ойындар"], ["ai", "HiSi AI"], ["ubt", "Диагностика"], ["faq", "Сұрақтар"]] as const;
/** Сабақ тізімі серверлік нұсқада ғана бар. HiSi AI бөлімі жабық болса, лендингте де көрінбейді (lib/sections). */
const linksOf = (ai: boolean) => ALL_LINKS.filter(([id]) => (id === "ai" ? ai : SERVER || id !== "lessons"));
const jump = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth", block: "start" });

/** Кірген оқушыға сабақ бірден ашылады, қонақ алдымен тіркеліп, сол сабаққа қайтады. */
const hrefOf = (l: PublicLesson, signed: boolean) => (signed ? lessonHref(l.collectionId, l) : loginHref(lessonHref(l.collectionId, l)));
function Header({ signed, ai }: { signed: boolean; ai: boolean }) {
  const [open, setOpen] = useState(false);
  const links = linksOf(ai);
  return (
    <header className="paper sticky top-0 z-40 bg-white shadow-[0_1px_0_var(--color-line)]">
      <div className="page flex h-[68px] items-center gap-4 lg:h-[82px] lg:gap-7">
        <button type="button" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })} aria-label="HiSi, беттің басына" className="grid min-h-11 shrink-0 place-items-center"><Logo className="w-[71px] lg:w-[88px]" /></button>
        <nav aria-label="Сайт мәзірі" className="ml-2 hidden gap-1 lg:flex">
          {links.map(([id, label]) => <button key={id} type="button" onClick={() => jump(id)} className="h-11 rounded-full px-3.5 text-[17px] font-medium transition-colors hover:bg-mist">{label}</button>)}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <ButtonLink href={signed ? "/app" : "/login"} variant="outline">{signed ? "Басты бет" : "Кіру"}</ButtonLink>
          <Button variant="mist" size="icon" aria-label="Мәзірді ашу" className="lg:hidden" onClick={() => setOpen(true)}><Menu size={23} strokeWidth={2.3} /></Button>
        </div>
      </div>
      <Dialog open={open} onOpenChange={setOpen} title="Мәзір">
        <div className="grid gap-2">
          {links.map(([id, label]) => <button key={id} type="button" onClick={() => { setOpen(false); setTimeout(() => jump(id), 260); }} className="flex h-[60px] w-full items-center justify-between rounded-full bg-mist px-6 text-left text-[18px] font-bold">{label}<ArrowRight size={20} strokeWidth={2.3} aria-hidden /></button>)}
        </div>
      </Dialog>
    </header>
  );
}

/** Жыртылған қағаз жиегі: блоктың үстіңгі шеті алдыңғы блокқа шығып тұрады. n сызықты жылжытады, сонда жиектер бір-біріне ұқсамайды. */
const Tear = ({ n, fill, className }: { n: number; fill?: string; className?: string }) => <div aria-hidden className={cn("tear", className)} style={{ "--at": `${-n * 377}px`, ...(fill && { "--fill": fill }) } as CSSProperties} />;
const PAPER: Partial<Record<Tone, string>> = { pale: "var(--color-mist)", white: "#fff", teal: "var(--color-teal)", ink: "var(--color-ink)" };
const Wide = ({ n, id, tone = "white", children }: { n: number; id?: string; tone?: Tone; children: ReactNode }) => <section id={id} className={cn("relative scroll-mt-[68px] lg:scroll-mt-[82px]", TONE[tone])}><Tear n={n} fill={PAPER[tone] ?? "#fff"} /><div className="relative overflow-clip"><div className="page relative py-[clamp(56px,6.5vw,96px)]">{children}</div></div></section>;
const H2 = ({ children, className }: { children: ReactNode; className?: string }) => <h2 className={cn("face text-[clamp(34px,4.6vw,64px)] leading-[1.02] text-balance", className)}>{children}</h2>;

/* ───────────── Бірінші экран ───────────── */

function Hero({ signed, buy }: { signed: boolean; buy: Buy | null }) {
  return (
    <section className={cn("relative lg:min-h-[min(776px,calc(100dvh-82px))]", TONE.violet)}>
      <div aria-hidden className="absolute inset-0 overflow-hidden">
        <Orb className="-right-[120px] size-[900px] max-lg:top-auto max-lg:-bottom-[420px] max-lg:left-1/2 max-lg:size-[760px] max-lg:-translate-x-1/2 lg:top-10" />
        <Eagle mood="book" eager sizes="(min-width: 1024px) 560px, 330px" className="absolute -bottom-[44px] left-1/2 w-[min(330px,84%)] -translate-x-1/2 lg:right-[max(-24px,calc(50%-700px))] lg:-bottom-[70px] lg:left-auto lg:w-[clamp(400px,39vw,560px)] lg:translate-x-0" />
      </div>
      <div className="page relative z-20 pt-9 pb-[370px] lg:pt-[clamp(44px,6vw,92px)] lg:pb-16">
        <h1 className="t-hero max-w-[9em]">{"Тарихты жаттама. Тарихты ойна.".split(" ").map((w, i) => <Fragment key={i}>{i > 0 && " "}<motion.span className="inline-block" initial={{ opacity: 0, y: 34, rotate: -5 }} animate={{ opacity: 1, y: 0, rotate: 0 }} transition={{ type: "spring", stiffness: 300, damping: 20, delay: 0.1 + i * 0.1 }}>{w}</motion.span></Fragment>)}</h1>
        <p className="mt-5 max-w-[25em] text-[18px] leading-normal lg:mt-6 lg:text-[21px]">Қазақстан тарихын видеосабақ, ойын және ҰБТ сынағы арқылы меңгер.</p>
        <div className="mt-8 flex flex-wrap gap-3 max-sm:flex-col lg:mt-10">
          <ButtonLink href={signed || !SERVER ? "/app" : signUpHref} variant="play" className="btn-3d h-[66px] rounded-full px-10 text-[20px]">{signed ? "Оқуды жалғастыру" : SERVER ? "Тіркелу" : "Бастау"}<ArrowRight size={21} strokeWidth={2.4} aria-hidden /></ButtonLink>
          {SERVER && !signed && <ButtonLink href="/login" variant="outline" className="h-[66px] rounded-full px-9 text-[20px]">Кіру</ButtonLink>}
        </div>
        {buy && <div className="mt-8 lg:mt-9"><BuyTicket buy={buy} className="max-sm:w-full" /></div>}
        <Online className="mt-6" />
      </div>
    </section>
  );
}

/* ───────────── Сабақтар ───────────── */

const SHOWN = 4;
function TopicBlock({ t, signed }: { t: PublicTopic; signed: boolean }) {
  return (
    <section aria-label={t.title} className="mt-9">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
        <div><h3 className="t-section">{t.title}</h3>{t.description && <p className="mt-1.5 max-w-[68ch] text-[16.5px] leading-relaxed text-muted">{t.description}</p>}</div>
        <ButtonLink href={signed ? `/videos/${t.id}` : loginHref(`/videos/${t.id}`)} variant="outline">Толығырақ<ArrowRight size={18} aria-hidden /></ButtonLink>
      </div>
      <ul className="grid gap-4 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3 xl:grid-cols-4">{t.lessons.slice(0, SHOWN).map((l, i) => <li key={l.id}><Poster href={hrefOf(l, signed)} tone={posterTone(i)} cover={l.cover} duration={l.duration} title={numbered(l.no, l.title)} text={l.goal || l.description} note={l.tasks > 0 ? `${l.tasks} тапсырма` : "Видеосабақ"} /></li>)}</ul>
    </section>
  );
}

/* ───────────── Түсті жолақтар ───────────── */

const bandsOf = (ai: boolean): { tone: Tone; href: string; title: string; text: string; mood: Mood; w: string }[] => [
  { tone: "orange", href: SERVER ? "/videos" : "/app", title: "Курстар", text: "Видеоны көр, тапсырмасын орында, келесі сабаққа өт.", mood: "win", w: "w-[272px]" },
  { tone: "sun", href: "/play", title: "Ойындар", text: "Дата, карта және тұлғалар: ойнап жүріп жаттап аласың.", mood: "yawn", w: "w-[272px]" },
  { tone: "blue", href: ai ? "/hisi-ai" : "/ubt", title: ai ? "HiSi AI" : "Материалдар", text: ai ? "Түсінбей қалсаң, сұра. Жауабы оқулықтан алынады." : "Қазақстан тарихынан конспект пен кестелерді оқы.", mood: ai ? "cry" : "book", w: "w-[244px]" },
  { tone: "coral", href: "/play/drill/context", title: "Контекст", text: "Мәтінді оқып, сұрақтарына жауап бер.", mood: "fire", w: "w-[280px]" },
  { tone: "teal", href: "/play", title: "Диагностика", text: "Сынақты алдын ала өтіп көр, сонда емтихан қорқытпайды.", mood: "sad", w: "w-[226px]" },
];
function Bands({ ai }: { ai: boolean }) {
  return (
    <section aria-label="Платформаның бөлімдері" className="relative grid sm:grid-cols-2 lg:grid-cols-5">
      <Tear n={2} className="[--fill:var(--color-orange)] sm:[--fill:linear-gradient(90deg,var(--color-orange)_50%,var(--color-sun)_0)] lg:[--fill:linear-gradient(90deg,var(--color-orange)_20%,var(--color-sun)_0_40%,var(--color-blue)_0_60%,var(--color-coral)_0_80%,var(--color-teal)_0)]" />
      {bandsOf(ai).map((b, i) => (
        <Link key={b.title} href={b.href} className={cn("group relative block min-h-[236px] px-6 pt-7 sm:min-h-[460px] lg:min-h-[520px] lg:pt-8", TONE[b.tone], i === 4 && "sm:max-lg:col-span-2")}>
          {i > 0 && <Tear n={2 + i} fill={`var(--color-${b.tone})`} className={cn("lg:hidden", i < 2 && "sm:hidden", i === 3 && "sm:[--at:calc(-1508px-50vw)]!")} />}
          <h2 className="face text-[34px] leading-[1.05]">{b.title}</h2>
          <p className="mt-3 max-w-[15em] text-[17px] leading-[1.4] font-medium max-sm:max-w-[54%] lg:mt-3.5 lg:text-[18px]">{b.text}</p>
          <span aria-hidden className="absolute inset-0 overflow-hidden"><Eagle mood={b.mood} sizes="280px" className={cn("absolute -bottom-[26px] transition-transform duration-300 ease-out-soft group-hover:-translate-y-3 max-sm:-right-4 sm:left-1/2 sm:-translate-x-1/2", b.w, "max-sm:w-[min(46%,200px)]")} /></span>
        </Link>
      ))}
    </section>
  );
}

function Games() {
  return (
    <Wide n={3} id="games">
      <H2 className="max-w-[11em]">Төрт жаттығу, әрқайсысы өз дағдысын жаттықтырады</H2>
      <ul className="mt-9 grid gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:gap-4">
        {PRACTICE.map((m) => (
          <li key={m.id}>
            <Link href={m.href} className={cn("rise group flex h-full min-h-[104px] items-center justify-between gap-4 rounded-card p-5 lg:min-h-[232px] lg:flex-col lg:items-start", TONE[modeLook(m.icon).tone])}>
              <span><span className="face block text-[23px] leading-[1.08]">{m.title}</span><span className="mt-1.5 block text-[16px] leading-snug font-medium">{m.skill}</span></span>
              <ModeIcon id={m.icon} className="size-[68px] transition-transform duration-250 ease-out-soft group-hover:scale-108 lg:size-[84px] lg:self-end" />
            </Link>
          </li>
        ))}
      </ul>
    </Wide>
  );
}

const Point = ({ icon: Icon, title, text, dark }: { icon: typeof Target; title: string; text: string; dark?: boolean }) => (
  <li className="flex items-start gap-3.5">
    <span className={cn("grid size-11 shrink-0 place-items-center rounded-[14px]", dark ? "bg-white/10 text-sun ring-1 ring-white/15" : "bg-soft text-violet")}><Icon size={21} strokeWidth={2.2} aria-hidden /></span>
    <span><span className="block text-[18px] leading-tight font-bold">{title}</span><span className={cn("mt-1 block text-[16px] leading-snug", dark ? "text-white/85" : "text-muted")}>{text}</span></span>
  </li>
);

function Ai() {
  return (
    <Wide n={10} id="ai" tone="ink">
      <span aria-hidden className="pointer-events-none absolute -top-40 -left-40 size-[620px] rounded-full bg-violet/40 blur-3xl" />
      <div className="relative grid items-center gap-x-16 gap-y-10 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <div>
          <p className="flex items-center gap-2.5 text-[17px] font-bold"><AiMark size={40} />HiSi AI</p>
          <H2 className="mt-4 max-w-[11em]">Сұрағыңа оқулықтан жауап береді</H2>
          <ul className="mt-8 space-y-4">
            <Point dark icon={BookOpenCheck} title="Тек оқулықтан" text="Жауап кітапханадағы мектеп оқулықтарына сүйенеді." />
            <Point dark icon={FileText} title="Кітаптың беті қоса көрсетіледі" text="Бетті ашып, жауапты өзің тексере аласың." />
            <Point dark icon={ShieldCheck} title="Тек оқуға арналған" text="Тарихқа қатысы жоқ, әдепсіз сұрақтарға жауап бермейді." />
          </ul>
          <ButtonLink href="/hisi-ai" size="lg" variant="play" className="mt-9">HiSi AI-дан сұрау<ArrowRight size={20} strokeWidth={2.3} aria-hidden /></ButtonLink>
          <p className="mt-4 max-w-[34em] text-[15px] leading-relaxed text-white/80">HiSi AI да қателесуі мүмкін: маңызды деректерді кітаптың бетімен салыстыр.</p>
        </div>
        <AiDemo />
      </div>
    </Wide>
  );
}

function Ubt() {
  const c = useContent();
  return (
    <Wide n={6} id="ubt" tone="teal">
      <div className="grid items-center gap-x-16 gap-y-9 lg:grid-cols-2">
        <div className="relative lg:min-h-[430px] lg:pb-[230px]">
          <H2>Тегін диагностика</H2>
          <p className="mt-4 max-w-[32em] text-[18px] leading-relaxed">Апталық сынақты мұғалім жариялайды. Байланыс үзілсе де, жауабың сақталады, ұпайың бірден шығады.</p>
          <ButtonLink href="/play" size="lg" className="mt-7">Диагностикадан өту<ArrowRight size={20} strokeWidth={2.3} aria-hidden /></ButtonLink>
          <Eagle mood="sad" sizes="300px" className="absolute -bottom-[clamp(56px,6.5vw,96px)] left-[26%] h-[300px] w-auto max-lg:hidden" />
        </div>
        <div className="paper rounded-hero bg-white p-6 text-ink sm:p-10">
          <ul className="space-y-6">
            <Point icon={CalendarClock} title="Апта сайынғы сынақ" text="Мерзімі, ұзақтығы және ережесі бастамай тұрып көрінеді." />
            <Point icon={Target} title="Әлсіз тақырыбың" text="Нәтижеден кейін сол тақырыптың видеосабағы ұсынылады." />
            <Point icon={Award} title="HISTORICA сертификаты" text="Аяқталған сынаққа нөмірі бар PDF сертификат беріледі." />
          </ul>
          {c.settings.ubtNote && <p className="mt-7 border-t border-line pt-5 text-[15px] leading-relaxed text-muted">{c.settings.ubtNote}</p>}
        </div>
      </div>
    </Wide>
  );
}

const FAQ_ALL = [
  { q: "Платформа кімге арналған?", a: "9–11-сынып оқушыларына және ҰБТ-ға дайындалып жүргендерге. Бірақ Қазақстан тарихына қызығатын кез келген адам тіркеле алады." },
  { q: "Қалай тіркелемін?", a: "Аты-жөніңді, телефон нөміріңді, сыныбыңды және құпиясөз жазасың. Нөмірді Telegram арқылы бір рет растайсың. Кейін сол нөмірмен кіресің." },
  { q: "Видеосабақтар қалай ашылады?", a: "Видеосабақтар, жаттығулар мен материалдар HISTORICA курсына қосылған оқушыға ашылады. Тіркелесің, менеджерге жазасың, ол саған рұқсат береді. Сабақтар ретімен өтеді: бір видеоны соңына дейін көрсең, келесісі ашылады." },
  { q: "HISTORICA курсы деген не?", a: "Мұғаліммен бірге жүйелі дайындалатын курс. Сайттағы видеосабақтар, жаттығулар мен материалдар да соған кіреді. Қызықсаң, тіркелген соң сайттағы батырма арқылы менеджерге жаз: курс туралы толық айтып береді." },
  { q: "HiSi AI деген не?", a: "Тарих бойынша сұрақтарға мектеп оқулығынан жауап беретін көмекші. Жауаптың астында кітаптың беті көрсетіледі, оны ашып тексеруге болады. HiSi AI да қателесуі мүмкін, сондықтан маңызды деректерді кітаптан салыстыр. Аптасына қойылатын сұрақ саны шектеулі, қалғаны чатта көрініп тұрады.", ai: true },
  { q: "Оқу материалдары тексерілген бе?", a: "Тапсырмаларда дереккөз көрсетілген. Мұғалім әлі тексермеген ойын тапсырмасының астында бұл туралы анық жазылады, ал тақырыпты жасанды интеллект түсіндіретін видеолар бөлек белгіленеді." },
  { q: "ҰБТ сынағы ресми ме?", a: "Жоқ. Бұл — платформаның жаттығу сынағы, сертификаты да ресми ҰБТ құжаты емес. Ресми талаптарды Ұлттық тестілеу орталығының сайтынан (testcenter.kz) тексер." },
];
/** Курс Telegram-да сатылып тұрса, менеджерге жазу емес, билет айтылады. */
const FAQ_BUY: Record<string, string> = {
  "Видеосабақтар қалай ашылады?": "Видеосабақтар, жаттығулар мен материалдар HISTORICA курсына қосылған оқушыға ашылады. Осы беттегі «Курсты алу» билетін бассаң, Telegram ашылады. Сонда төлеміңді жасап, чегін жібересің, менеджер тексерген соң доступың ашылады. Сабақтар ретімен өтеді: бір видеоны соңына дейін көрсең, келесісі ашылады.",
  "HISTORICA курсы деген не?": "Мұғаліммен бірге жүйелі дайындалатын курс. Сайттағы видеосабақтар, жаттығулар мен материалдар да соған кіреді. Қосылу үшін осы беттегі «Курсты алу» билетін бас.",
};
const faqOf = (ai: boolean, buy: boolean) => FAQ_ALL.filter((x) => !("ai" in x) || ai).map(({ q, a }) => ({ q, a: (buy && FAQ_BUY[q]) || a }));

export function LandingScreen() {
  const signed = useRemoteStatus() === "ready" && SERVER;
  const [topics, setTopics] = useState<PublicTopic[]>([]);
  const [ai, setAi] = useState(false);
  const [buy, setBuy] = useState<Buy | null>(null);
  useEffect(() => {
    if (!SERVER) return;
    let live = true;
    void api<{ public: PublicTopic[]; ai: boolean; buy: Buy | null }>("/videos?public=1").then((r) => { if (live && r.ok) { setTopics(r.data.public.filter((t) => t.lessons.length)); setAi(r.data.ai); setBuy(r.data.buy); } });
    return () => { live = false; };
  }, []);
  const foot = [["/play", "Ойындар"], ["/ubt", "Материалдар"], ...(ai ? [["/hisi-ai", "HiSi AI"]] : []), ...(SERVER ? [[signed ? "/app" : "/login", signed ? "Басты бет" : "Кіру"], ["/privacy", "Құпиялылық"]] : [])];
  return (
    <div className="bg-white">
      <Header signed={signed} ai={ai} />
      <main className="isolate">
        <Hero signed={signed} buy={buy} />
        {topics.length > 0 && (
          <Wide n={1} id="lessons" tone="pale">
            <H2>Видеосабақтар</H2>
            <p className="mt-3.5 max-w-[40em] text-[18px] leading-relaxed">HISTORICA курсына қосылған оқушыға ашылады.</p>
            {topics.map((t) => <TopicBlock key={t.id} t={t} signed={signed} />)}
          </Wide>
        )}
        <Bands ai={ai} />
        <Games />
        {ai && <Ai />}
        <Ubt />
        <Wide n={7} id="faq">
          <div className="grid gap-x-16 gap-y-8 lg:grid-cols-[minmax(0,0.7fr)_minmax(0,1.3fr)]"><H2>Жиі қойылатын сұрақтар</H2><Accordion items={faqOf(ai, !!buy)} /></div>
        </Wide>
        <section className={cn("relative", TONE.coral)}>
          <Tear n={8} fill="var(--color-coral)" />
          <div aria-hidden className="absolute inset-0 overflow-hidden"><Orb className="-right-40 -bottom-[420px] size-[860px]" /><Eagle mood="win" sizes="(min-width: 1024px) 480px, 300px" className="absolute right-[max(2%,calc(50%-640px))] bottom-2 w-[clamp(300px,36vw,500px)] max-lg:right-1/2 max-lg:translate-x-1/2" /></div>
          <div className="page relative pt-14 pb-[330px] lg:py-[clamp(88px,9vw,132px)]">
            <p className="face max-w-[9.6em] text-[clamp(38px,5.6vw,80px)] leading-[1.02]">Өткенді зертте. Біліміңді шыңда.</p>
            {buy ? <div className="mt-10"><BuyTicket buy={buy} className="[--stub:var(--color-sun)] max-sm:w-full" /></div>
              : <ButtonLink href={signed || !SERVER ? "/app" : signUpHref} className="mt-9 h-[66px] rounded-full px-10 text-[20px]">{signed ? "Оқуды жалғастыру" : "Тіркелу"}<ArrowRight size={21} strokeWidth={2.3} aria-hidden /></ButtonLink>}
          </div>
        </section>
      </main>
      <footer className="paper relative bg-white"><Tear n={9} fill="#fff" />
        <div className="page flex flex-wrap items-center justify-between gap-x-10 gap-y-4 py-8">
          <Logo className="w-[77px]" />
          <nav aria-label="Төменгі мәзір" className="flex flex-wrap gap-x-6 font-medium">{foot.map(([h, l]) => <Link key={l} href={h} className="flex h-11 min-w-11 items-center transition-colors hover:text-violet">{l}</Link>)}</nav>
          <p className="text-muted">© 2026 HiSi</p>
        </div>
      </footer>
    </div>
  );
}