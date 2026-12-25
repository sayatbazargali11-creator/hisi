"use client";
/**
 * Сервер режимінің клиенті. NEXT_PUBLIC_HISTORICA_SERVER=1 болмаса, ештеңе жүктемейді
 * және ешбір сұрау жібермейді: платформа толық жергілікті жұмыс істейді.
 */
import { useSyncExternalStore } from "react";
import { toast } from "@/components/ui/toast";
import type { Content } from "@/content/types";
import { MEMBER_ONLY } from "./course";
import { MOVED } from "./device";
import { pinDaily } from "./engine";
import { SERVER } from "./env";
import { onMovedAway, randomKey } from "./online";
import type { Sections } from "./sections";
import { type Source, readSource, tidySource } from "./source";
import { type Profile, forget, getState, newProfile, setContentSink, setRemoteContent, setSessionSink, setState } from "./store";
import { isOpenNow, setOpen, setSections } from "./use-sections";

export type Result<T> = { ok: true; data: T } | { ok: false; error: string; status: number };

export async function api<T>(path: string, init?: { method?: string; body?: unknown }): Promise<Result<T>> {
  const asked = performance.now();
  try {
    const r = await fetch(`/api${path}`, { method: init?.method ?? "GET", headers: init?.body === undefined ? undefined : { "Content-Type": "application/json" }, body: init?.body === undefined ? undefined : JSON.stringify(init.body), credentials: "same-origin" });
    const data = (await r.json().catch(() => null)) as (T & { error?: string }) | null;
    // Менеджер рұқсатты жапқан: ашық тұрған бет те бірден құлыпқа ауысады
    if (r.status === 403 && data?.error === MEMBER_ONLY && isOpenNow()) { setOpen(false); void reloadContent(); void pullProfile(); }
    if (r.status === 401 && data?.error === MOVED) movedAway(asked);
    if (!r.ok || !data) return { ok: false, status: r.status, error: data?.error ?? "Сервер жауап бермеді. Біраздан соң қайталап көр." };
    return { ok: true, data };
  } catch {
    return { ok: false, status: 0, error: "Байланыс жоқ. Интернетті тексеріп, қайталап көр." };
  }
}

/* ───────────── Күйі ───────────── */

export type RemoteStatus = "loading" | "guest" | "ready" | "error";
let status: RemoteStatus = SERVER ? "loading" : "ready";
const subs = new Set<() => void>();
const setStatus = (s: RemoteStatus) => { status = s; subs.forEach((f) => f()); };
export const useRemoteStatus = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => status, () => (SERVER ? "loading" : "ready") as RemoteStatus);

/* ───────────── Бір аккаунт — бір құрылғы ───────────── */

let moved = false;
let entered = 0;
/** Аккаунтқа басқа құрылғыдан кірді: ашық тұрған бет жабылып, себебі жазылады. asked — сұрау жіберілген сәт: қайта кіргеннен бұрынғы сұраудың кешіккен жауабы саналмайды. */
function movedAway(asked: number) {
  if (asked < entered || moved) return;
  moved = true;
  setStatus("guest");
}
onMovedAway(movedAway);
/** Бұл құрылғыдағы кіру басқа құрылғыдан кіргендіктен жабылды ма. */
export const useMovedAway = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => moved, () => false);

const DEVICE = "historica:device";
/** Осы браузердің кездейсоқ коды: аккаунт неше құрылғыдан ашылғанын санауға ғана керек. Жад жабық болса, жіберілмейді. */
function deviceKey(): string | null {
  try {
    const v = localStorage.getItem(DEVICE);
    if (v && /^[\w-]{16,40}$/.test(v)) return v;
    const x = randomKey();
    localStorage.setItem(DEVICE, x);
    return x;
  } catch { return null; }
}

/* ───────────── Кезек: байланыс үзілсе, нәтиже жоғалмайды ───────────── */

const OUTBOX = "historica:outbox";
type Job = { id: string; user: string; body: unknown };
const readBox = (): Job[] => { try { return JSON.parse(localStorage.getItem(OUTBOX) ?? "[]") as Job[]; } catch { return []; } };
const writeBox = (x: Job[]) => { try { localStorage.setItem(OUTBOX, JSON.stringify(x)); } catch { /* жад толы болса, кезек сақталмайды */ } };
let flushing = false;

async function flush() {
  if (flushing) return;
  flushing = true;
  try {
    for (;;) {
      const me = getState().current;
      const job = readBox().find((x) => x.user === me);
      if (!job) break;
      const r = await api<{ profile: Profile }>("/sessions", { method: "POST", body: job.body });
      // Сессия біткен: нәтиже кезекте қалады, қайта кіргенде жіберіледі
      if (!r.ok && r.status === 401) { setStatus("guest"); break; }
      // Қалған 4xx қатесін қайталаудан пайда жоқ, желі мен 5xx қатесін кейін қайталаймыз
      if (!r.ok && (r.status === 0 || r.status >= 500 || r.status === 429)) break;
      writeBox(readBox().filter((x) => x.id !== job.id));
      if (r.ok && !readBox().some((x) => x.user === me)) adopt(r.data.profile);
    }
  } finally { flushing = false; }
}

/** Сервердегі профиль негізгі дерек болып саналады. Ортақ компьютерде келесі адам алдыңғының сайыс тарихын көрмейді. */
function adopt(p: Profile) {
  setState((s) => ({ ...s, ...(p.id in s.profiles ? {} : { arena: [], weeks: {} }), current: p.id, profiles: { [p.id]: { ...newProfile(p.nick), ...p, readUpTo: Math.max(p.readUpTo ?? 0, s.profiles[p.id]?.readUpTo ?? 0) } } }));
}

/** Контент пен бөлімдердің күйі. all — редакторға арналған толық жинақ (мұғалім мен әкімші), қалғанына сервер тек ашық бөлігін береді. */
async function loadContent(all: boolean) {
  const r = await api<{ content: Content; daily: { day: string; ids: string[] }; sections: Sections; open: boolean }>(`/content${all ? "?all=1" : ""}`);
  if (r.ok) { setSections(r.data.sections); setOpen(r.data.open); pinDaily(r.data.daily.day, r.data.daily.ids); setRemoteContent(r.data.content); setState((s) => ({ ...s, edits: { put: {}, del: {} } })); }
  return r.ok;
}

/** Сервер есептеген соңғы профильді алады: дуэль мен жүлдеден кейін XP осылай жаңарады. */
export async function pullProfile() {
  if (!SERVER) return;
  const me = await api<{ profile: Profile }>("/progress");
  if (me.ok && me.data.profile.id === getState().current) adopt(me.data.profile);
}

/** Менеджер рұқсат бергенде не бөлім өзгергенде контентті қайта алады. */
export async function reloadContent() { const role = getState().profiles[getState().current]?.role; await loadContent(role === "teacher" || role === "admin"); }

/* Келу көзі: алғаш ашқан беттің рұқсат етілген белгілері ғана осы браузерде тұрады, тіркелгенде не өтінімде жіберіледі */
const SOURCE = "historica:source";
function rememberSource() {
  try {
    if (localStorage.getItem(SOURCE) !== null) return;
    localStorage.setItem(SOURCE, JSON.stringify(readSource(location.href, document.referrer, location.host)));
  } catch { /* жад жабық: көзі белгісіз қалады */ }
}
export function firstSource(): Source | null { try { return tidySource(JSON.parse(localStorage.getItem(SOURCE) ?? "null")); } catch { return null; } }

export async function boot() {
  if (!SERVER) return;
  rememberSource();
  const me = await api<{ profile: Profile }>("/progress");
  if (!me.ok) {
    if (me.status === 401) { await loadContent(false); return setStatus("guest"); }
    return setStatus("error");
  }
  adopt(me.data.profile);
  const editor = me.data.profile.role === "teacher" || me.data.profile.role === "admin";
  if (!(await loadContent(editor))) return setStatus("error");
  setSessionSink((x) => {
    writeBox([...readBox(), { id: x.id, user: getState().current, body: x }]);
    void flush();
  });
  setContentSink((x) => {
    void (async () => {
      const r = x.op === "settings" ? await api("/admin/settings", { method: "PATCH", body: x.settings }) : await api("/admin/content", { method: x.op === "put" ? "PUT" : "DELETE", body: x.op === "put" ? { collection: x.collection, item: x.item } : { collection: x.collection, id: x.id } });
      if (!r.ok) toast(r.error, "bad");
      await loadContent(true);
    })();
  });
  window.addEventListener("online", () => void flush());
  setStatus("ready");
  void flush();
}

/* ───────────── Кіру және тіркелу ───────────── */

export async function signInRemote(login: string, password: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const fail = { ok: false as const, error: "Телефон нөмірі не құпиясөз қате." };
  try {
    const { csrfToken } = (await (await fetch("/api/auth/csrf")).json()) as { csrfToken: string };
    const device = deviceKey();
    const r = await fetch("/api/auth/callback/credentials", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", "X-Auth-Return-Redirect": "1" }, body: new URLSearchParams({ csrfToken, login, password, ...(device && { device }), callbackUrl: "/app" }) });
    const { url } = (await r.json()) as { url?: string };
    if (!r.ok || !url || new URL(url, location.origin).searchParams.has("error")) return fail;
    entered = performance.now();
    moved = false;
    await boot();
    return { ok: true };
  } catch {
    return { ok: false, error: "Байланыс жоқ. Интернетті тексеріп, қайталап көр." };
  }
}

export interface SignUp { firstName: string; phone: string; grade: string; password: string; agree: string; source?: Source }
/** Аккаунт бірден ашылмайды. link — нөмірді растайтын Telegram бот, ол жоқ болса, SMS кетті. sms — SMS сұрауға болады, slow — ол бірнеше минут кешігеді. */
export interface Sent { ticket: string; link?: string; sms: boolean; slow: boolean }
export const signUpRemote = (x: SignUp) => api<Sent>("/register", { method: "POST", body: x });
/** SMS кодын сұрайды: Telegram орнына не қайталап. */
export const resendRemote = (ticket: string) => api<Sent>("/register/resend", { method: "POST", body: { ticket } });
/** Бот нөмірді растады ма: расталмаса, login бос. */
export const claimRemote = (ticket: string) => api<{ created: boolean | null }>("/register/check", { method: "POST", body: { ticket } });
export const confirmRemote = (ticket: string, code: string) => api<{ created: boolean }>("/register/confirm", { method: "POST", body: { ticket, code } });

/* Құпиясөзді қалпына келтіру: нөмір тіркелудегідей Telegram не SMS арқылы расталады, сосын жаңа құпиясөз қойылады. */
/** wait: нөмір әлі расталмаған; ready: жаңа құпиясөз қоюға болады; none: бұл нөмірге аккаунт ашылмаған. */
export type Verified = { state: "wait" } | { state: "ready"; login: string } | { state: "none" };
export const resetRemote = (phone: string) => api<Sent>("/reset", { method: "POST", body: { phone } });
export const resetResendRemote = (ticket: string) => api<Sent>("/reset/resend", { method: "POST", body: { ticket } });
export const resetCheckRemote = (ticket: string) => api<Verified>("/reset/check", { method: "POST", body: { ticket } });
export const resetConfirmRemote = (ticket: string, code: string) => api<Verified>("/reset/confirm", { method: "POST", body: { ticket, code } });
export const resetFinishRemote = (ticket: string, password: string) => api<{ login: string }>("/reset/finish", { method: "POST", body: { ticket, password } });

/** Аккаунтты біржола өшіріп, осы браузердегі ізін тазалайды. Қате болса, мәтінін қайтарады. */
export async function deleteAccountRemote(password: string): Promise<string | null> {
  const r = await api("/account/delete", { method: "POST", body: { password } });
  if (!r.ok) return r.error;
  const me = getState().current;
  writeBox(readBox().filter((x) => x.user !== me));
  forget();
  try { localStorage.removeItem(DEVICE); } catch { /* жад жабық */ }
  await signOutRemote();
  return null;
}

export async function signOutRemote() {
  const { csrfToken } = (await (await fetch("/api/auth/csrf")).json()) as { csrfToken: string };
  await fetch("/api/auth/signout", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", "X-Auth-Return-Redirect": "1" }, body: new URLSearchParams({ csrfToken, callbackUrl: "/" }) });
  // Жадтағы профильді толық тазарту үшін бетті әдейі қайта жүктейміз
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  location.assign("/");
}

/** Дүкеннен зат алады. Сәтті болса, сервер есептеген профиль қабылданады, болмаса қате мәтіні қайтады. */
export async function buyRemote(item: string): Promise<string | null> {
  const r = await api<{ profile: Profile }>("/shop", { method: "POST", body: { item } });
  if (!r.ok) return r.error;
  if (r.data.profile.id === getState().current) adopt(r.data.profile);
  return null;
}

/** Затты бүркітке кигізу не шешу. Қате болса, оның мәтінін қайтарады. */
export async function wearRemote(item: string, on: boolean): Promise<string | null> {
  const r = await api<{ profile: Profile }>("/shop/wear", { method: "POST", body: { item, on } });
  if (!r.ok) return r.error;
  if (r.data.profile.id === getState().current) adopt(r.data.profile);
  return null;
}

export async function saveProfileRemote(x: { firstName?: string; grade: string; goalXp: number; region?: string | null; showRegion?: boolean }) {
  if (!SERVER) return true;
  const r = await api<{ profile: Profile }>("/progress", { method: "PATCH", body: x });
  if (!r.ok) toast(r.error, "bad");
  return r.ok;
}
