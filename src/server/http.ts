import "server-only";
import { DrizzleQueryError } from "drizzle-orm";
import type { z } from "zod";

/** Пайдаланушыға көрсетуге болатын қате. Қалған қателердің мәтіні сыртқа шықпайды. */
export class HttpError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

/** Дерекқор қатесінің мәтінінде сұраудың деректері (телефон, құпиясөз ізі) болады, сондықтан журналға оның себебі ғана жазылады. */
export const logError = (tag: string, e: unknown) => console.error(tag, e instanceof DrizzleQueryError ? (e.cause?.message ?? "дерекқор қатесі") : e);

const SAFE = new Set(["GET", "HEAD", "OPTIONS"]);
const MAX_BODY = 256 * 1024;

/** Cookie арқылы келген сұрау басқа сайттан жіберілмегенін тексереді. */
export function sameOrigin(req: Request) {
  const site = req.headers.get("sec-fetch-site");
  if (site) return site === "same-origin";
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  try { return !!origin && new URL(origin).host === host; } catch { return false; }
}

export function route<C>(fn: (req: Request, ctx: C) => Promise<unknown>) {
  return async (req: Request, ctx: C): Promise<Response> => {
    const headers = { "Cache-Control": "no-store" };
    try {
      if (!SAFE.has(req.method) && !sameOrigin(req)) throw new HttpError(403, "Сұрау қабылданбады.");
      const out = await fn(req, ctx);
      // Файл не ағын (stream) қайтаратын маршруттар жауапты өздері құрады
      if (out instanceof Response) return out;
      return Response.json(out ?? { ok: true }, { headers });
    } catch (e) {
      if (e instanceof HttpError) return Response.json({ error: e.message }, { status: e.status, headers });
      logError(`[api] ${req.method} ${new URL(req.url).pathname}`, e);
      return Response.json({ error: "Серверде қате шықты. Біраздан соң қайталап көр." }, { status: 500, headers });
    }
  };
}

export async function body<T>(req: Request, schema: z.ZodType<T>, max = MAX_BODY): Promise<T> {
  const size = Number(req.headers.get("content-length") ?? 0);
  if (size > max) throw new HttpError(413, "Сұрау тым үлкен.");
  const text = await req.text();
  if (text.length > max) throw new HttpError(413, "Сұрау тым үлкен.");
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { throw new HttpError(400, "Сұрау пішімі қате."); }
  const r = schema.safeParse(raw);
  if (!r.success) throw new HttpError(400, r.error.issues.find((i) => /[а-яәіңғүұқөһ]/i.test(i.message))?.message ?? "Деректерді тексеріп, қайталап көр.");
  return r.data;
}
