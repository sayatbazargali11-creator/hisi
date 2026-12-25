"use client";
/** Басқару панелі → Сертификаттар → Видеокурс: курсты аяқтаған оқушылар, PDF және аты-жөнін түзету. */
import { Download, Pencil } from "lucide-react";
import { type FormEvent, useDeferredValue, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, Field, Input } from "@/components/ui/form";
import { Empty, Notice, Skeleton } from "@/components/ui/primitives";
import { toast } from "@/components/ui/toast";
import { PDF_READY } from "@/lib/cert-pdf";
import { type CourseCert, certPercent } from "@/lib/course-cert";
import { api } from "@/lib/remote";
import type { CourseCertRow } from "@/lib/report";
import { saveCourseCert } from "@/screens/course-cert";
import { Cards, type OpenCard } from "./cards";
import { ContactInfo, Find, Pager, Row, Table, Td, Who, hit, pageOf, stamp, useLoad } from "./kit";

export function CourseCerts() {
  const { data, err, load } = useLoad<{ list: CourseCertRow[] }>("/admin/certs/course");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState<OpenCard>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [fix, setFix] = useState<{ code: string; name: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const find = useDeferredValue(q);
  const rows = (data?.list ?? []).filter((r) => hit(find, r.name, r.full, r.nick, r.code, r.course));
  const pdf = async (code: string) => {
    if (!PDF_READY) return;
    setBusy(code);
    const r = await api<{ cert: CourseCert; name: string }>(`/admin/certs/course?code=${encodeURIComponent(code)}`);
    if (!r.ok) toast(r.error, "bad");
    else try { await saveCourseCert(r.data.cert, r.data.name); } catch { toast("PDF жасалмады. Қайталап көр.", "bad"); }
    setBusy(null);
  };
  const rename = async (e: FormEvent) => {
    e.preventDefault();
    if (!fix) return;
    setBusy(fix.code); setError(null);
    const r = await api<{ name: string }>("/admin/certs/course", { method: "POST", body: { code: fix.code, name: fix.name.trim() } });
    setBusy(null);
    if (!r.ok) { setError(r.error); return; }
    toast("Аты-жөні түзетілді");
    setFix(null);
    void load();
  };
  return (
    <>
      {err && <Notice tone="bad" className="mb-5">{err}</Notice>}
      {!data ? !err && <Skeleton className="h-[460px] rounded-card" /> : (
        <>
          <div className="mb-4 flex flex-wrap gap-3"><Find value={q} onChange={(v) => { setQ(v); setPage(0); }} hint="Аты-жөні, курс не сертификат нөмірі" /></div>
          {!rows.length ? <Empty title="Сертификат табылмады" text={data.list.length ? "Іздеу сөзін өзгертіп көр." : "Оқушы курстың барлық сабағын аяқтағанда сертификаты осында шығады."} /> : (
            <Table label="Курс сертификаттарының кестесі" min={1120} head={["Аты-жөні", "Сынып", "Курс", "Нәтижесі", "Аяқтаған уақыты", "PDF", "Телефоны"]}>
              {pageOf(rows, page).map((r) => (
                <Row key={r.code} onOpen={() => setOpen({ kind: "student", id: r.userId })}>
                  <Who name={r.name ?? r.full} nick={r.nick} onOpen={() => setOpen({ kind: "student", id: r.userId })} />
                  <Td className="whitespace-nowrap">{r.grade}</Td>
                  <Td><span className="block min-w-[200px]">{r.course}<span className="tabular block text-[14px] text-muted">{r.lessons} сабақ</span></span></Td>
                  <Td className="tabular font-bold whitespace-nowrap">{r.max ? `${certPercent(r)}%` : "Тапсырмасыз"}</Td>
                  <Td className="tabular whitespace-nowrap">{stamp(r.at)}</Td>
                  <Td>
                    {r.name ? <span className="flex flex-wrap gap-1.5"><Button size="sm" variant="outline" disabled={busy !== null} onClick={() => void pdf(r.code)}><Download size={16} aria-hidden />{busy === r.code && !fix ? "Жасалуда…" : "PDF"}</Button><Button size="sm" variant="ghost" onClick={() => { setError(null); setFix({ code: r.code, name: r.name! }); }}><Pencil size={15} aria-hidden />Атын түзету</Button></span> : <span className="text-[14px] text-muted">Оқушы аты-жөнін әлі растамаған</span>}
                    <span className="tabular mt-1.5 block text-[13.5px] whitespace-nowrap text-muted">{r.code}</span>
                  </Td>
                  <Td><ContactInfo c={r.contact} /></Td>
                </Row>
              ))}
            </Table>
          )}
          <Pager n={rows.length} page={page} onPage={setPage} />
        </>
      )}
      <Dialog open={!!fix} onOpenChange={(o) => !o && setFix(null)} title="Сертификаттағы аты-жөні" text="Оқушы қате жазып қойса, осы жерден түзет. Нөмірі мен нәтижесі өзгермейді.">
        <form onSubmit={(e) => void rename(e)}>
          <Field label="Толық аты-жөні" error={error ?? undefined}>{(id) => <Input id={id} value={fix?.name ?? ""} required minLength={5} maxLength={80} autoComplete="off" onChange={(e) => setFix((x) => x && { ...x, name: e.target.value })} />}</Field>
          <div className="mt-6 flex flex-wrap justify-end gap-2"><Button type="button" variant="outline" onClick={() => setFix(null)}>Бас тарту</Button><Button type="submit" disabled={busy !== null}>{busy ? "Сақталуда…" : "Сақтау"}</Button></div>
        </form>
      </Dialog>
      <Cards open={open} onOpen={setOpen} onChange={() => void load()} />
    </>
  );
}
