"use client";
/** Бүйір панелі: жаңа чат, бөлімдер, чаттар тарихы (күндерге бөлінген), баптаулар; телефонда профиль мен платформаға қайту. */
import { ArrowLeft, BookMarked, FileQuestion, Library, MessageSquare, MoreHorizontal, NotebookPen, PanelLeftClose, Pencil, Pin, PinOff, Plus, Search, Settings, Trash2, UserRound } from "lucide-react";
import { useMemo, useState } from "react";
import { AiMark } from "@/components/ai-mark";
import { Link } from "@/lib/nav";
import type { ConvItem } from "@/lib/ai/types";
import { cn } from "@/lib/utils";
import { Icon, Pop, PopItem } from "./kit";

export type Tab = "chats" | "library" | "saved" | "quizzes" | "notes";
export const TABS: { id: Tab; label: string; icon: typeof Library }[] = [
  { id: "chats", label: "Чаттар", icon: MessageSquare },
  { id: "library", label: "Кітапхана", icon: Library },
  { id: "saved", label: "Сақталғандар", icon: BookMarked },
  { id: "quizzes", label: "Менің тесттерім", icon: FileQuestion },
  { id: "notes", label: "Конспектілер", icon: NotebookPen },
];

function groups(items: ConvItem[], now: number) {
  const start = new Date(now); start.setHours(0, 0, 0, 0);
  const t0 = start.getTime();
  const out: { label: string; items: ConvItem[] }[] = [{ label: "Бекітілгендер", items: [] }, { label: "Бүгін", items: [] }, { label: "Кеше", items: [] }, { label: "Соңғы 7 күн", items: [] }, { label: "Соңғы 30 күн", items: [] }, { label: "Ертерек", items: [] }];
  for (const c of items) {
    const i = c.pinned ? 0 : c.at >= t0 ? 1 : c.at >= t0 - 86_400_000 ? 2 : c.at >= t0 - 7 * 86_400_000 ? 3 : c.at >= t0 - 30 * 86_400_000 ? 4 : 5;
    out[i].items.push(c);
  }
  return out.filter((g) => g.items.length);
}

function Row({ c, on, open, onRename, onPin, onDelete }: { c: ConvItem; on: boolean; open: () => void; onRename: (t: string) => void; onPin: () => void; onDelete: () => void }) {
  const [menu, setMenu] = useState(false);
  const [edit, setEdit] = useState<string | null>(null);
  if (edit !== null)
    return (
      <form onSubmit={(e) => { e.preventDefault(); if (edit.trim()) onRename(edit.trim()); setEdit(null); }} className="px-1">
        <label className="sr-only" htmlFor={`r-${c.id}`}>Чаттың атауы</label>
        <input id={`r-${c.id}`} autoFocus value={edit} maxLength={80} onChange={(e) => setEdit(e.target.value)} onBlur={() => { if (edit.trim() && edit.trim() !== c.title) onRename(edit.trim()); setEdit(null); }} onKeyDown={(e) => { if (e.key === "Escape") setEdit(null); }} className="h-9 w-full rounded-[10px] border border-ai-accent bg-ai-panel px-2.5 text-[14px] outline-none" />
      </form>
    );
  return (
    <div className={cn("group relative flex items-center rounded-[12px] transition-colors", on ? "bg-ai-accent-soft" : "hover:bg-ai-hover")}>
      <button type="button" onClick={open} aria-current={on ? "page" : undefined} className={cn("min-h-[38px] flex-1 truncate px-2.5 text-left text-[14.5px]", on ? "font-bold text-ai-accent-ink" : "text-ai-ink")}>{c.pinned && <Pin size={12} className="mr-1.5 inline -translate-y-px text-ai-muted" aria-label="бекітілген" />}{c.title}</button>
      <div className="relative">
        <Icon size="sm" label={`«${c.title}» әрекеттері`} data-pop-anchor onClick={() => setMenu((x) => !x)} className={cn("mr-0.5 opacity-0 group-hover:opacity-100 focus-visible:opacity-100", (menu || on) && "opacity-100")}><MoreHorizontal size={16} /></Icon>
        <Pop open={menu} onClose={() => setMenu(false)} align="right" className="w-[200px]">
          <PopItem icon={<Pencil size={16} />} onClick={() => { setMenu(false); setEdit(c.title); }}>Атауын өзгерту</PopItem>
          <PopItem icon={c.pinned ? <PinOff size={16} /> : <Pin size={16} />} onClick={() => { setMenu(false); onPin(); }}>{c.pinned ? "Бекітуден алу" : "Бекіту"}</PopItem>
          <PopItem icon={<Trash2 size={16} />} className="text-ai-bad" onClick={() => { setMenu(false); onDelete(); }}>Өшіру</PopItem>
        </Pop>
      </div>
    </div>
  );
}

export function Sidebar(p: {
  tab: Tab; setTab: (t: Tab) => void;
  convs: ConvItem[]; current: string | null;
  onNew: () => void; onOpen: (id: string) => void;
  onRename: (id: string, t: string) => void; onPin: (c: ConvItem) => void; onDelete: (c: ConvItem) => void;
  query: string; setQuery: (q: string) => void;
  onSettings: () => void; onCollapse: () => void; nick: string;
  now: number;
}) {
  // Уақыт белгісі әлі жоқ болса, ең соңғы чаттың күні «бүгін» саналады
  const g = useMemo(() => groups(p.convs, p.now || Math.max(0, ...p.convs.map((c) => c.at))), [p.convs, p.now]);
  return (
    <nav aria-label="HiSi AI мәзірі" className="flex h-full w-full flex-col bg-ai-panel">
      <div className="flex items-center gap-2 px-3 pt-3 pb-2">
        <AiMark size={36} />
        <p className="flex-1 font-display text-[19px] font-black tracking-[-0.03em]">HiSi AI</p>
        <Icon label="Мәзірді жасыру" onClick={p.onCollapse}><PanelLeftClose size={19} /></Icon>
      </div>
      <div className="px-3 pb-2"><button type="button" onClick={p.onNew} className="flex h-11 w-full items-center justify-center gap-2 rounded-[14px] bg-ai-accent text-[15px] font-bold text-ai-on-accent transition-[filter] hover:brightness-110"><Plus size={18} strokeWidth={2.6} />Жаңа чат</button></div>
      <div className="space-y-0.5 px-2 pb-2">
        {TABS.map((t) => <button key={t.id} type="button" onClick={() => p.setTab(t.id)} aria-current={p.tab === t.id ? "page" : undefined} className={cn("flex h-11 w-full items-center gap-3 rounded-[12px] px-2.5 text-[14.5px] font-bold transition-colors", p.tab === t.id ? "bg-ai-raise text-ai-ink" : "text-ai-muted hover:bg-ai-hover hover:text-ai-ink")}><t.icon size={18} />{t.label}</button>)}
      </div>
      <div className="mx-3 border-t border-ai-line" />
      <div className="px-3 pt-3 pb-1">
        <label className="relative block"><span className="sr-only">Чаттардан іздеу</span><Search size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ai-muted" /><input value={p.query} onChange={(e) => p.setQuery(e.target.value)} placeholder="Чаттардан іздеу" className="h-9 w-full rounded-[12px] bg-ai-raise pr-3 pl-9 text-[14px] outline-none placeholder:text-ai-muted focus:ring-2 focus:ring-ai-accent/40" /></label>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        {g.length === 0 && <p className="px-3 py-6 text-center text-[14px] text-ai-muted">{p.query ? "Табылмады." : "Әзірге чат жоқ. Алғашқы сұрағыңды қой!"}</p>}
        {g.map((x) => (
          <div key={x.label} className="mt-2">
            <p className="px-2.5 pb-1 text-[12px] font-bold tracking-wide text-ai-muted uppercase">{x.label}</p>
            {x.items.map((c) => <Row key={c.id} c={c} on={c.id === p.current} open={() => p.onOpen(c.id)} onRename={(t) => p.onRename(c.id, t)} onPin={() => p.onPin(c)} onDelete={() => p.onDelete(c)} />)}
          </div>
        ))}
      </div>
      <div className="space-y-0.5 border-t border-ai-line p-2">
        <button type="button" onClick={p.onSettings} className="flex h-11 w-full items-center gap-3 rounded-[12px] px-2.5 text-[14.5px] font-bold text-ai-muted hover:bg-ai-hover hover:text-ai-ink"><Settings size={18} />Баптаулар</button>
        <Link href="/profile" className="flex h-11 w-full lg:hidden items-center gap-3 rounded-[12px] px-2.5 text-[14.5px] font-bold text-ai-muted hover:bg-ai-hover hover:text-ai-ink"><UserRound size={18} /><span className="truncate">{p.nick}</span></Link>
        <Link href="/app" className="flex h-11 w-full lg:hidden items-center gap-3 rounded-[12px] px-2.5 text-[14.5px] font-bold text-ai-muted hover:bg-ai-hover hover:text-ai-ink"><ArrowLeft size={18} />Платформаға қайту</Link>
      </div>
    </nav>
  );
}
