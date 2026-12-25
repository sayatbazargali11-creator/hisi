import { getDb } from "@/server/db";
import { logError } from "@/server/http";
import { fromTelegram, onTelegram } from "@/server/telegram";

/** Telegram хабарламалары. Браузерден емес, Telegram серверінен келеді, сондықтан құпия тақырыппен тексеріледі. */
export async function POST(req: Request): Promise<Response> {
  if (!fromTelegram(req.headers)) return new Response(null, { status: 401 });
  try {
    const update: unknown = await req.json().catch(() => null);
    return Response.json((await onTelegram(await getDb(), update)) ?? {});
  } catch (e) {
    logError("[tg]", e);
    return new Response(null, { status: 500 }); // Telegram хабарды біраздан соң қайта жібереді
  }
}
