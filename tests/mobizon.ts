/** Тестке арналған жалған Mobizon: хабарды ешқайда жібермейді, жадта ұстайды. */
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

export interface Got { to: string; text: string; code: string; body: URLSearchParams; query: URLSearchParams }

export async function startMobizon() {
  const server = createServer((req, res) => {
    let raw = "";
    req.on("data", (d) => { raw += d; }).on("end", () => {
      const url = new URL(req.url!, "http://x"), body = new URLSearchParams(raw);
      const reply = (code: number, data: unknown) => { res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify({ code, data, message: "" })); };
      if (s.key && url.searchParams.get("apiKey") !== s.key) return reply(8, null);
      if (url.pathname.endsWith("/getOwnBalance")) return reply(0, { balance: "100.0000", currency: "KZT" });
      if (s.fail) return reply(s.fail, { recipient: "test" });
      const text = body.get("text") ?? "";
      s.got.push({ to: body.get("recipient") ?? "", text, code: text.replace(/\D/g, ""), body, query: url.searchParams });
      reply(0, { campaignId: s.got.length, messageId: s.got.length, status: s.slow ? 1 : 2 });
    });
  });
  const s = { got: [] as Got[], fail: 0, slow: false, key: "", url: "", close: () => server.close() };
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  s.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  return s;
}