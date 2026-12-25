"use client";
/**
 * Жауаптың Markdown мәтінін React элементтеріне айналдырады. HTML ешқашан тікелей қойылмайды (XSS жоқ):
 * тек тақырып, абзац, тізім, кесте, дәйексөз, код, сілтеме (http/https), қалың/көлбеу әріп және ⟦n⟧ сілтеме белгілері.
 * Ағынмен келіп жатқан аяқталмаған мәтін де дұрыс көрсетіледі.
 */
import { Fragment, type ReactNode } from "react";

type CiteFn = (n: number, key: string) => ReactNode;

function inline(text: string, cite: CiteFn, k: string): ReactNode[] {
  const out: ReactNode[] = [];
  // Ретімен: код, сілтеме белгісі, сілтеме, қалың, көлбеу
  const re = /(`[^`\n]+`)|((?:⟦\d{1,3}⟧)+)|\[([^\]\n]{1,200})\]\((https?:\/\/[^)\s]{1,800})\)|\*\*([^*\n]+?)\*\*|(?<![\p{L}\d*])\*([^*\n]+?)\*(?![\p{L}\d*])|(?<![\p{L}\d_])_([^_\n]+?)_(?![\p{L}\d_])/gu;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const key = `${k}-${i++}`;
    if (m[1]) out.push(<code key={key} className="rounded-[6px] bg-ai-raise px-1.5 py-0.5 text-[0.92em]">{m[1].slice(1, -1)}</code>);
    else if (m[2]) out.push(<span key={key} className="whitespace-nowrap">{[...m[2].matchAll(/⟦(\d{1,3})⟧/g)].map((x, j) => cite(Number(x[1]), `${key}-${j}`))}</span>);
    else if (m[3]) out.push(<a key={key} href={m[4]} target="_blank" rel="noopener noreferrer nofollow" className="font-bold text-ai-accent-ink underline decoration-ai-accent/40 underline-offset-2 hover:decoration-ai-accent">{inline(m[3], cite, key)}</a>);
    else if (m[5]) out.push(<strong key={key} className="font-bold">{inline(m[5], cite, key)}</strong>);
    else if (m[6] || m[7]) out.push(<em key={key}>{inline(m[6] ?? m[7], cite, key)}</em>);
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

type Block =
  | { t: "h"; level: number; text: string }
  | { t: "p"; text: string }
  | { t: "ul" | "ol"; items: { text: string; depth: number }[]; start: number }
  | { t: "quote"; text: string }
  | { t: "code"; text: string }
  | { t: "table"; head: string[]; rows: string[][] }
  | { t: "hr" };

const cells = (l: string) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());

export function parse(src: string): Block[] {
  const lines = src.replace(/\r/g, "").split("\n");
  const out: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const l = lines[i];
    if (!l.trim()) { i++; continue; }
    if (/^```/.test(l)) {
      const body: string[] = [];
      i++;
      while (i < lines.length && !/^```/.test(lines[i])) body.push(lines[i++]);
      i++;
      out.push({ t: "code", text: body.join("\n") });
      continue;
    }
    const h = /^(#{1,4})\s+(.*)$/.exec(l);
    if (h) { out.push({ t: "h", level: h[1].length, text: h[2].replace(/\s*#+\s*$/, "") }); i++; continue; }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) { out.push({ t: "hr" }); i++; continue; }
    if (/^\s*\|.*\|\s*$/.test(l) && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1])) {
      const head = cells(l);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && /^\s*\|.*\|?\s*$/.test(lines[i]) && lines[i].includes("|")) rows.push(cells(lines[i++]));
      out.push({ t: "table", head, rows });
      continue;
    }
    if (/^\s*>/.test(l)) {
      const body: string[] = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) body.push(lines[i++].replace(/^\s*>\s?/, ""));
      out.push({ t: "quote", text: body.join(" ") });
      continue;
    }
    const li = /^(\s*)([-*•]|\d{1,3}[.)])\s+(.*)$/.exec(l);
    if (li) {
      const ordered = /\d/.test(li[2]);
      const items: { text: string; depth: number }[] = [];
      const start = ordered ? Number.parseInt(li[2], 10) : 1;
      while (i < lines.length) {
        const m = /^(\s*)([-*•]|\d{1,3}[.)])\s+(.*)$/.exec(lines[i]);
        if (m) { items.push({ text: m[3], depth: Math.min(2, Math.floor(m[1].replace(/\t/g, "  ").length / 2)) }); i++; }
        else if (lines[i].trim() && /^\s{2,}/.test(lines[i]) && items.length) { items[items.length - 1].text += ` ${lines[i].trim()}`; i++; }
        else break;
      }
      out.push({ t: ordered ? "ol" : "ul", items, start });
      continue;
    }
    const body: string[] = [l];
    i++;
    while (i < lines.length && lines[i].trim() && !/^(#{1,4}\s|```|\s*>|\s*([-*•]|\d{1,3}[.)])\s+|\s*\|.*\|\s*$)/.test(lines[i])) body.push(lines[i++]);
    out.push({ t: "p", text: body.join("\n") });
  }
  return out;
}

const br = (s: string, cite: CiteFn, k: string) => s.split("\n").map((x, i) => <Fragment key={i}>{i > 0 && <br />}{inline(x, cite, `${k}-${i}`)}</Fragment>);

export function Markdown({ text, cite, className }: { text: string; cite: CiteFn; className?: string }) {
  const blocks = parse(text);
  return (
    <div className={className}>
      {blocks.map((b, i) => {
        const k = `b${i}`;
        switch (b.t) {
          case "h": {
            const cls = b.level <= 2 ? "mt-5 mb-2 font-display text-[20px] font-black tracking-[-0.02em]" : "mt-4 mb-1.5 text-[17px] font-bold";
            return b.level <= 2 ? <h3 key={k} className={cls}>{inline(b.text, cite, k)}</h3> : <h4 key={k} className={cls}>{inline(b.text, cite, k)}</h4>;
          }
          case "p": return <p key={k} className="my-2.5">{br(b.text, cite, k)}</p>;
          case "quote": return <blockquote key={k} className="my-3 rounded-r-[14px] border-l-[3px] border-ai-accent bg-ai-raise px-4 py-2.5 text-ai-ink">{inline(b.text, cite, k)}</blockquote>;
          case "code": return <pre key={k} className="my-3 overflow-x-auto rounded-[14px] bg-ai-raise p-3.5 text-[14px] leading-relaxed"><code>{b.text}</code></pre>;
          case "hr": return <hr key={k} className="my-5 border-ai-line" />;
          case "table": return (
            <div key={k} className="my-3 overflow-x-auto rounded-[14px] border border-ai-line">
              <table className="w-full border-collapse text-[14.5px]">
                <thead><tr className="bg-ai-raise">{b.head.map((c, j) => <th key={j} scope="col" className="px-3 py-2 text-left font-bold">{inline(c, cite, `${k}h${j}`)}</th>)}</tr></thead>
                <tbody>{b.rows.map((r, j) => <tr key={j} className="border-t border-ai-line align-top">{b.head.map((_, c) => <td key={c} className="px-3 py-2">{inline(r[c] ?? "", cite, `${k}r${j}c${c}`)}</td>)}</tr>)}</tbody>
              </table>
            </div>
          );
          case "ul":
          case "ol": {
            const L = b.t === "ol" ? "ol" : "ul";
            return (
              <L key={k} start={b.t === "ol" ? b.start : undefined} className={b.t === "ol" ? "my-2.5 list-decimal space-y-1.5 pl-6 marker:font-bold marker:text-ai-muted" : "my-2.5 list-disc space-y-1.5 pl-6 marker:text-ai-accent"}>
                {b.items.map((x, j) => <li key={j} style={x.depth ? { marginLeft: `${x.depth * 18}px` } : undefined} className="pl-1">{inline(x.text, cite, `${k}-${j}`)}</li>)}
              </L>
            );
          }
        }
      })}
    </div>
  );
}
